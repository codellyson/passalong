import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { openapi } from "../../api/src/openapi.ts";
import { readRequest } from "../../api/src/requests.ts";
import { apiCalls, curlOf, requestOf, samplesOf, tinted } from "../app/utils/api-calls.ts";

const doc = openapi("https://passalong.dev");
const calls = apiCalls(doc);
const curl = (c, values = samplesOf(c)) => curlOf(c, values, "https://passalong.dev");

test("/docs/api shows the calls a customer's app builds on, and none of an agent's", () => {
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    [
      "POST /v1/requests",
      "GET /v1/requests",
      "GET /v1/requests/{id}",
      "POST /v1/requests/{id}/messages",
      "GET /v1/requests/{id}/messages",
      "DELETE /v1/requests/{id}",
    ],
  );
});

test("each call's example is complete, and the server takes the one that sends", () => {
  for (const c of calls) {
    assert.doesNotMatch(curl(c), /…|\{\w+\}/, `${c.id} needs a value in SAMPLES`);
    assert.match(curl(c), /Bearer \$PASSALONG_KEY/);
  }
  const read = readRequest(JSON.parse(requestOf(calls[0], samplesOf(calls[0])).body));
  assert.equal(read.from_name, "Maya Lindqvist");
  assert.equal(read.id, "81");
});

test("every field and limit the page promises is the server's own", () => {
  const body = doc.paths["/v1/requests"].post.requestBody.content["application/json"].schema;
  const fields = { ...body.properties, ...body.properties.from.properties };
  const ok = { id: "81", text: "Dark mode please" };
  const sent = (name, v) =>
    calls[0].inputs.some((i) => i.name === `from.${name}`) && (name === "name" || name === "email")
      ? { ...ok, from: { [name]: v } }
      : { ...ok, [name]: v };
  for (const [name, f] of Object.entries(fields)) {
    if (!f.maxLength) continue;
    const at = (n) =>
      name === "email"
        ? "@a.example".padStart(n, "a")
        : (name === "url" ? "https://a.example/" : "").padEnd(n, "a");
    assert.equal(typeof readRequest(sent(name, at(f.maxLength))), "object", name);
    assert.match(readRequest(sent(name, at(f.maxLength + 1))), /is over/, name);
  }
  for (const type of body.properties.type.enum)
    assert.equal(readRequest({ ...ok, type }).type, type);
  for (const name of body.required)
    assert.match(readRequest({ ...ok, [name]: "" }), new RegExp(`\`${name}\` is missing`));
});

test("tinting code loses none of it", () => {
  for (const c of calls)
    assert.equal(
      tinted(curl(c))
        .map((p) => p.s)
        .join(""),
      curl(c),
    );
});

test("trying a call sends what was typed, and the curl beside it survives a shell", () => {
  const [send, list, get] = calls;
  const typed = { ...samplesOf(send), text: "Ada's & Ben's", "from.id": "" };
  const sent = { id: "81", text: "Ada's & Ben's", from: { name: "Maya Lindqvist" } };
  assert.deepEqual(JSON.parse(requestOf(send, typed).body), sent, "an empty field is left off");
  const echoed = execFileSync("sh", ["-c", `printf %s ${curl(send, typed).split("-d ")[1]}`]);
  assert.deepEqual(JSON.parse(echoed.toString()), sent);
  assert.equal(requestOf(list, {}).url, "/v1/requests");
  assert.equal(requestOf(get, { id: "a/../me" }).url, "/v1/requests/a%2F..%2Fme");
});
