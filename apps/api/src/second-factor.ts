/**
 * The second thing superadmin asks for: a 6-digit code from an authenticator app (TOTP, RFC 6238, as
 * every one of those apps makes it: SHA-1, six digits, thirty seconds).
 *
 * A password is not enough there, because superadmin can open, suspend or delete anybody's account.
 * So every admin sets this up the first time they sign in, and nothing else answers until a code is
 * right. A code works once, and five wrong in a row stop all of them for fifteen minutes.
 *
 * Imports no sibling `.ts`, so its test runs it as it is: encrypting the secret is handed in.
 */

const STEP = 30;
/** How long one code lasts a sign-in. After it, superadmin asks again. */
const LASTS_MS = 12 * 60 * 60 * 1000;
const TRIES = 5;
const LOCK_MS = 15 * 60 * 1000;
const RECOVERY_CODES = 8;

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** No letter that reads as another, since these are copied from paper. 32, so a byte maps evenly. */
const READABLE = "abcdefghjkmnpqrstuvwxyz23456789x";

/** Encrypts the secret before it is kept: reading the database must not be enough to make codes. */
export interface Sealer {
  seal(text: string): Promise<string>;
  open(sealed: string): Promise<string>;
}

const later = (at: string, ms: number) => new Date(Date.parse(at) + ms).toISOString();

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function base32(bytes: Uint8Array): string {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) ?? [])
    .map((five) => B32[Number.parseInt(five.padEnd(5, "0"), 2)])
    .join("");
}

