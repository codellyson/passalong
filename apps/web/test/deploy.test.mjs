import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the cutover can pause deployment and builds before changing production data", () => {
  const workflow = readFileSync(
    new URL("../../../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const deploy = workflow.slice(workflow.indexOf("\n  deploy:"));
  assert.match(deploy, /&& vars\.PAUSE_DEPLOY != 'true'/);
  const build = deploy.indexOf("run: pnpm -C apps/web build");
  const migrate = deploy.indexOf("run: pnpm -C apps/api db:migrate:remote");
  assert.ok(build >= 0 && migrate > build);
});

test("deployment smoke check accepts only an unauthenticated 401", () => {
  const workflow = readFileSync(
    new URL("../../../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const command = workflow.split("\n").find((line) => line.includes("https://passalong.dev/v1/me"));
  assert.ok(command);
  for (const [status, exit] of [
    ["401", 0],
    ["200", 0],
    ["403", 0],
    ["500", 0],
    ["000", 7],
    ["401", 18],
  ]) {
    const result = spawnSync(
      "bash",
      [
        "-eo",
        "pipefail",
        "-c",
        `curl() {
          printf '%s' "$STATUS"
          case "$*" in *-f*) return 22 ;; esac
          return "$CURL_EXIT"
        }
        ${command}`,
      ],
      { env: { ...process.env, STATUS: status, CURL_EXIT: String(exit) } },
    );
    assert.equal(
      result.status === 0,
      status === "401" && exit === 0,
      `HTTP ${status}, curl ${exit}`,
    );
  }
});

test("both deploy jobs run nothing past the lock unless their commit is the branch's newest", () => {
  const workflow = readFileSync(
    new URL("../../../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  assert.match(workflow, /\npermissions:\n {2}contents: read\n/);
  for (const [name, group] of [
    ["deploy", "deploy-worker"],
    ["deploy-staging", "deploy-staging"],
  ]) {
    const start = workflow.indexOf(`\n  ${name}:\n`);
    assert.ok(start >= 0, name);
    const job = workflow.slice(start + 1).split(/\n(?= {2}\S)/)[0];
    // `queue: max`, or a slow older run cancels the newest one's waiting deploy and then skips.
    assert.ok(
      job.includes(
        `concurrency:\n      group: ${group}\n      cancel-in-progress: false\n      queue: max\n`,
      ),
      `${name} keeps every waiting run`,
    );
    const [checkout, guard, ...rest] = job
      .slice(job.indexOf("\n    steps:\n"))
      .split(/\n {6}- /)
      .slice(1);
    assert.match(checkout, /^uses: actions\/checkout@/);
    assert.match(guard, /\n {8}id: tip\n {8}run: bash \.github\/scripts\/is-branch-tip\.sh/);
    assert.doesNotMatch(guard, /continue-on-error|\n {8}if:/);
    assert.ok(rest.length >= 7, `${name} still builds, migrates, deploys and smoke-tests`);
    for (const step of rest) {
      assert.match(
        step,
        /\n {8}if: steps\.tip\.outputs\.current == 'true'(\n|$)/,
        `${name}: ${step}`,
      );
    }
  }
});

test("a commit is deployed only while its branch still ends there, and an unreadable branch fails", () => {
  const script = fileURLToPath(
    new URL("../../../.github/scripts/is-branch-tip.sh", import.meta.url),
  );
  const dir = mkdtempSync(join(tmpdir(), "passalong-tip-"));
  // A git hook running these tests sets GIT_DIR, which would point every command below at this repo.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT")));
  const git = (...args) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
      cwd: dir,
      env,
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const run = (sha, ref = "refs/heads/staging") => {
    const output = join(dir, "output");
    writeFileSync(output, "");
    const r = spawnSync("bash", [script], {
      cwd: dir,
      env: { ...env, GITHUB_SHA: sha, GITHUB_REF: ref, GITHUB_OUTPUT: output },
      encoding: "utf8",
    });
    return { status: r.status, said: r.stdout, output: readFileSync(output, "utf8") };
  };
  try {
    git("init", "-q", "-b", "staging");
    git("commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "older");
    const older = git("rev-parse", "HEAD");
    git("remote", "add", "origin", dir);
    assert.equal(run(older).output, "current=true\n");

    git("commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "newer");
    const newer = git("rev-parse", "HEAD");
    assert.equal(run(newer).output, "current=true\n");
    const stale = run(older);
    assert.equal(stale.status, 0);
    assert.equal(stale.output, "current=false\n");
    assert.match(stale.said, /::notice title=Deploy skipped::/);
    assert.ok(stale.said.includes(older) && stale.said.includes(newer));

    // Reset to an older commit on purpose: that commit is the tip again, so it deploys.
    git("reset", "-q", "--hard", older);
    assert.equal(run(older).output, "current=true\n");
    assert.equal(run(newer).output, "current=false\n");

    const gone = run(older, "refs/heads/nowhere");
    assert.notEqual(gone.status, 0);
    assert.equal(gone.output, "");
    git("remote", "set-url", "origin", join(dir, "missing"));
    const unreachable = run(older);
    assert.notEqual(unreachable.status, 0);
    assert.equal(unreachable.output, "");
    assert.match(unreachable.said, /::error title=Not deployed::/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
