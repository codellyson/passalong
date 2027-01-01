import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

test("the website chat's strings survive a page that names no charset", () => {
  const code = readFileSync(new URL("../public/chat.js", import.meta.url), "utf8")
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line));
  assert.deepEqual(
    code.filter((line) => /[^\x20-\x7e\t]/.test(line)),
    [],
  );
});

test("every icon a row can have is drawn by the widget and offered in the hub", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const list = read("../../api/src/chat.ts").match(/ROW_ICONS = \[([^\]]+)\]/)[1];
  const names = [...list.matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.ok(names.length > 5);
  const [widget, hub] = [read("../public/chat.js"), read("../app/components/hub/ChatRows.vue")];
  for (const name of names) {
    assert.match(widget, new RegExp(`^ {4}${name}:`, "m"), name);
    assert.ok(hub.includes(`value: "${name}"`), name);
  }
});

test("an answer chosen in an email is one the chat reads, in the same words, and only fills it in", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const [server, widget] = [read("../../api/src/chat.ts"), read("../public/chat.js")];
  const words = JSON.parse(server.match(/const ANSWERS = (\[.+\]);/)[1]);
  assert.equal(words.length, 5);
  const faces = JSON.parse(server.match(/const FACES = (\[.+\]);/)[1]);
  const drawn = (code) => new Function(`return ${code.match(/const RATINGS = (\[[^;]+\]);/)[1]}`)();
  const pairs = words.map((w, i) => [faces[i], w]);
  assert.deepEqual(drawn(widget), pairs);
  assert.deepEqual(drawn(read("../app/components/hub/RequestThread.vue")), pairs, "in the hub");
  assert.ok(server.includes("`${open}&rate=${i + 1}`"));
  const hash = new RegExp(widget.match(/\/(\^#website-chat=.+\$)\/\.exec/)[1]);
  const code = "a".repeat(40);
  assert.deepEqual(hash.exec(`#website-chat=${code}&rate=4`).slice(1), [code, "4"]);
  assert.deepEqual(hash.exec(`#website-chat=${code}`).slice(1), [code, undefined]);
  assert.equal(hash.exec(`#website-chat=${code}&rate=6`), null);
  // Sent from the form's own submit and nowhere else.
  assert.equal(widget.split("/rating`").length, 2);
});

test("every font the chat loads exists and may be loaded by another website", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const files = [...read("../public/chat.js").matchAll(/"([a-z-]+-var)"/g)].map((m) => m[1]);
  assert.deepEqual(files, ["geist-var", "newsreader-var", "newsreader-italic-var"]);
  for (const file of files) {
    assert.ok(read(`../public/fonts/${file}.woff2`).length > 0);
    assert.match(
      read("../public/_headers"),
      new RegExp(`^/fonts/${file}\\.woff2\\n\\s+Access-Control-Allow-Origin: \\*$`, "m"),
      file,
    );
  }
});

test("the button code we give keeps a press made before the chat arrives, and the chat reads it", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  for (const [path, given] of [
    ["../app/pages/docs/requests.vue", /const OPEN = `([^`]+)`/],
    ["../app/components/hub/RequestChat.vue", /const opener = [^`]+`([^`]+)`/],
  ]) {
    const code = read(path)
      .match(given)[1]
      .replace(/\$\{JSON\.stringify\(topic\)\}/, '"Ask a question"');
    let press;
    const button = { addEventListener: (_, does) => (press = does) };
    const run = (window) =>
      new Function("window", "document", code)(window, { querySelector: () => button });

    const before = {};
    run(before);
    press();
    const want = { topic: "Ask a question", text: "I have a question about pricing." };
    assert.deepEqual(before.WebsiteChat.asked, want, path);

    const opened = [];
    run({ WebsiteChat: { open: (x) => opened.push(x) } });
    press();
    assert.deepEqual(opened, [want], "a chat that is already there is not replaced");
  }
  const widget = read("../public/chat.js");
  assert.ok(widget.indexOf("window.WebsiteChat?.asked") < widget.indexOf("window.WebsiteChat = {"));
});

test("Passalong's own chat is on no page that runs no script, whose policy a script would loosen", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const pages = readdirSync(new URL("../app/pages/", import.meta.url), { recursive: true })
    .filter((f) => f.endsWith(".vue"))
    .filter((f) => /useSiteChat\(\)|<DocsNav/.test(read(`../app/pages/${f}`)));
  assert.ok(pages.includes("index.vue") && pages.includes("connect.vue"));
  const rules = read("../nuxt.config.ts");
  for (const f of pages) {
    const path = `/${f.replace(/\.vue$/, "").replace(/(^|\/)index$/, "")}`;
    assert.doesNotMatch(rules, new RegExp(`"${path}(/\\*\\*)?": \\{\\s*noScripts`), path);
  }
});

test("the same tag twice on a page is one chat, until the page throws its window away", () => {
  const code = readFileSync(new URL("../public/chat.js", import.meta.url), "utf8");
  let starts = 0;
  const document = {
    body: null, // still loading, so a chat that starts waits for the page
    addEventListener: (on) => {
      if (on === "DOMContentLoaded") starts++;
    },
  };
  const window = {};
  const page = vm.createContext({
    window,
    document,
    URL,
    location: { hash: "", pathname: "/", search: "" },
    localStorage: { getItem: () => null },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    CSSStyleSheet: class {
      replaceSync() {}
    },
  });
  const load = (dataset) => {
    document.currentScript = { src: "https://passalong.dev/chat.js", dataset };
    vm.runInContext(code, page);
    return starts;
  };
  assert.equal(load({ id: "one" }), 1);
  const { open } = window.WebsiteChat;
  assert.equal(load({ id: "one" }), 1, "the first is still loading");
  window.WebsiteChat.running.host = { isConnected: true };
  assert.equal(load({ id: "one" }), 1, "the first is on the page");
  assert.equal(window.WebsiteChat.open, open, "and the page's own buttons still reach it");
  assert.equal(load({ id: "two" }), 2, "another chat is another chat");
  window.WebsiteChat.running.host = { isConnected: false };
  assert.equal(load({ id: "two" }), 3, "its window is gone from the page");
});

test("a visit is counted where somebody arrives, once, and kept nowhere in their browser", async () => {
  const code = readFileSync(new URL("../public/chat.js", import.meta.url), "utf8");
  const visit = (referrer, type = "navigate", again = false) => {
    const asked = [];
    const kept = [];
    const page = vm.createContext({
      window: {},
      document: { body: {}, referrer, addEventListener() {} },
      URL,
      console: { warn() {} },
      clearTimeout() {},
      performance: { getEntriesByType: () => [{ type }] },
      location: { host: "shop.test", hash: "", pathname: "/", search: "" },
      localStorage: { getItem: () => null, setItem: (k) => kept.push(k) },
      matchMedia: () => ({ matches: false, addEventListener() {} }),
      CSSStyleSheet: class {
        replaceSync() {}
      },
      fetch: async (url) => {
        asked.push(url);
        throw new Error("offline");
      },
    });
    for (const id of again ? ["one", "two"] : ["one"]) {
      page.document.currentScript = { src: "https://passalong.dev/chat.js", dataset: { id } };
      vm.runInContext(code, page);
    }
    assert.deepEqual(kept, []);
    return asked.map((url) => url.endsWith("?visit=1"));
  };
  assert.deepEqual(visit(""), [true]);
  assert.deepEqual(visit("https://search.test/?q=lamps"), [true]);
  assert.deepEqual(visit("https://shop.test/lamps"), [false], "a link within the website");
  assert.deepEqual(visit("", "reload"), [false]);
  assert.deepEqual(visit("https://search.test/", "back_forward"), [false]);
  assert.deepEqual(visit("", "navigate", true), [true, false], "the script ran again on one page");
});