function unbase32(text: string): Uint8Array {
  const bits = [...text].map((c) => B32.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Uint8Array.from(bits.match(/.{8}/g) ?? [], (b) => Number.parseInt(b, 2));
}

/** The code for one thirty-second step. */
export async function codeAt(secret: string, step: number): Promise<string> {
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(step));
  const key = await crypto.subtle.importKey(
    "raw",
    unbase32(secret) as BufferSource,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const mac = new DataView(await crypto.subtle.sign("HMAC", key, counter.buffer));
  const from = mac.getUint8(19) & 15;
  return String((mac.getUint32(from) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export const stepOf = (at: string) => Math.floor(Date.parse(at) / 1000 / STEP);

/** Whether a sign-in that gave a code at `second` still stands. */
export const stillPassed = (second: string, at: string) =>
  second !== "" && at < later(second, LASTS_MS);

export interface SecondState {
  /** An authenticator app is set up. */
  ready: boolean;
  /** This sign-in has given a code, and until when that holds. */
  passed: boolean;
  until: string;
  /** Recovery codes not used yet. */
  recovery: number;
}

export async function secondState(
  db: D1Database,
  account: string,
  second: string,
  at: string,
): Promise<SecondState> {
  const row = await db
    .prepare(
      `SELECT (SELECT confirmed FROM admin_second WHERE account_id = ?1) AS confirmed,
        (SELECT COUNT(*) FROM admin_recovery WHERE account_id = ?1 AND used = '') AS recovery`,
    )
    .bind(account)
    .first<{ confirmed: string | null; recovery: number }>();
  const ready = Boolean(row?.confirmed);
  const passed = ready && stillPassed(second, at);
  return {
    ready,
    passed,
    until: passed ? later(second, LASTS_MS) : "",
    recovery: row?.recovery ?? 0,
  };
}

/**
 * A new secret to scan, or null when an app is already set up: replacing one is `dropSecond` first,
 * which asks for a code, so a password alone never does it.
 */
export async function startSecond(
  db: D1Database,
  account: string,
  name: string,
  at: string,
  sealer: Sealer,
): Promise<{ secret: string; uri: string } | null> {
  const secret = base32(crypto.getRandomValues(new Uint8Array(20)));
  const done = await db
    .prepare(
      `INSERT INTO admin_second (account_id, secret, created) VALUES (?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET secret = excluded.secret, created = excluded.created
       WHERE admin_second.confirmed = ''`,
    )
    .bind(account, await sealer.seal(secret), at)
    .run();
  if (!done.meta.changes) return null;
  const issuer = "Passalong superadmin";
  return {
    secret,
    uri: `otpauth://totp/${encodeURIComponent(`${issuer}:${name}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`,
  };
}

async function newRecovery(db: D1Database, account: string): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODES }, () => {
    const all = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => READABLE[b % 32]);
    return [0, 4, 8].map((i) => all.slice(i, i + 4).join("")).join("-");
  });
  const hashes = await Promise.all(codes.map(sha256));
  await db.batch([
    db.prepare("DELETE FROM admin_recovery WHERE account_id = ?").bind(account),
    ...hashes.map((h) =>
      db.prepare("INSERT INTO admin_recovery (account_id, hash) VALUES (?, ?)").bind(account, h),
    ),
  ]);
  return codes;
}

export type Checked =
  | { ok: true; how: "set_up" | "code" | "recovery"; recovery?: string[] }
  | { ok: false; status: 400 | 409 | 429; error: string };

const WRONG = "That code isn't right. Use the one showing now.";

/**
 * Check what was typed: a code from the app, or a recovery code. The first right one finishes setting
 * up and answers with the recovery codes, which are never shown again.
 *
 * A try is counted before the code is looked at, in one statement, so sending many at once gets no
 * more guesses than sending them one by one.
 */
export async function checkSecond(
  db: D1Database,
  account: string,
  typed: string,
  at: string,
  sealer: Sealer,
): Promise<Checked> {
  const code = typed.toLowerCase().replace(/[\s-]/g, "");
  if (!code) return { ok: false, status: 400, error: "Type the 6-digit code." };
  const row = await db
    .prepare(
      `UPDATE admin_second SET
         tries = CASE WHEN locked_until <> '' THEN 1 ELSE tries + 1 END,
         locked_until = CASE WHEN locked_until = '' AND tries + 1 >= ?3 THEN ?4 ELSE '' END
       WHERE account_id = ?1 AND locked_until <= ?2
       RETURNING secret, confirmed`,
    )
    .bind(account, at, TRIES, later(at, LOCK_MS))
    .first<{ secret: string; confirmed: string }>();
  if (!row) {
    const held = await db
      .prepare("SELECT 1 AS x FROM admin_second WHERE account_id = ?")
      .bind(account)
      .first();
    return held
      ? { ok: false, status: 429, error: "Too many wrong codes. Try again in 15 minutes." }
      : { ok: false, status: 409, error: "Set up an authenticator app first." };
  }

  if (/^\d{6}$/.test(code)) {
    const secret = await sealer.open(row.secret);
    const now = stepOf(at);
    // One step either side, for a phone whose clock is a little off.
    for (const step of [now, now - 1, now + 1]) {
      if ((await codeAt(secret, step)) !== code) continue;
      const used = await db
        .prepare(
          `UPDATE admin_second SET last_step = ?2, tries = 0, locked_until = '',
             confirmed = CASE WHEN confirmed = '' THEN ?3 ELSE confirmed END
           WHERE account_id = ?1 AND last_step < ?2`,
        )
        .bind(account, step, at)
        .run();
      if (!used.meta.changes)
        return {
          ok: false,
          status: 400,
          error: "That code was already used. Wait for the next one.",
        };
      return row.confirmed
        ? { ok: true, how: "code" }
        : { ok: true, how: "set_up", recovery: await newRecovery(db, account) };
    }
    return { ok: false, status: 400, error: WRONG };
  }

  if (row.confirmed && /^[a-z0-9]{12}$/.test(code)) {
    const used = await db
      .prepare("UPDATE admin_recovery SET used = ? WHERE account_id = ? AND hash = ? AND used = ''")
      .bind(at, account, await sha256(code.replace(/^(.{4})(.{4})(.{4})$/, "$1-$2-$3")))
      .run();
    if (used.meta.changes) {
      await db
        .prepare("UPDATE admin_second SET tries = 0, locked_until = '' WHERE account_id = ?")
        .bind(account)
        .run();
      return { ok: true, how: "recovery" };
    }
    return { ok: false, status: 400, error: "That recovery code isn't right, or was used." };
  }
  return { ok: false, status: 400, error: WRONG };
}

/** Forget an admin's app and codes, and make every sign-in of theirs start over. */
export async function dropSecond(db: D1Database, account: string): Promise<boolean> {
  const [gone] = await db.batch([
    db.prepare("DELETE FROM admin_second WHERE account_id = ?").bind(account),
    db.prepare("DELETE FROM admin_recovery WHERE account_id = ?").bind(account),
    db.prepare("UPDATE session SET second = '' WHERE account_id = ?").bind(account),
  ]);
  return Boolean(gone?.meta.changes);
}
