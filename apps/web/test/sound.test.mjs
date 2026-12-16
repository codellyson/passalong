// News makes one sound: the hub's own when it is in view, the device's when it is not. This runs
// public/sw.js's push handler against fake windows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const src = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

async function push(windows, url = "/hub/w/abc12345") {
  const on = {};
  let shown;
  const self = {
    location: { origin: "https://passalong.dev" },
    addEventListener: (type, fn) => (on[type] = fn),
    clients: { matchAll: async () => windows },
    registration: { showNotification: async (_title, o) => (shown = o) },
  };
  vm.runInNewContext(src, { self, URL, caches: {}, Response });
  let done;
  on.push({
    data: { json: () => ({ title: "t", tag: "abc12345", url }) },
    waitUntil: (p) => (done = p),
  });
  await done;
  return shown;
}
const at = (path, visibilityState) => ({ url: `https://passalong.dev${path}`, visibilityState });

test("a push is quiet only while the hub is in view", async () => {
  assert.equal((await push([at("/hub/work", "visible")])).silent, true);
  assert.equal((await push([at("/hub/work", "hidden")])).silent, false);
  assert.equal((await push([at("/pricing", "visible")])).silent, false);
  assert.equal((await push([])).silent, false);
});

test("the Settings test, which the hub does not toast, always sounds", async () => {
  assert.equal((await push([at("/hub/settings", "visible")], "/hub")).silent, false);
});

test("more news on the same work sounds again", async () => {
  assert.equal((await push([])).renotify, true);
});
