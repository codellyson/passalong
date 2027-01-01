// Website chat: what a business pastes into its own website (docs/REQUESTS.md §4c, apps/api/src/chat.ts).
//   <script src="https://passalong.dev/chat.js" data-id="…" async></script>
// data-customer is a token from the business's server saying who is signed in; without an email in it
// the form asks for one, as it does everybody. data-page is the chat with a page to itself (/chat/... in chat.ts):
// always open, filling it, with nothing to close. It runs on somebody else's page: it lives in a shadow root, styles
// with constructed sheets so their CSP can't unstyle it, and never puts words in as HTML.
// Strings stay ASCII (\u2026): a page that names no charset would garble anything else.
(() => {
  const script = document.currentScript;
  // The same tag twice, pasted twice or repeated by the page's own framework, is still one chat. One
  // whose window the page has since thrown away starts again.
  const tag = script.dataset.id && `${script.dataset.id} ${script.dataset.customer || ""}`;
  const before = window.WebsiteChat?.running;
  if (tag && before?.tag === tag && before.host?.isConnected !== false) return;
  const ORIGIN = new URL(script.src).origin;
  const SVG = "http://www.w3.org/2000/svg";

  // ---- drawing ----------------------------------------------------------------------------------

  /** An element: attributes, `on…` listeners, and children. Text is always text. */
  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...kids.flat(2).filter((x) => x || x === 0));
    return n;
  }
  const ICON = {
    x: "M6 6l12 12M18 6l-12 12",
    bell: "M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6M9 17v1a3 3 0 0 0 6 0v-1",
    quiet:
      "M9.346 5.353c.21 -.129 .428 -.246 .654 -.353a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3m-1 3h-13a4 4 0 0 0 2 -3v-3a6.996 6.996 0 0 1 1.273 -3.707M9 17v1a3 3 0 0 0 6 0v-1M3 3l18 18",
    back: "M15 6l-6 6l6 6",
    go: "M9 6l6 6l-6 6",
    up: "M12 19V5M6 11l6-6l6 6",
    clip: "M15 7l-6.5 6.5a1.5 1.5 0 0 0 3 3l6.5 -6.5a3 3 0 0 0 -6 -6l-6.5 6.5a4.5 4.5 0 0 0 9 9l6.5 -6.5",
    question:
      "M12 21a9 9 0 1 0 -9 -9c0 1.6 .4 3.1 1.2 4.4L3 21l4.6 -1.2A9 9 0 0 0 12 21M12 16v.01M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483",
    bug: "M12 9v4M12 16v.01M5 19h14a2 2 0 0 0 1.84 -2.75l-7.1 -12.25a2 2 0 0 0 -3.5 0l-7.1 12.25a2 2 0 0 0 1.75 2.75",
    feature:
      "M9 18h6M10 21h4M12 3a6 6 0 0 0 -3.5 10.9c.7 .5 1 1.3 1 2.1h5c0 -.8 .3 -1.6 1 -2.1A6 6 0 0 0 12 3",
    // The rest a row can have (ROW_ICONS in chat.ts). Tabler outline, as the hub's are.
    order:
      "M7 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M17 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 17h-2v-4m-1 -8h11v12m-4 0h6m4 0h2v-6h-8m0 -5h5l3 5M3 9l4 0",
    calendar:
      "M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12zM16 3v4M8 3v4M4 11h16M11 15h1M12 15v3",
    card: "M3 5m0 3a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3zM3 10l18 0M7 15l.01 0M11 15l2 0",
    phone:
      "M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5 -2.5l5 2v4a2 2 0 0 1 -2 2a16 16 0 0 1 -15 -15a2 2 0 0 1 2 -2",
    book: "M19 4v16h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h12zM19 16h-12a2 2 0 0 0 -2 2M9 8h6",
    tag: "M7.5 7.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3z",
    user: "M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2",
    pin: "M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z",
    find: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M21 21l-6 -6",
    wider: "M16 4l4 0l0 4M14 10l6 -6M8 20l-4 0l0 -4M4 20l6 -6",
    narrower: "M18 10h-4v-4M20 4l-6 6M6 14h4v4M10 14l-6 6",
    down: "M6 9l6 6l6 -6",
    over: "M6 15l6 -6l6 6",
    more: "M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    save: "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 11l5 5l5 -5M12 4v12",
    home: "M5 12l-2 0l9 -9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6",
    help: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 17v.01M12 13.5a1.5 1.5 0 0 1 1 -1.5a2.6 2.6 0 1 0 -3 -4",
    out: "M17 7l-10 10M8 7l9 0l0 9",
    chat: "M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-6l-5 4v-4h-1a2 2 0 0 1 -2 -2zM8 9h8M8 12.5h5",
  };
  function icon(name, size = 20, width = 1.7) {
    const s = document.createElementNS(SVG, "svg");
    const p = document.createElementNS(SVG, "path");
    for (const [k, v] of Object.entries({
      viewBox: "0 0 24 24",
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": width,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    }))
      s.setAttribute(k, v);
    p.setAttribute("d", ICON[name]);
    s.append(p);
    return s;
  }
  const FACES = ["#3f55b8", "#a3452c", "#1f7a57", "#7a3f8f"];
  function face(name, size) {
    const n = h(
      "span",
      { class: `face f${size}`, "aria-hidden": "true" },
      [...name][0]?.toUpperCase(),
    );
    n.style.background =
      FACES[[...name].reduce((a, ch) => a + ch.codePointAt(0), 0) % FACES.length];
    return n;
  }
  /** The face beside a name: the business's own picture beside its own. */
  function faceOf(cfg, name, size) {
    const { avatar } = cfg.look;
    if (!avatar || name !== cfg.name) return face(name || "?", size);
    const n = h("img", {
      class: `face f${size}`,
      src: photo(avatar),
      alt: "",
      onerror: () => n.replaceWith(face(name, size)),
    });
    return n;
  }
  /** Whoever answers, or the business when it doesn't name them. */
  const faces = (cfg, size) =>
    h(
      "span",
      { class: "faces" },
      (cfg.people.length ? cfg.people : [cfg.name]).map((p) => faceOf(cfg, p, size)),
    );
  /** Words with their web addresses as links. */
  const linked = (text, term) =>
    text
      .split(/(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/)
      .map((part, i) =>
        i % 2
          ? h(
              "a",
              { href: part, target: "_blank", rel: "noopener noreferrer nofollow" },
              marked(part, term),
            )
          : marked(part, term),
      );
  /** The same words, with each place `term` is in them marked. */
  const marked = (text, term) =>
    term
      ? text
          .split(new RegExp(`(${term.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")})`, "gi"))
          .map((part, i) => (i % 2 ? h("mark", {}, part) : part))
      : [text];
  function ago(at) {
    const m = Math.max(0, (Date.now() - Date.parse(at)) / 60000);
    if (m < 1) return "now";
    if (m < 60) return `${Math.floor(m)}m`;
    if (m < 1440) return `${Math.floor(m / 60)}h`;
    return m < 10080 ? `${Math.floor(m / 1440)}d` : `${Math.floor(m / 10080)}w`;
  }
  /** The same for a page somebody reads, where the day is enough. */
  function daysAgo(at) {
    const d = Math.floor((Date.now() - Date.parse(at)) / 86400_000);
    const of = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
    if (d < 1) return "today";
    if (d < 14) return d === 1 ? "yesterday" : of(d, "day");
    if (d < 60) return of(Math.floor(d / 7), "week");
    return d < 365 ? of(Math.floor(d / 30), "month") : of(Math.floor(d / 365), "year");
  }
  const names = (people) => people.join(" and ") || "We";
  const replies = (cfg) =>
    cfg.look.who === "business"
      ? `${cfg.name} replies ${cfg.hours || "here"}.`
      : `${names(cfg.people)} ${cfg.people.length === 1 ? "replies" : "reply"} ${cfg.hours || "here"}.`;

  const CSS = `
:host{all:initial}
*{box-sizing:border-box}
.root{--ink:#1c2238;--mute:#5c6275;--rule:#eceef2;--wash:#f4f5f8;--bg:#fff;--lift:#fff;--line:#dfe1e8;--at:#8b91a4;--bad:#a3231c;--track:#e1e3ea;--hair:rgb(12 16 34/.08);--hover:rgb(12 16 34/.07);--from:100%;font-family:"Website Chat",ui-sans-serif,system-ui,sans-serif;font-feature-settings:"rlig" 1,"calt" 0,"ss11" 1;font-size:14px;line-height:1.4;color:var(--ink);text-align:start;-webkit-font-smoothing:antialiased}
.dark{--ink:#eceef4;--mute:#a4a9ba;--rule:#272a34;--wash:#262933;--bg:#15171e;--lift:#1d2029;--line:#343845;--at:#71778a;--bad:#ff9c92;--track:#383c49;--hair:rgb(255 255 255/.12);--hover:rgb(255 255 255/.1);color-scheme:dark}
.dock{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;flex-direction:column;align-items:flex-end;gap:14px}
.left{--from:0%}.dock.left{right:auto;left:20px;align-items:flex-start}
button,input,textarea{font:inherit;color:inherit;margin:0;letter-spacing:inherit}
button{cursor:pointer;border:0;background:transparent;padding:0;text-align:start;-webkit-tap-highlight-color:transparent}
button:disabled{opacity:.5;cursor:default}
textarea,input{outline:none;border:0;background:transparent;border-radius:0;padding:0;appearance:none}
a{color:inherit}
:focus-visible{outline:2px solid color-mix(in srgb,var(--focus) 65%,transparent);outline-offset:2px}.round:focus-visible{outline-offset:-2px}
.leave:focus-visible{outline-color:currentColor}
input:focus-visible,textarea:focus-visible{outline:none}
.box{transition:box-shadow .15s}
.box:focus-within{box-shadow:0 0 0 1px var(--at)}
::placeholder{color:var(--mute);opacity:1}
[hidden]{display:none!important}
.launch{position:relative;width:56px;height:56px;border-radius:50%;background:var(--brand);color:var(--on);display:grid;place-items:center;box-shadow:0 1px 6px rgb(8 12 28/.1),0 4px 24px rgb(8 12 28/.24);transition:scale .2s cubic-bezier(.2,0,0,1)}
@media (hover:hover){.launch:hover{scale:1.06}}
.launch:active{scale:.96}
.launch.wide{width:auto;height:48px;border-radius:28px;display:flex;align-items:center;gap:8px;padding:0 18px 0 15px;font-size:15px;font-weight:600}
.launch.flip svg{animation:flip .26s cubic-bezier(.2,0,0,1)}
.launch.medium{width:48px;height:48px}.launch.medium svg{width:24px;height:24px}
.launch.small{width:40px;height:40px}.launch.small svg{width:20px;height:20px}
.launch.wide.medium{width:auto;height:44px;padding:0 16px 0 13px;font-size:14px}.launch.wide.medium svg{width:20px;height:20px}
.launch.wide.small{width:auto;height:36px;gap:6px;padding:0 14px 0 11px;font-size:13px}.launch.wide.small svg{width:18px;height:18px}
.pop{animation:pop .36s cubic-bezier(.3,1.4,.5,1)}
.badge{position:absolute;top:-3px;right:-3px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#b3261e;color:#fff;font-size:11px;font-weight:600;display:grid;place-items:center;box-shadow:0 0 0 2px #fff}
.peek{position:relative;width:320px;max-width:calc(100vw - 48px);background:var(--bg);border-radius:16px;box-shadow:0 0 0 1px var(--hair),0 6px 28px rgb(8 12 28/.2)}
.peek .open{display:flex;align-items:center;gap:12px;width:100%;padding:12px 18px 12px 14px;border-radius:16px}
.peek .open>span:last-child{flex:1 1 0;min-width:0}
.peek b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:500;overflow-wrap:anywhere}
.peek small{display:block;margin-top:1px;font-size:13px;color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.peek .x{position:absolute;top:-9px;right:-9px;width:26px;height:26px;background:var(--bg);color:var(--mute);box-shadow:0 0 0 1px var(--hair),0 2px 8px rgb(8 12 28/.18)}.peek .x svg{width:14px;height:14px}
.peek .x::after{content:"";position:absolute;inset:-9px}
@media (hover:hover){.peek .x.x:hover{background:var(--bg);color:var(--ink)}}
.win{position:relative;width:384px;height:min(660px,calc(100vh - 116px));border-radius:20px;overflow:hidden;display:flex;flex-direction:column;background:var(--bg);box-shadow:0 0 0 1px var(--hair),0 4px 10px rgb(12 16 34/.12),0 28px 64px rgb(12 16 34/.38)}
.win:has(>.home){background:none}.win>.home~.tabs{background-color:var(--bg);position:relative}
.win.fit{height:auto;max-height:min(660px,calc(100vh - 48px))}
.ghost{position:absolute;inset:auto 0 0;display:flex;flex-direction:column;background:var(--bg);pointer-events:none;z-index:1}
.round{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;flex-shrink:0;transition:background-color .15s,opacity .15s,scale .15s}
.round:active{scale:.96}
@media (hover:hover){.round:not(.go):hover{background:var(--hover)}}
.face{border-radius:50%;object-fit:cover;color:#fff;display:grid;place-items:center;font-weight:600;flex-shrink:0}
.f32{width:32px;height:32px;font-size:13px}
.faces{display:flex}.faces .face{box-shadow:0 0 0 2px var(--bg)}.faces .face+.face{margin-inline-start:-10px}
.top{position:relative;color:var(--on);padding:20px 20px 16px;flex-shrink:0}.top.image{color:#fff}
.tint{position:absolute;inset:0 -2px;opacity:.999;--cut:calc(var(--deep,190px) - 14px);background:linear-gradient(var(--brand) var(--cut),var(--bg) var(--cut))}
.tint i{position:absolute;inset:0 0 auto;height:calc(var(--deep,190px) + 110px);background:var(--brand);mask-image:linear-gradient(#000 calc(100% - 124px),transparent)}
.tint.gradient i{background:linear-gradient(135deg,var(--brand),color-mix(in oklab,var(--brand) 68%,var(--off)))}
.tint.image i{background:var(--brand) center/cover}
.top .faces .face{box-shadow:0 0 0 3px var(--brand)}.top.image .faces .face{box-shadow:0 0 0 2px rgb(255 255 255/.6)}
.leave{position:absolute;top:18px;inset-inline-end:12px;z-index:1;color:var(--on)}.leave.pale{color:#fff}
.leave.over,.leave.over.round:hover{background:var(--brand);color:var(--on);box-shadow:0 0 0 1px var(--edge),0 2px 8px rgb(8 12 28/.2)}
.logo{display:block;height:32px;max-width:180px;object-fit:contain;object-position:0 50%}
.top .mark{display:flex;align-items:center;min-height:36px;padding-inline-end:44px}
.top h2{margin:52px 0 0;font-size:26px;line-height:1.15;font-weight:600;letter-spacing:-.025em;max-width:330px;white-space:pre-line;overflow-wrap:anywhere;text-wrap:balance}
.top p{margin:6px 0 0}
.home{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:none;padding-bottom:14px;display:flex;flex-direction:column;gap:10px;position:relative}.home>.lift{margin:0 14px}
.lift{background:var(--lift);border-radius:14px;overflow:hidden;flex-shrink:0;box-shadow:0 0 0 1px var(--hair),0 2px 8px rgb(28 34 56/.07)}
.row{display:flex;align-items:center;gap:12px;width:100%;padding:9px 14px;min-height:54px;background:var(--lift);text-decoration:none;transition:background-color .15s}
.row>svg{transition:translate .2s cubic-bezier(.2,0,0,1)}
.row+.row{border-top:1px solid var(--rule)}
.row:focus-visible{outline-offset:-3px;border-radius:14px}
@media (hover:hover){.row:hover{background:var(--wash)}.row:hover>svg{translate:3px}}
.row .t{flex:1 1 0;min-width:0}
.row b,.row small{display:block}
.row b{font-weight:600}.row small{font-size:13px;color:var(--mute);margin-top:1px}
.row.past b{font-weight:500;line-height:1.35}.row.new b{font-weight:600}
.row.past b,.row.past small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row.doc{min-height:42px}.row.doc b{font-weight:500;line-height:1.35;overflow-wrap:anywhere}.row.doc.find b{font-weight:600}
.lift .label{margin:0;padding:11px 14px 0;font-size:13px;font-weight:600}.label+.row{padding-top:7px}
.pict{width:32px;height:32px;border-radius:9px;background:var(--soft);display:grid;place-items:center;flex-shrink:0}
.dotnew{width:8px;height:8px;border-radius:50%;background:var(--focus)}
.bar{display:flex;align-items:center;gap:6px;padding:10px;border-bottom:1px solid var(--rule);flex-shrink:0}
.bar .t{flex:1 1 0;min-width:0;padding-inline-start:4px}
.bar h2{margin:0;font-size:14px;font-weight:600;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar p{margin:0;font-size:12px;color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar.top-level{position:relative;justify-content:center;min-height:52px}.top-level h2{font-size:15px}.top-level .round{position:absolute;inset-inline-end:10px;bottom:7px}
.bar.bare{border:0;padding-bottom:0}
.bar:has(.menu){position:relative}
.menu{position:absolute;top:calc(100% - 6px);inset-inline-end:12px;z-index:2;min-width:220px;padding:6px;background:var(--lift);border-radius:14px;box-shadow:0 0 0 1px var(--hair),0 8px 28px rgb(8 12 28/.2);transform-origin:90% 0}
.menu button{display:flex;align-items:center;gap:12px;width:100%;min-height:38px;padding:0 12px;border-radius:9px;transition:background-color .15s}
.menu button:focus{background:var(--hover);outline-offset:-2px}
@media (hover:hover){.menu button:not(:disabled):hover{background:var(--hover)}}
.menu .size{display:none}
.hunt{gap:0}.hunt .seek{flex:1 1 0;min-width:0;height:36px;margin-inline-end:6px}.hunt .round{width:28px;height:28px}.hunt [role=status]{font-size:12px;white-space:nowrap}
.say mark{background:#ffe08a;color:#1c2238;border-radius:3px}.say mark.at{background:#ff9f43}
.bar .t~.round+.round{margin-inline-start:-6px}
.ask{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:10px;padding:14px 14px 4px}
.need{flex:1 1 0;min-height:190px;display:flex;flex-direction:column;background:var(--wash);border-radius:14px;padding:12px 14px 4px}
.fit .ask{flex:0 1 auto}.fit .need{flex:none;height:220px}
.need textarea{flex:1 1 0;min-height:90px;resize:none;line-height:1.5}
.add{display:inline-flex;align-items:center;gap:6px;min-height:36px;font-size:13px;font-weight:500;padding-inline-end:8px}
.who{display:block;position:relative;flex-shrink:0;border:1px solid var(--line);border-radius:12px;color:var(--mute);cursor:text}.who.who:focus-within{border-color:var(--at);box-shadow:none}
.who input{display:block;width:100%;height:46px;padding:17px 14px 3px;border-radius:inherit;color:var(--ink)}
.who span{position:absolute;left:14px;top:12px;line-height:21px;pointer-events:none;transform-origin:0 0;transition:transform .15s cubic-bezier(.2,0,0,1)}
.who input:is(:focus,:not(:placeholder-shown),:-webkit-autofill)+span{transform:translateY(-8px) scale(.8)}
.err{margin:0;font-size:13px;color:var(--bad)}
.send{min-height:40px;border-radius:20px;background:var(--brand);box-shadow:inset 0 0 0 1px var(--edge);color:var(--on);font-weight:600;text-align:center;padding:0 18px;flex-shrink:0;transition:scale .15s,opacity .15s}
.send:active{scale:.98}
.fine{margin:0;font-size:12px;color:var(--mute);text-align:center}
.thread{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:12px;padding:16px 14px}
.list{display:flex;flex-direction:column;gap:16px}.list .joined{margin-top:-12px}
.me{align-self:flex-end;max-width:80%;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.them{align-self:flex-start;max-width:86%;display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.say{padding:8px 13px;line-height:1.5;overflow-wrap:anywhere;white-space:pre-wrap}
.me .say{background:var(--brand);box-shadow:inset 0 0 0 1px var(--edge);color:var(--on);border-radius:16px}
.them .say{background:var(--wash);border-radius:16px}
.me:not(.tail) .say{border-bottom-right-radius:4px}.me.joined .say{border-top-right-radius:4px}
.them:not(.tail) .say{border-bottom-left-radius:4px}.them.joined .say{border-top-left-radius:4px}
.shot{display:block;border-radius:14px;overflow:hidden;box-shadow:inset 0 0 0 1px rgb(0 0 0/.1);background:var(--wash)}
.shot img{display:block;max-width:220px;max-height:220px;min-width:60px;min-height:60px;object-fit:cover}
.cap{font-size:12px;color:var(--mute);padding-inline:13px}
.cap button{font-weight:600;color:var(--bad);text-decoration:underline;text-underline-offset:3px;padding:6px 0}
.note{align-self:center;font-size:12px;color:var(--mute);text-align:center;padding:2px 0}
.typing{display:flex;gap:5px;background:var(--wash);border-radius:16px;padding:12px 13px}
.typing i{width:6px;height:6px;border-radius:50%;background:var(--mute);animation:dot 1.1s infinite}
.typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}
.track{border:1px solid var(--rule);border-radius:16px;padding:12px 14px 14px}
.track>div:first-child{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.track b{font-weight:600}.track span{font-size:12px;color:var(--mute)}
.track p{margin:2px 0 0;font-size:13px;color:var(--mute);overflow-wrap:anywhere}
.steps{display:flex;gap:4px;margin-top:10px}
.steps i{flex:1 1 0;height:5px;border-radius:4px;background:var(--track)}.steps i.on{background:linear-gradient(var(--brand),var(--brand)) no-repeat var(--track);box-shadow:inset 0 0 0 1px var(--edge)}
.now .steps .new{animation:fill .6s .15s cubic-bezier(.2,0,0,1) backwards}
.tabs{display:flex;flex-shrink:0;padding:4px 8px 6px;border-top:1px solid var(--rule)}
.tabs button{position:relative;flex:1 1 0;display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 0 4px;border-radius:12px;font-size:12px;line-height:16px;font-weight:500;color:var(--mute);transition:color .15s}
.tabs [aria-current]{color:var(--ink);font-weight:600}.tabs [aria-current] svg{color:var(--focus);fill:var(--soft)}
@media (hover:hover){.tabs button:hover{color:var(--ink)}}
.tabs button:focus-visible{outline-offset:-3px}
.tabs i{position:absolute;top:2px;left:calc(50% + 5px);min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#b3261e;color:#fff;font-size:10px;line-height:16px;font-style:normal;font-weight:600;text-align:center;box-shadow:0 0 0 2px var(--bg)}
.talks{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.talks .row{background:none;padding-block:11px}.talks .row:last-child{border-bottom:1px solid var(--rule)}
.none{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:24px;text-align:center;color:var(--mute)}
.none b{margin-top:4px;font-size:15px;font-weight:600;color:var(--ink)}.none p{margin:0;max-width:260px;text-wrap:balance}
.start{display:flex;justify-content:center;flex-shrink:0;padding:8px 14px 12px}
.help,.read{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:16px}
.help{display:flex;flex-direction:column;gap:10px}
.seek{display:flex;align-items:center;gap:8px;height:40px;padding:0 12px;flex-shrink:0;border-radius:12px;background:var(--wash);color:var(--mute);cursor:text}
.seek input{flex:1 1 0;min-width:0;height:100%;color:var(--ink)}
.seek input::-webkit-search-cancel-button{display:none}
.help .fine:empty{display:none}
.read{padding:10px 18px 20px;overflow-wrap:anywhere;line-height:1.5}
.read h3{margin:0 0 12px;font-size:20px;line-height:1.25;font-weight:600;letter-spacing:-.015em;text-wrap:balance}
.read h4,.read h5{margin:20px 0 5px;font-size:16px;line-height:1.3;font-weight:600}.read h5{font-size:14px}
.read :is(p,ul,ol,pre,blockquote,table){margin:0 0 12px}
.read>:is(p:not(.fine,[role]),ul,ol,blockquote,table){font-family:"Website Chat Reading",Georgia,serif;font-size:16px;line-height:1.55}
.read :is(ul,ol){padding-inline-start:22px}.read li{margin-bottom:5px}.read li>:is(ul,ol){margin:5px 0 0}
.read :is(a,.to){color:inherit;font-weight:500;text-decoration:underline;text-decoration-color:var(--focus);text-decoration-thickness:2px;text-underline-offset:3px}
.read .to{display:inline;border-radius:3px}
.read :is(code,pre){font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;background:var(--wash);border-radius:6px}
.read code{padding:1px 5px}.read pre{padding:12px 14px;border-radius:12px;white-space:pre-wrap}
.read blockquote{padding:12px 14px;border-radius:12px;background:var(--soft)}.read blockquote>:last-child{margin-bottom:0}
.read hr{border:0;border-top:1px solid var(--rule);margin:20px 0}
.read table{display:block;overflow-x:auto;overflow-wrap:normal;border-collapse:collapse}
.read td{padding:7px 12px 7px 0;border-bottom:1px solid var(--rule);vertical-align:top;text-align:start}.read tr:first-child td{font-weight:600}
.wrote{display:flex;align-items:center;gap:10px;margin:0 0 16px;font-size:13px;line-height:1.4;color:var(--mute)}.wrote div span{display:block}
.toc{margin:0 0 16px;border-radius:12px;background:var(--lift);box-shadow:0 0 0 1px var(--hair),0 2px 6px rgb(28 34 56/.06)}
.toc summary{display:flex;align-items:center;justify-content:space-between;min-height:40px;padding:0 14px;border-radius:inherit;font-weight:500;cursor:pointer;list-style:none;-webkit-tap-highlight-color:transparent}
.toc summary::-webkit-details-marker{display:none}
.toc summary svg{transition:rotate .2s cubic-bezier(.2,0,0,1)}.toc[open] summary svg{rotate:180deg}
.toc[open] summary{border-radius:12px 12px 0 0;border-bottom:1px solid var(--rule)}
.toc div{padding:6px 0}
.toc button{display:block;width:100%;min-height:34px;padding:6px 14px;line-height:1.35}.toc .in{padding-inline-start:28px}
.toc button:focus-visible{outline-offset:-3px;border-radius:10px}
@media (hover:hover){.toc button:hover{background:var(--hover)}}
.read :is(h4,h5):focus{outline:none}
.size{display:none}
.still-stuck{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:24px;padding-top:14px;border-top:1px solid var(--rule)}
.still-stuck .send{min-height:36px}
.rate{width:min(100%,300px);border:1px solid var(--rule);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:8px;text-align:center}
.rate h3{margin:0;font-size:14px;line-height:20px;font-weight:600}
.home,.ask,.thread,.talks,.help,.read{scrollbar-width:thin;scrollbar-color:rgb(128 134 150/.5) transparent}
.marks{display:grid;grid-template-columns:repeat(5,1fr);gap:2px;margin:0 -10px}
.marks button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 0;border-radius:10px;font-size:11px;line-height:15px;color:var(--mute);text-align:center;white-space:nowrap}
.marks button:focus-visible{outline-offset:-2px}
.marks i{font-style:normal;font-size:24px;line-height:30px;transition:opacity .15s}
.marks .on{box-shadow:inset 0 0 0 1px var(--focus);color:var(--ink);font-weight:600}
.marks:has(.on) button:not(.on,:hover) i{opacity:.5}
.rate form{display:flex;flex-direction:column;gap:8px}
.rate input{width:100%;height:38px;border:1px solid var(--line);border-radius:10px;background:var(--bg);padding:0 12px}
.rate input:focus{border-color:var(--at)}
.rate form button{min-height:38px;border-radius:19px;background:var(--brand);box-shadow:inset 0 0 0 1px var(--edge);color:var(--on);font-weight:600;text-align:center}
.rate form .err:empty{display:none}
.comp{padding:8px 12px 2px;flex-shrink:0}
.comp .err{padding:0 4px 8px}
.comp .box{border-radius:16px;padding:4px;box-shadow:0 0 0 1px var(--line)}.comp .box:focus-within{box-shadow:0 0 0 1px var(--at)}
.comp .line{display:flex;align-items:center;justify-content:space-between}.comp .round{width:32px;height:32px}
.comp textarea{display:block;width:100%;height:38px;max-height:130px;resize:none;padding:9px 10px;line-height:20px}
.go{background:var(--brand);box-shadow:inset 0 0 0 1px var(--edge);color:var(--on)}
.pend{display:flex;align-items:center;gap:10px;padding:2px 6px 2px 10px;font-size:13px}
.pend span{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pend button{min-height:36px;font-weight:600}
.need .pend{padding-inline:0}
.by{display:flex;align-items:center;justify-content:center;gap:6px;min-height:28px;flex-shrink:0;padding-bottom:4px;font-size:11px;color:var(--mute);text-decoration:none}
.by b{font-weight:600}
@media (hover:hover){.by:hover b{text-decoration:underline;text-underline-offset:3px}}
.by:focus-visible{outline-offset:-4px;border-radius:12px}
@keyframes rise{from{opacity:0;transform:translateY(10px)}}
@keyframes grow{from{opacity:0;transform:translateY(24px) scale(.9)}}
@keyframes sent{from{opacity:0;transform:translateY(20px) scale(.94)}}
@keyframes pop{from{opacity:0;transform:scale(.5)}}
@keyframes flip{from{opacity:0;transform:rotate(-70deg) scale(.6)}}
@keyframes fill{from{background-size:0 100%}to{background-size:100% 100%}}
@keyframes dot{30%{transform:translateY(-4px)}}
.rise{animation:rise .28s cubic-bezier(.2,0,0,1)}
.me.rise{animation-name:sent;transform-origin:100% 100%}
.grow{animation:grow .38s cubic-bezier(.2,0,0,1);transform-origin:var(--from) 100%}
.win.grow :is(.top h2,.top p,.lift){animation:rise .4s .08s cubic-bezier(.2,0,0,1) backwards}
.win.grow .top p{animation-delay:.13s}.win.grow .lift{animation-delay:.18s}.win.grow .lift+.lift{animation-delay:.24s}
.sq :is(.win,.tabs button,.peek,.peek .open,.lift,.row,.pict,.need,.who,.send,.me .say,.them .say,.shot,.track,.steps i,.rate,.rate input,.rate form button,.marks button,.comp .box,.seek,.menu,.menu button,.toc,.toc summary,.read pre,.read blockquote,.typing,.round,.launch,.launch.wide){border-radius:4px}
.dock.page{inset:0;align-items:center;justify-content:center;background:var(--wash)}
.page .win{width:min(480px,100%);height:min(760px,calc(100% - 48px))}
@media (min-width:760px){
.win.wide{width:min(680px,calc(100vw - 48px));height:min(780px,calc(100vh - 116px))}.page .win.wide{width:720px;height:min(860px,calc(100% - 48px))}
.size{display:grid}.menu .size{display:flex}
.wide .read{padding:12px 32px 28px}.wide .read h3{font-size:24px;margin-bottom:10px}.wide .read h4{margin-top:24px;font-size:18px}.wide .read h5{margin-top:18px;font-size:15px}
}
@media (max-width:480px),(max-height:600px){.up .launch{display:none}}
@media (max-height:680px){.top h2{margin-top:20px}}
@media (max-height:600px){.dock:not(.page) .win{height:calc(100vh - 48px)}}
@media (max-height:480px){.top{padding:10px 20px 6px}.leave{top:8px}.top h2{margin:6px 0 0;font-size:20px}.top p:not([role]){display:none}.tabs{padding-top:2px}.tabs button{flex-direction:row;justify-content:center;gap:8px}}
@media (max-width:480px){
.dock{right:16px;bottom:16px}.dock.left{left:16px}
.dock.up{inset:0;top:var(--over,0);bottom:auto;height:var(--tall,100dvh)}
.dock .win,.dock .win.fit{width:100%;height:100%;max-height:none;box-shadow:none}.dock.up .win.win.win{border-radius:0}
.top{padding-top:calc(20px + env(safe-area-inset-top))}.leave{top:calc(16px + env(safe-area-inset-top))}.bar{padding-top:calc(10px + env(safe-area-inset-top))}
.by{padding-bottom:calc(4px + env(safe-area-inset-bottom))}.tabs{padding-bottom:calc(6px + env(safe-area-inset-bottom))}
}
@media (hover:none){
input,textarea{font-size:16px}.round{width:44px;height:44px}.comp .round,.add{height:40px;min-height:40px}.comp .round{width:40px}
.bar{padding-block:6px}.top-level .round{bottom:4px}.row.doc,.toc button,.toc summary,.send,.rate form button,.rate input,.still-stuck .send,.menu button{min-height:44px}.seek,.hunt .seek{height:44px}.hunt .round{width:36px;height:44px}
}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
.still{display:flex;flex-direction:column;align-items:flex-end;gap:14px;width:384px;max-width:100%;margin:0 auto}.still.left{align-items:flex-start}.still .win{max-width:100%}`;

  const night = matchMedia("(prefers-color-scheme:dark)");
  const photo = (id) => `${ORIGIN}/v1/chat/photos/${encodeURIComponent(id)}`;
  /** The business's look on `root`: its colour, the words on that, and the classes for the rest. */
  function paint(root, { color, look }) {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = Number.parseInt(color.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const dark = look.theme === "dark" || (look.theme === "auto" && night.matches);
    root.classList.toggle("dark", dark);
    root.classList.toggle("left", look.side === "left");
    root.classList.toggle("sq", look.corners === "square");
    const black = look.text === "black" || (look.text !== "white" && light > 0.179);
    const [on, off] = black ? ["#000", "#fff"] : ["#fff", "#000"];
    // A colour close to the window's own needs an outline to be seen.
    const faint = dark ? light < 0.06 : light > 0.7;
    // Their colour, darkened or lightened only as far as 3:1 against the window needs.
    const part = dark ? Math.min(1, 0.83 / (1 - light)) : Math.min(1, 0.27 / light);
    for (const [k, v] of Object.entries({
      brand: color,
      focus:
        part < 1
          ? `color-mix(in srgb-linear, ${color} ${100 * part}%, ${dark ? "#fff" : "#000"})`
          : color,
      on,
      off,
      edge: faint ? (dark ? "rgb(255 255 255/.3)" : "rgb(8 12 28/.3)") : "transparent",
      soft: `color-mix(in srgb, ${color} ${dark ? 30 : 17}%, var(--bg))`,
    }))
      root.style.setProperty(`--${k}`, v);
  }
  const EASE = "cubic-bezier(.2,0,0,1)";
  const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
  /** Plays one movement and calls `then` after it, or straight away for somebody who wants less motion. */
  function move(node, frames, ms, then, delay = 0) {
    if (!node || calm()) return then?.();
    node.animate(frames, {
      duration: ms,
      delay,
      easing: EASE,
      fill: then ? "forwards" : "backwards",
    });
    if (then) setTimeout(then, ms);
  }

  // A browser outlines what they clicked as soon as they press any key, Shift included, as for a
  // screenshot. So the outline waits for a key that moves around or presses something.
  const pointed = new CSSStyleSheet();
  const outline = (on) => pointed.replaceSync(on ? "" : ".root :focus-visible{outline:none}");
  document.addEventListener("pointerdown", () => outline(false), { capture: true, passive: true });
  document.addEventListener(
    "keydown",
    (e) => {
      if (!e.metaKey && /^(Tab|Enter| |Escape|Arrow.*)$/.test(e.key)) outline(true);
    },
    { capture: true, passive: true },
  );
  const powered = () =>
    h(
      "a",
      { class: "by", href: `${ORIGIN}/?ref=website-chat`, target: "_blank", rel: "noopener" },
      h("span", {}, "Powered by ", h("b", {}, "Passalong")),
    );

  let sheet;
  /** A shadow root on `host`, with the chat's font and styles, and the element everything goes in. */
  function stage(host, cls) {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      // Passalong's own fonts (DESIGN.md §2), under names the page can't have. Each is fetched when words
      // first need it, so the reading one waits for a guide. A page whose CSP refuses them shows the system's.
      for (const [name, file, weight, style] of [
        ["Website Chat", "geist-var", "100 900", "normal"],
        ["Website Chat Reading", "newsreader-var", "200 800", "normal"],
        ["Website Chat Reading", "newsreader-italic-var", "200 800", "italic"],
      ])
        document.fonts.add(
          new FontFace(name, `url(${ORIGIN}/fonts/${file}.woff2)`, {
            weight,
            style,
            display: "swap",
          }),
        );
    }
    const shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    shadow.adoptedStyleSheets = [sheet, pointed];
    const root = h("div", { class: `root ${cls}`, lang: "en" });
    shadow.replaceChildren(root);
    return root;
  }

  const STEP = {
    planned: [2, "Planned", "We have decided to make this."],
    started: [3, "Being made", "Somebody is working on it now."],
    shipped: [4, "It is ready", "You can use it from today."],
  };
  /** A decision in words: what it is called, and what it means. */
  const stepped = (x) =>
    x.step === "declined" ? ["Not for now", x.reason] : STEP[x.step].slice(1);
  const iconButton = (name, label, onclick, cls = "") =>
    h(
      "button",
      { type: "button", class: `round ${cls}`, "aria-label": label, onclick },
      icon(name),
    );

  /** One guide in a list. */
  const guideRow = (g, read) =>
    h(
      "button",
      { type: "button", class: "row doc", onclick: () => read(g) },
      h("span", { class: "t" }, h("b", {}, g.title)),
      icon("go", 16),
    );
  /** How many guides the first screen lists before it offers the rest by search. */
  const GUIDES = 3;
  const DRAWN = new Set(
    "p h4 h5 ul ol li strong em del code pre blockquote hr br table tr td".split(" "),
  );
  /** A guide's pieces (guide.ts) as elements. `read` opens another guide by its id. */
  const drawn = (pieces, read) =>
    pieces.flatMap((x) => {
      if (typeof x === "string") return x;
      const kids = drawn(x.c, read);
      if (x.guide)
        return h("button", { type: "button", class: "to", onclick: () => read(x.guide) }, kids);
      if (/^https?:/.test(x.href))
        return h(
          "a",
          { href: x.href, target: "_blank", rel: "noopener noreferrer nofollow" },
          kids,
        );
      if (/^(mailto|tel):/.test(x.href)) return h("a", { href: x.href }, kids);
      return DRAWN.has(x.t) ? h(x.t, x.t === "ol" && { start: x.from }, kids) : kids;
    });

  /** One conversation in a list: the latest said in it, by whom, and when. */
  const talkRow = (cfg, x, open) =>
    h(
      "button",
      { type: "button", class: `row past ${x.unread ? "new" : ""}`, onclick: () => open(x.id) },
      faceOf(cfg, x.by || cfg.name, 32),
      h(
        "span",
        { class: "t" },
        h("b", {}, x.step || !x.by ? x.title : x.text || "Sent a photo"),
        h(
          "small",
          {},
          [x.step ? stepped(x)[0] : x.by || "You", x.closed && !x.step && "Closed"]
            .filter(Boolean)
            .join(" \u00b7 "),
          " \u00b7 ",
          h("time", { datetime: x.at }, ago(x.at)),
        ),
      ),
      x.unread && h("span", { class: "dotnew", role: "img", "aria-label": "New reply" }),
      icon("go", 16),
    );
  /** The screens with a tab each: the rest open over them, and Back returns to the one they left. */
  const TABS = { home: "Home", messages: "Messages", help: "Help" };
  const drawTabs = (cfg, at, go) =>
    h(
      "nav",
      { class: "tabs", "aria-label": "Chat" },
      Object.entries(TABS)
        .filter(([key]) => key !== "help" || cfg.guides?.length)
        .map(([key, label]) => {
          const fresh = key === "messages" ? cfg.conversations.filter((x) => x.unread).length : 0;
          return h(
            "button",
            {
              type: "button",
              "aria-current": key === at && "page",
              "aria-label": fresh > 0 && `${label}, ${fresh} new`,
              onclick: () => go(key),
            },
            icon(key === "messages" ? "chat" : key, 22),
            label,
            fresh > 0 && h("i", { "aria-hidden": "true" }, fresh),
          );
        }),
    );

  function drawHome(cfg, { close, pick, open, read, search, notice }) {
    const guides = cfg.guides || [];
    // News first, then whatever is still going on. One that is over stays under Messages.
    const recent = cfg.conversations.find((x) => x.unread) || cfg.conversations[0];
    const hello = cfg.customer?.name
      ? cfg.greeting.replace(
          /^(hello|hi|hey|welcome)\b/i,
          `$1 ${cfg.customer.name.split(/\s+/)[0]}`,
        )
      : cfg.greeting;
    const { logo, image, rows } = cfg.look;
    const header = cfg.look.header === "image" && !image ? "solid" : cfg.look.header;
    const mark = logo
      ? h("img", {
          class: "logo",
          src: photo(logo),
          alt: cfg.name,
          onerror: () => mark.replaceWith(faces(cfg, 32)),
        })
      : faces(cfg, 32);
    const top = h(
      "div",
      { class: `top ${header}` },
      h("div", { class: "mark" }, mark),
      h("h2", {}, hello.replace(/([.!?])\s+/, "$1\n")),
      h("p", notice && { role: "alert" }, notice || replies(cfg)),
    );
    // Their colour, behind everything: as deep as the greeting is, then fading under the first cards.
    // Past the window's sides, and drawn as one piece (the opacity), or a page drawn scaled shows a
    // white line down each side, from under the fade.
    const paper = h("i");
    const tint = h("div", { class: `tint ${header}`, "aria-hidden": "true" }, paper);
    new ResizeObserver(() => tint.style.setProperty("--deep", `${top.offsetHeight}px`)).observe(
      top,
    );
    // Darkened enough that white words reach 4.5:1 on a white picture.
    if (header === "image")
      paper.style.backgroundImage = `linear-gradient(rgb(0 0 0/.55),rgb(0 0 0/.55)),url("${photo(image)}")`;
    // It stays in its corner while the rest scrolls, on their colour once a card may be under it.
    const leave =
      close && iconButton("x", "Close chat", close, `leave ${header === "image" ? "pale" : ""}`);
    return [
      tint,
      leave,
      h(
        "div",
        {
          class: "home",
          onscroll: (e) => leave && leave.classList.toggle("over", e.target.scrollTop > 60),
        },
        top,
        recent &&
          (recent.unread || !recent.closed) &&
          h(
            "div",
            { class: "lift", role: "group", "aria-label": "Recent message" },
            h("p", { class: "label" }, "Recent message"),
            talkRow(cfg, recent, open),
          ),
        h(
          "div",
          { class: "lift" },
          rows.map((x) => {
            const link = x.does === "link";
            return h(
              link ? "a" : "button",
              link
                ? { class: "row", href: x.url, target: "_blank", rel: "noopener" }
                : { type: "button", class: "row", onclick: () => pick(x) },
              h("span", { class: "pict" }, icon(x.icon, 18)),
              h("span", { class: "t" }, h("b", {}, x.title), x.line && h("small", {}, x.line)),
              icon(link ? "out" : "go", 16),
            );
          }),
        ),
        guides.length > 0 &&
          h(
            "div",
            { class: "lift docs", role: "group", "aria-label": "Guides" },
            guides.length > GUIDES &&
              h(
                "button",
                { type: "button", class: "row doc find", onclick: search },
                h("span", { class: "t" }, h("b", {}, "Search for help")),
                icon("find", 16),
              ),
            guides.slice(0, GUIDES).map((g) => guideRow(g, read)),
          ),
      ),
    ].filter(Boolean);
  }

  /** The top of a screen that has a tab. */
  const tabBar = (title, close) =>
    h(
      "div",
      { class: "bar top-level" },
      h("h2", {}, title),
      close && iconButton("x", "Close chat", close),
    );
  const drawBar = (cfg, title, line, back, close, tool) =>
    h(
      "div",
      { class: "bar" },
      iconButton("back", "Back", back),
      faces(cfg, 32),
      h("div", { class: "t" }, h("h2", {}, title), line),
      tool,
      close && iconButton("x", "Close chat", close),
    );

  /** The form a choice opens, for a customer to write in or for the hub to show. */
  function askForm(cfg, { title, hint }) {
    const text = h("textarea", {
      "aria-label": title,
      placeholder: hint || "Write a message",
      maxlength: 4000,
    });
    const email =
      !cfg.customer?.email &&
      h("input", {
        type: "email",
        autocomplete: "email",
        maxlength: 200,
        required: true,
        // Never seen: it is how the styles know the field is empty.
        placeholder: " ",
      });
    const trouble = h("p", { class: "err", role: "alert", hidden: true });
    const button = h("button", { type: "submit", class: "send" }, `Send to ${cfg.name}`);
    const add = h("button", { type: "button", class: "add" }, icon("clip", 17), "Add a photo");
    const tools = h("div", {}, add);
    const form = h(
      "form",
      { class: "ask", novalidate: true },
      h("div", { class: "need box" }, text, tools),
      email && h("label", { class: "who box" }, email, h("span", {}, "Email")),
      trouble,
      button,
      h(
        "p",
        { class: "fine" },
        cfg.emails
          ? "We reply here, and by email if you leave."
          : "We reply here, and you can come back any time.",
      ),
    );
    return { form, text, email, trouble, button, add, tools };
  }

  /** The button that opens the chat, with the business's words on it when it has some. */
  const launcher = (cfg, { cls = "", fresh = 0, onclick } = {}, badge = null) =>
    h(
      "button",
      {
        type: "button",
        class: `launch ${cfg.look.size} ${cfg.look.label ? "wide" : ""} ${cls}`,
        "aria-label": (cfg.look.label || "Open chat") + (fresh ? `, ${fresh} new` : ""),
        onclick,
      },
      cfg.look.label ? icon("chat", 22, 1.8) : icon("chat", 28, 1.6),
      cfg.look.label,
      badge,
    );
  /** The same button while the chat is open, which closes it. */
  const closer = (cfg, onclick) =>
    h(
      "button",
      {
        type: "button",
        class: `launch open flip ${cfg.look.size}`,
        "aria-label": "Close chat",
        onclick,
      },
      icon("down", 28, 1.8),
    );

  /** What the page's own button asked for before this script arrived: the code it is given keeps it. */
  const early = window.WebsiteChat?.asked;

  // The hub's setup page draws the real window from what is being typed there: the first screen, or
  // the form that choice `at` opens. `go` is told which one is pressed, or -1 for Back.
  window.WebsiteChat = {
    icons: ICON,
    preview(host, cfg, at = -1, go = () => {}) {
      const none = () => {};
      const held = host.shadowRoot?.activeElement;
      const root = stage(host, "still");
      paint(root, cfg);
      const { rows } = cfg.look;
      const row = rows[at];
      const win = h(
        "div",
        { class: "win fit" },
        row
          ? [
              drawBar(cfg, row.title, h("p", {}, cfg.name), () => go(-1), none),
              askForm(cfg, row).form,
              powered(),
            ]
          : [
              drawHome(
                { conversations: [], customer: null, ...cfg },
                { close: none, pick: (x) => go(rows.indexOf(x)), open: none, read: none },
              ),
              drawTabs({ conversations: [], ...cfg }, "home", none),
            ],
      );
      root.append(win, launcher(cfg));
      // Only moving between the two screens works here: nothing sends, closes or leaves the page.
      for (const n of root.querySelectorAll("form,a,.launch,.docs,.tabs,[aria-label='Close chat']"))
        n.inert = true;
      if (held) win.querySelector("button:not([inert])")?.focus({ preventScroll: true });
    },
  };

  const id = script.dataset.id;
  if (!id) return;
  const running = { tag, host: null };
  window.WebsiteChat.running = running;
  const alone = script.dataset.page !== undefined;

  // ---- what this browser remembers, and calling the server --------------------------------------

  const KEY = `website-chat:${id}`;
  let kept = {};
  try {
    kept = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {}
  function keep(more) {
    Object.assign(kept, more);
    try {
      localStorage.setItem(KEY, JSON.stringify(kept));
    } catch {}
  }
  const random = () =>
    [...crypto.getRandomValues(new Uint8Array(40))].map((b) => (b % 36).toString(36)).join("");
  const signed = script.dataset.customer || "";
  let asCustomer = Boolean(signed);
  // From an email: the code that opens its conversation, and the answer chosen there to how it went.
  // Out of the address at once, before it is copied.
  const [, link, chosen] =
    /^#website-chat=([a-z0-9]{40})(?:&rate=([1-5]))?$/.exec(location.hash) || [];
  /** That answer, until the conversation is drawn. Only filled in: they send it themselves. */
  let answer = Number(chosen || 0);
  if (link) history.replaceState(history.state, "", location.pathname + location.search);
  /** Why that conversation did not open, on the first screen. */
  let notice = "";
  /** Who this is. A visitor gets their token when they first send something, never before. */
  function auth(sending) {
    if (asCustomer) return signed;
    if (!kept.token && sending) keep({ token: `cv_${random()}` });
    return kept.token || "";
  }
  async function call(path, { body, raw, headers } = {}) {
    const token = auth(Boolean(body || raw));
    let res;
    try {
      res = await fetch(`${ORIGIN}/v1/chat/${encodeURIComponent(id)}${path}`, {
        method: body || raw ? "POST" : "GET",
        headers: {
          ...(token && { authorization: `Bearer ${token}` }),
          ...(body && { "content-type": "application/json" }),
          ...headers,
        },
        body: raw || (body && JSON.stringify(body)),
        referrerPolicy: "no-referrer",
      });
    } catch {
      throw new Error("You seem to be offline. Try again.");
    }
    const got = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return got;
    throw Object.assign(new Error(got?.message || "That didn't work. Try again."), {
      status: res.status,
    });
  }

  // ---- the chat ---------------------------------------------------------------------------------

  let cfg;
  let root;
  let isOpen = false;
  let view = "home";
  /** The tab they are on, or left for the screen in front of them. */
  let tab = "home";
  /** The screen drawn last, to tell which way the next one comes in. */
  let shown = "";
  /** The conversation in front of them, and messages of theirs still on the way. */
  let conv = null;
  let outbox = [];
  /** Goes up with every change made here, so an answer asked for before it is not drawn over it. */
  let turn = 0;
  let screen = {};
  /** When the window will have finished moving. */
  let settled = 0;
  /** The times on the list as last drawn, which grow old while it stays open. */
  let times = "";
  const ages = (c) => c.conversations.map((x) => ago(x.at)).join();
  let dismissed = "";
  let timer;
  let active = Date.now();
  const drafts = {};

  const unread = () => cfg.conversations.filter((x) => x.unread);

  function draw(focus = true) {
    root.classList.toggle("up", isOpen);
    if (!isOpen) return drawShut();
    const win = h("div", {
      class: `win ${(view === "guide" && !kept.narrow) || (view === "talk" && kept.wide) ? "wide" : ""}`,
      role: alone ? "main" : "dialog",
      "aria-label": `Chat with ${cfg.name}`,
    });
    screen = {};
    times = ages(cfg);
    if (view === "home")
      win.append(
        ...drawHome(cfg, {
          close: !alone && shut,
          pick: (x) => ask(x),
          open: openConversation,
          read: (g) => read(g, back),
          search: () => {
            seeking = true;
            go("help");
          },
          notice,
        }),
      );
    else if (view === "ask") drawAsk(win);
    else if (view === "messages") drawMessages(win);
    else if (view === "help") drawHelp(win);
    else if (view === "guide") drawGuide(win);
    else drawTalk(win);
    if (TABS[view]) {
      screen.tabs = drawTabs(cfg, view, go);
      win.append(screen.tabs);
    }
    // Under the tabs it read as one more of them.
    else win.append(powered());
    const was = root.querySelector(".win");
    const LISTS = ".home,.talks,.help";
    const place = was && {
      height: was.offsetHeight,
      width: was.offsetWidth,
      scroll: was.querySelector(`.thread,${LISTS}`)?.scrollTop,
      list: was.querySelector(LISTS)?.scrollTop,
    };
    if (!was && !alone) win.classList.add("grow");
    if (!was || focus) settled = Date.now() + (was ? 400 : 700);
    // Redrawn because of news, not by them: whatever had the focus keeps its place, and so does the list.
    const held = [...root.querySelectorAll("button")].indexOf(root.getRootNode().activeElement);
    root.replaceChildren(
      win,
      ...(alone
        ? []
        : [root.querySelector(".launch.open") || closer(cfg, () => (isOpen ? shut() : show()))]),
    );
    if (!focus && place?.list) win.querySelector(LISTS).scrollTop = place.list;
    if (!focus && held >= 0) root.querySelectorAll("button")[held]?.focus({ preventScroll: true });
    if (screen.thread) drawThread(true);
    if (was && focus) swap(was, win, place);
    const phone = matchMedia("(max-width:480px)").matches;
    if (focus)
      (
        (!phone && screen.focus) ||
        (TABS[shown] && win.querySelector("[aria-current]")) ||
        win.querySelector("button")
      ).focus({ preventScroll: true });
    shown = view;
  }

  /** The window grows or shrinks from the size it was. */
  function resize(win, width, height) {
    if (height === win.offsetHeight && width === win.offsetWidth) return;
    const px = (w, t) => ({ width: `${w}px`, height: `${t}px` });
    move(win, [px(width, height), px(win.offsetWidth, win.offsetHeight)], 320);
  }
  /** From one screen to the next: the old one fades, then the new one slides in, and the window resizes. */
  function swap(was, win, { height, width, scroll }) {
    if (calm()) return;
    // From one tab to another nothing moves; a screen over them comes in from the right, and leaves to it.
    const flat = TABS[view] && TABS[shown];
    const way = flat ? 0 : TABS[view] || returning ? -1 : 1;
    returning = false;
    const slide = [{ opacity: 0, transform: `translateX(${28 * way}px)` }, {}];
    for (const n of win.children)
      if (!n.matches(flat ? ".tabs" : ".by")) move(n, slide, 280, null, 90);
    resize(win, width, height);
    const ghost = h("div", { class: "ghost", inert: true, "aria-hidden": "true" }, [
      ...was.childNodes,
    ]);
    ghost.style.height = `${height}px`;
    win.append(ghost);
    if (scroll) ghost.querySelector(".thread,.home,.talks,.help").scrollTop = scroll;
    move(ghost, [{}, { opacity: 0 }], 130, () => ghost.remove());
  }

  function drawShut() {
    const had = (cls) => root.querySelector(cls);
    const fresh = unread();
    const last = fresh[0];
    root.replaceChildren(
      ...[
        last &&
          dismissed !== last.at &&
          h(
            "div",
            { class: `peek ${had(".peek") ? "" : "grow"}`, role: "status" },
            h(
              "button",
              { type: "button", class: "open", onclick: show },
              faceOf(cfg, last.by || cfg.name, 32),
              h(
                "span",
                {},
                h("b", {}, last.step ? stepped(last)[1] : last.text || "Sent a photo"),
                h(
                  "small",
                  {},
                  last.step ? stepped(last)[0] : last.by || cfg.name,
                  " \u00b7 ",
                  h("time", { datetime: last.at, "aria-live": "off" }, ago(last.at)),
                ),
              ),
            ),
            iconButton(
              "x",
              "Dismiss",
              () => {
                dismissed = last.at;
                move(had(".peek"), [{}, { opacity: 0, transform: "scale(.94)" }], 150, () => {
                  if (!isOpen) draw(false);
                });
              },
              "x",
            ),
          ),
        launcher(
          cfg,
          {
            cls: had(".launch.open") ? "flip" : had(".launch") ? "" : "pop",
            fresh: fresh.length,
            onclick: show,
          },
          fresh.length > 0 &&
            h(
              "span",
              { class: `badge ${had(".badge") ? "" : "pop"}`, "aria-hidden": "true" },
              fresh.length,
            ),
        ),
      ].filter(Boolean),
    );
  }

  function show() {
    isOpen = true;
    // Back at the tab they were on, not a form they left. What they typed is there when they choose it again.
    if (view === "ask") view = tab;
    const [first] = unread();
    if (first) return openConversation(first.id);
    draw();
    poll();
  }
  function shut() {
    isOpen = false;
    const win = root.querySelector(".win");
    win.inert = true;
    win.style.transformOrigin = "var(--from) 100%";
    move(win, [{}, { opacity: 0, transform: "translateY(16px) scale(.94)" }], 180, () => {
      if (isOpen) return;
      draw(false);
      root.querySelector(".launch").focus({ preventScroll: true });
      poll();
    });
  }
  /** On the way back to a screen, so it comes in from the side it left by. */
  let returning = false;
  /** To a tab, by pressing it or on the way back to it. */
  function go(to) {
    notice = "";
    tab = to === "help" && !cfg.guides.length ? "home" : to;
    view = tab;
    sought = "";
    found = null;
    conv = null;
    outbox = [];
    draw();
    poll();
  }
  const back = () => go(tab);
  /** The row they picked. */
  let row;
  /** Where Back goes from its form. */
  let askedFrom = back;
  function ask(x, from = back) {
    row = x;
    askedFrom = from;
    view = "ask";
    draw();
  }

  /** What `open` put in a message box, so it can be changed until they edit it. */
  const filled = {};
  /** What the page asked for before the chat had loaded. */
  let waiting = early;
  // For the business's own buttons: WebsiteChat.open({ topic: "Sales", text: "Which plan ..." }).
  // It fills the message in and never sends it.
  window.WebsiteChat.open = (want = {}) => {
    if (!root) {
      waiting = want;
      return;
    }
    const topic = String(want.topic ?? "").trim();
    const text = String(want.text ?? "").slice(0, 4000);
    const x =
      (topic || text) &&
      cfg.look.rows.find(
        (y) => y.does !== "link" && (!topic || y.title.toLowerCase() === topic.toLowerCase()),
      );
    if (topic && !x) console.warn(`Website chat: no topic is called "${topic}".`);
    if (!x) return isOpen ? undefined : show();
    const key = `ask:${x.title}`;
    const fill = text && (!drafts[key] || drafts[key] === filled[key]);
    if (isOpen && view === "ask" && row.title === x.title && !fill) return;
    if (fill) drafts[key] = filled[key] = text;
    isOpen = true;
    ask(x);
    poll();
  };

  async function openConversation(of) {
    view = "talk";
    if (conv?.id !== of) {
      conv = { id: of };
      outbox = [];
    }
    draw();
    poll();
  }

  const bar = (title, line, { tool, from = back } = {}) => {
    const p = h("p", {}, line);
    screen.line = p;
    return drawBar(cfg, title, p, from, !alone && shut, tool);
  };

  // ---- every conversation

  function drawMessages(win) {
    const all = cfg.conversations;
    const x = question();
    win.append(
      tabBar("Messages", !alone && shut),
      h(
        "div",
        { class: "talks" },
        all.length
          ? all.map((c) => talkRow(cfg, c, openConversation))
          : h(
              "div",
              { class: "none" },
              icon("chat", 28, 1.5),
              h("b", {}, "No messages yet"),
              h("p", {}, `What you and ${cfg.name} write to each other is kept here.`),
            ),
      ),
      h(
        "div",
        { class: "start" },
        h("button", { type: "button", class: "send", onclick: () => ask(x) }, x.title),
      ),
    );
  }

  // ---- guides

  /** What was searched for and what was found, there again on the way back from a guide. */
  let sought = "";
  let found = null;
  let asking;
  /** They came to search, not to look through the list, so the box is ready to type in. */
  let seeking = false;
  const backTo = (then) => () => {
    returning = true;
    then();
  };
  /** The choice for asking the team something. */
  const question = () => {
    const forms = cfg.look.rows.filter((x) => x.does !== "link");
    return forms.find((x) => x.type === "question") || forms[0];
  };
  /** The form for asking the team, from a guide or a search that didn't help. */
  const askUs = (from) => ask(question(), from);
  const results = backTo(() => {
    view = tab = "help";
    seeking = true;
    draw();
  });
  function drawHelp(win) {
    const input = h("input", {
      type: "search",
      "aria-label": "Search for help",
      placeholder: "Search for help",
      maxlength: 200,
      autocomplete: "off",
      enterkeyhint: "search",
    });
    input.value = sought;
    const list = h("div", { class: "lift", role: "group", "aria-label": "Guides" });
    const line = h("p", { class: "fine", role: "status" });
    const stuck = h("div", { class: "lift" }, [
      h(
        "button",
        { type: "button", class: "row doc", onclick: () => askUs(results) },
        h("span", { class: "t" }, h("b", {}, `Ask ${cfg.name}`)),
        icon("go", 16),
      ),
    ]);
    const show = (say = "") => {
      const guides = found || cfg.guides;
      list.replaceChildren(...guides.map((g) => guideRow(g, (x) => read(x, results))));
      list.hidden = !guides.length;
      line.textContent =
        say || (found && !found.length ? "No guide matches. Try other words, or ask us." : "");
      stuck.hidden = !found;
    };
    const seek = async () => {
      const q = input.value.trim();
      if (q === sought) return;
      sought = q;
      if (!q) {
        found = null;
        return show();
      }
      try {
        const got = await call(`/guides?q=${encodeURIComponent(q)}`);
        // Typed on since, or cleared.
        if (sought !== q) return;
        found = got.guides;
        show();
      } catch (e) {
        if (sought === q) show(e.message);
      }
    };
    input.addEventListener("input", () => {
      clearTimeout(asking);
      asking = setTimeout(seek, input.value.trim() ? 250 : 0);
    });
    show();
    if (seeking) screen.focus = input;
    seeking = false;
    win.append(
      tabBar("Help", !alone && shut),
      h(
        "div",
        { class: "help" },
        h("label", { class: "seek box" }, icon("find", 17), input),
        line,
        list,
        stuck,
      ),
    );
  }

  /** The guide in front of them: its words once they are here, and where Back goes. */
  let guide = null;
  async function read(g, back) {
    const mine = { ...g, back };
    guide = mine;
    view = "guide";
    draw();
    if (mine.body) return;
    try {
      Object.assign(mine, await call(`/guides/${encodeURIComponent(g.id)}`));
    } catch (e) {
      mine.trouble = e.message;
    }
    if (guide === mine && isOpen && view === "guide") {
      screen.read.replaceChildren(...page());
      move(screen.read, [{ opacity: 0 }, {}], 220);
    }
  }
  function page() {
    const mine = guide;
    const again = backTo(() => read(mine, mine.back));
    const title = h("h3", {}, mine.title);
    const stuck = h(
      "div",
      { class: "still-stuck" },
      "Still need help?",
      h("button", { type: "button", class: "send", onclick: () => askUs(again) }, "Ask us"),
    );
    if (mine.trouble) return [title, h("p", { role: "alert" }, mine.trouble), stuck];
    if (!mine.body) return [title, h("p", { class: "fine", role: "status" }, "Opening\u2026")];
    const words = drawn(mine.body, (id) => {
      const to = cfg.guides.find((x) => x.id === id);
      read(to || { id, title: "" }, again);
    });
    const by = mine.by || cfg.name;
    return [
      title,
      h(
        "div",
        { class: "wrote" },
        faceOf(cfg, by, 32),
        h(
          "div",
          {},
          h("span", {}, `Written by ${by}`),
          h("span", {}, `Updated ${daysAgo(mine.at)}`),
        ),
      ),
      contents(words),
      ...words,
      stuck,
    ].filter(Boolean);
  }
  /** What a longer guide holds, folded away: each heading goes to its part. */
  function contents(words) {
    const heads = words.filter((x) => x.matches?.("h4,h5"));
    if (heads.length < 3) return null;
    return h(
      "details",
      { class: "toc" },
      h("summary", {}, "Table of contents", icon("down", 16)),
      h(
        "div",
        {},
        heads.map((x) =>
          h(
            "button",
            {
              type: "button",
              class: x.matches("h5") && "in",
              onclick: () => {
                x.tabIndex = -1;
                x.focus({ preventScroll: true });
                screen.read.scrollTo({
                  top: x.offsetTop - screen.read.offsetTop - 16,
                  behavior: calm() ? "instant" : "smooth",
                });
              },
            },
            x.textContent,
          ),
        ),
      ),
    );
  }
  /** Makes the window wide, or the chat's own size again, and keeps that for the next one like it. */
  function widen(wide, as) {
    const win = root.querySelector(".win");
    const [width, height] = [win.offsetWidth, win.offsetHeight];
    keep(as);
    win.classList.toggle("wide", wide);
    resize(win, width, height);
  }
  /** Reads guides in a wide window or the chat's own. */
  function sizer() {
    const b = iconButton(
      kept.narrow ? "wider" : "narrower",
      kept.narrow ? "Make wider" : "Make narrower",
      () => {
        widen(kept.narrow, { narrow: !kept.narrow });
        const next = sizer();
        b.replaceWith(next);
        next.focus({ preventScroll: true });
      },
      "size",
    );
    return b;
  }
  function drawGuide(win) {
    const mine = guide;
    screen.read = h("div", {
      class: "read",
      tabindex: 0,
      role: "region",
      "aria-label": mine.title,
    });
    screen.read.append(...page());
    win.append(
      h(
        "div",
        { class: "bar bare" },
        iconButton("back", "Back", mine.back),
        h("div", { class: "t" }),
        sizer(),
        !alone && iconButton("x", "Close chat", shut),
      ),
      screen.read,
    );
  }

  // ---- photos

  /** A smaller copy, which also leaves out where and when it was taken. The original if that fails. */
  async function shrink(file) {
    if (file.type === "image/gif") return file;
    try {
      const pic = await createImageBitmap(file);
      const by = Math.min(1, 2000 / Math.max(pic.width, pic.height));
      const c = h("canvas", {
        width: Math.round(pic.width * by),
        height: Math.round(pic.height * by),
      });
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(pic, 0, 0, c.width, c.height);
      return (await new Promise((done) => c.toBlob(done, "image/jpeg", 0.86))) || file;
    } catch {
      return file;
    }
  }
  /** The photos added to one message: uploaded as they are picked, listed until it is sent. */
  function picker(changed, failed) {
    let picks = [];
    const list = h("div", {});
    const input = h("input", {
      type: "file",
      accept: "image/png,image/jpeg,image/webp,image/gif",
      multiple: true,
      hidden: true,
      onchange: () => {
        for (const file of [...input.files].slice(0, 4 - picks.length)) void add(file);
        input.value = "";
      },
    });
    function redraw() {
      list.replaceChildren(
        ...picks.map((p) =>
          h(
            "div",
            { class: `pend ${p.shown ? "" : "rise"}` },
            h("span", {}, p.id ? p.name : `Adding ${p.name}`),
            h(
              "button",
              {
                type: "button",
                "aria-label": `Remove ${p.name}`,
                onclick: () => {
                  picks = picks.filter((x) => x !== p);
                  redraw();
                },
              },
              "Remove",
            ),
          ),
        ),
      );
      for (const p of picks) p.shown = true;
      changed();
    }
    async function add(file) {
      const p = { name: file.name || "Photo", id: "", url: URL.createObjectURL(file) };
      picks.push(p);
      redraw();
      try {
        const raw = await shrink(file);
        p.id = (
          await call("/photos", {
            raw,
            headers: { "content-type": raw.type, "x-photo-name": encodeURIComponent(p.name) },
          })
        ).id;
      } catch (e) {
        picks = picks.filter((x) => x !== p);
        failed(e.message);
      }
      redraw();
    }
    return {
      input,
      list,
      pick: () => input.click(),
      busy: () => picks.some((p) => !p.id),
      any: () => picks.length > 0,
      take() {
        const taken = picks;
        picks = [];
        redraw();
        return taken;
      },
      ids: () => picks.map((p) => p.id),
    };
  }

  // ---- starting one

  function drawAsk(win) {
    const { title, type } = row;
    const key = `ask:${title}`;
    const { form, text, email, trouble, button, add, tools } = askForm(cfg, row);
    text.value = drafts[key] || "";
    if (email) {
      email.value = drafts.email ?? ((!asCustomer && kept.email) || "");
      email.addEventListener("input", () => {
        drafts.email = email.value;
      });
    }
    const say = (m) => {
      trouble.textContent = m;
      trouble.hidden = !m;
    };
    let sending = false;
    const pics = picker(() => {
      button.disabled = sending || pics?.busy();
    }, say);
    // One id for this message, so pressing Send again after a dropped answer sends it once.
    const mid = random();
    text.addEventListener("input", () => {
      drafts[key] = text.value;
    });
    async function submit(e) {
      e.preventDefault();
      if (sending || pics.busy()) return;
      if (!text.value.trim()) {
        say("Add your message.");
        return text.focus();
      }
      const reach = email ? email.value.trim() : "";
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reach)) {
        say("Enter a valid email address.");
        return email.focus();
      }
      sending = button.disabled = true;
      button.textContent = "Sending\u2026";
      say("");
      turn++;
      try {
        const got = await call("/conversations", {
          body: {
            id: mid,
            type,
            text: text.value,
            ...(reach && { email: reach }),
            photos: pics.ids(),
            // Without what follows the path, which can carry something private.
            page: location.origin + location.pathname,
          },
        });
        if (reach && !asCustomer) keep({ email: reach });
        delete drafts[key];
        conv = got;
        outbox = [];
        cfg.conversations.unshift({
          ...got,
          by: "",
          text: "",
          at: got.messages[0].at,
          unread: false,
        });
        view = "talk";
        if (isOpen) draw();
        poll();
      } catch (e2) {
        say(e2.message);
        sending = button.disabled = false;
        button.textContent = `Send to ${cfg.name}`;
      }
    }
    screen.focus = text;
    tools.before(pics.list, pics.input);
    add.onclick = pics.pick;
    form.onsubmit = submit;
    form.oninput = () => say("");
    win.append(bar(title, cfg.name, { from: askedFrom }), form);
  }

  // ---- one conversation

  /** What the conversation shows, oldest first: a key and what it depends on for each, so only what changed is drawn. */
  function items() {
    const out = [];
    const lines = conv.messages.map((m) => ({ ...m, kind: "say" }));
    if (STEP[conv.status] || conv.status === "declined")
      lines.push({ id: "step", kind: "step", at: conv.decided });
    for (const [i, x] of conv.closes.entries())
      lines.push({ id: `close${i}`, kind: "closed", at: x.at, quiet: x.quiet, stars: x.stars });
    // A close comes after the message or the step that made it.
    const rank = { say: 0, step: 1, closed: 2 };
    lines.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : rank[a.kind] - rank[b.kind]));
    let shutNow = false;
    for (const x of lines) {
      if (x.kind === "say" && shutNow) {
        out.push({ id: `open${x.id}`, kind: "note", text: "Conversation reopened" });
        shutNow = false;
      }
      if (x.kind === "closed") {
        shutNow = true;
        out.push({
          id: x.id,
          kind: "note",
          text: x.quiet ? "Closed because we didn't hear back from you" : "Conversation closed",
        });
        if (x.stars) {
          const [face, name] = RATINGS[x.stars - 1];
          out.push({ id: `rated${x.id}`, kind: "note", text: `You rated this ${name} ${face}` });
        }
      } else out.push(x);
    }
    if (conv.messages.length === 1 && !conv.seen && !conv.closed && conv.status === "received")
      out.push({
        id: "sent",
        kind: "note",
        text: `Sent to ${cfg.people.length ? names(cfg.people) : cfg.name}`,
      });
    const last = conv.messages.at(-1);
    if (last.mine && conv.seen >= last.at && !outbox.length) {
      const at = out.find((x) => x.id === last.id);
      at.cap = "Seen";
    }
    const all = [...out, ...outbox.map((m) => ({ ...m, kind: "say", mine: true }))];
    // What one person writes within ten minutes reads as one: close together, signed under the last.
    all.forEach((x, i) => {
      const next = all[i + 1];
      const on =
        x.kind === "say" &&
        next?.kind === "say" &&
        x.mine === next.mine &&
        x.by === next.by &&
        (next.at ? Date.parse(next.at) : Date.now()) - Date.parse(x.at || next.at) < 600_000;
      x.tail = !on;
      if (on) next.joined = true;
    });
    return all;
  }
  function drawItem(x) {
    if (x.kind === "note") return h("div", { class: "note" }, x.text);
    if (x.kind === "step") {
      const no = conv.status === "declined";
      const [n, label, line] = no ? [0, "Not for now", conv.reason] : STEP[conv.status];
      return h(
        "div",
        { class: "track" },
        h("div", {}, h("b", {}, label), h("span", {}, "Your request")),
        h("p", {}, line),
        !no &&
          h(
            "div",
            { class: "steps", "aria-hidden": "true" },
            [1, 2, 3, 4].map((i) => h("i", { class: i <= n && `on ${i === n ? "new" : ""}` })),
          ),
      );
    }
    const pics = (x.files || []).map((f) =>
      f.url.endsWith(".pdf")
        ? h(
            "a",
            { class: "say", href: f.url, target: "_blank", rel: "noopener noreferrer" },
            f.name || "Attachment",
          )
        : h(
            "a",
            { class: "shot", href: f.url, target: "_blank", rel: "noopener noreferrer" },
            h("img", { src: f.url, alt: f.name || "Photo", onload: toEnd }),
          ),
    );
    const words = x.text && h("div", { class: "say" }, linked(x.text, screen.term));
    const side = `${x.joined ? "joined" : ""} ${x.tail ? "tail" : ""}`;
    // Kept up to date by drawThread, and never read out again as it grows old.
    const when = x.at && h("time", { datetime: x.at, "aria-live": "off" }, ago(x.at));
    if (!x.mine)
      return h(
        "div",
        { class: `them ${side}` },
        pics,
        words,
        x.tail && h("div", { class: "cap" }, x.by || cfg.name, " \u00b7 ", when),
      );
    return h(
      "div",
      { class: `me ${side}` },
      pics,
      words,
      x.failed
        ? h(
            "div",
            { class: "cap", role: "alert" },
            `${x.failed} `,
            h(
              "button",
              { type: "button", onclick: () => deliver(outbox.find((m) => m.id === x.id)) },
              "Send again",
            ),
          )
        : x.sending
          ? h("div", { class: "cap" }, "Sending\u2026")
          : x.tail && h("div", { class: "cap" }, x.cap && `${x.cap} \u00b7 `, when),
    );
  }
  let follow = true;
  /** Until when the thread is still gliding to its end, and so isn't yet where it will be. */
  let gliding = 0;
  function toEnd(glide) {
    if (!follow || !screen.thread || screen.term) return;
    const smooth = glide === true && !calm();
    if (smooth) gliding = Date.now() + 500;
    screen.thread.scrollTo({
      top: screen.thread.scrollHeight,
      behavior: smooth ? "smooth" : "instant",
    });
  }
  /** The top of a conversation: whoever answered last, or everybody who may until somebody has. */
  function headed(who) {
    const named = who && who !== cfg.name;
    screen.line.textContent = [
      named && cfg.name,
      conv.closed
        ? "Closed"
        : cfg.hours
          ? `Replies ${cfg.hours}`
          : !named && cfg.people.join(" and "),
    ]
      .filter(Boolean)
      .join(" \u00b7 ");
    if (screen.who === who) return;
    screen.who = who;
    const top = screen.line.closest(".bar");
    top.querySelector("h2").textContent = who || cfg.name;
    top
      .querySelector(".faces")
      .replaceWith(who ? h("span", { class: "faces" }, faceOf(cfg, who, 32)) : faces(cfg, 32));
  }
  function drawThread(opening) {
    const { thread, list, drawn } = screen;
    if (!conv.messages) return;
    follow =
      opening ||
      Date.now() < gliding ||
      thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
    const now = items();
    const ids = new Set(now.map((x) => x.id));
    for (const [k, d] of drawn)
      if (!ids.has(k)) {
        d.node.remove();
        drawn.delete(k);
      }
    now.forEach((x, i) => {
      const has = screen.term && x.text?.toLowerCase().includes(screen.term.toLowerCase());
      const sig = JSON.stringify([
        x,
        x.kind === "step" && [conv.status, conv.reason],
        has && screen.term,
      ]);
      let d = drawn.get(x.id);
      if (d?.sig !== sig) {
        const node = drawItem(x);
        const born = d ? d.born : opening ? Number.NEGATIVE_INFINITY : performance.now();
        const age = performance.now() - born;
        // The server's copy of a message lands while it is still moving in: it carries on from there.
        if (age < 300) {
          node.classList.add("rise");
          node.style.animationDelay = `${-age}ms`;
        }
        if (d) d.node.replaceWith(node);
        if (x.kind === "step" && !opening) node.classList.add("now");
        d = { sig, node, born };
        drawn.set(x.id, d);
      }
      if (list.children[i] !== d.node) list.insertBefore(d.node, list.children[i] || null);
    });
    for (const t of list.querySelectorAll("time"))
      if (t.textContent !== ago(t.dateTime)) t.textContent = ago(t.dateTime);
    if (screen.count) count();
    screen.more.disabled = false;
    screen.typing.hidden = !conv.typing;
    const who = conv.messages.findLast((m) => m.by)?.by || "";
    const by = who || cfg.people[0] || cfg.name;
    if (screen.typist !== by)
      screen.typing.replaceChildren(
        h(
          "div",
          { class: "typing", role: "img", "aria-label": `${by} is typing` },
          h("i"),
          h("i"),
          h("i"),
        ),
      );
    screen.typist = by;
    drawRating(opening);
    headed(who);
    screen.text.placeholder = conv.closed ? "Write to reopen this" : "Write a message";
    toEnd(!opening);
  }

  /** The answers to "How did we do?", 1 to 5, drawn as the emails draw them (ANSWERS and FACES in chat.ts). */
  const RATINGS = [
    ["\u{1f620}", "Poor"],
    ["\u{1f641}", "Not great"],
    ["\u{1f610}", "Okay"],
    ["\u{1f642}", "Good"],
    ["\u{1f929}", "Great"],
  ];
  function drawRating(opening) {
    const n = conv.closes.length;
    const given = answer;
    answer = 0;
    // An answer chosen in the email is still asked for when they, or the team, have written since.
    if (given) screen.asked = n;
    const ask = screen.asked === n || (conv.closed && !outbox.length);
    const wanted = ask && n > 0 && !conv.closes[n - 1].stars ? n : 0;
    if (screen.rating === wanted) return;
    screen.rating = wanted;
    if (!wanted) return screen.rate.replaceChildren();
    let stars = 0;
    const comment = h("input", {
      type: "text",
      "aria-label": "Comment, optional",
      placeholder: "Tell us more (optional)",
      maxlength: 1000,
    });
    const trouble = h("p", { class: "err", role: "alert" });
    const button = h("button", { type: "submit" }, "Send rating");
    const form = h(
      "form",
      {
        class: "rise",
        hidden: true,
        onsubmit: async (e) => {
          e.preventDefault();
          if (button.disabled) return;
          button.disabled = true;
          const mine = ++turn;
          const of = conv.id;
          try {
            const got = await call(`/conversations/${of}/rating`, {
              body: { stars, comment: comment.value },
            });
            if (mine === turn) land(of, got);
          } catch (e2) {
            trouble.textContent = e2.message;
            button.disabled = false;
          }
        },
      },
      comment,
      trouble,
      button,
    );
    const choose = (k) => {
      stars = k;
      [...row.children].forEach((b, i) => {
        b.classList.toggle("on", i + 1 === k);
        b.setAttribute("aria-pressed", String(i + 1 === k));
      });
      form.hidden = false;
      follow = true;
      toEnd(true);
    };
    const row = h(
      "div",
      { class: "marks", role: "group", "aria-label": "Your rating" },
      RATINGS.map(([face, name], i) =>
        h(
          "button",
          { type: "button", "aria-pressed": "false", onclick: () => choose(i + 1) },
          h("i", { "aria-hidden": "true" }, face),
          name,
        ),
      ),
    );
    screen.rate.replaceChildren(
      h(
        "div",
        { class: `rate ${opening ? "" : "rise"}` },
        h("h3", {}, "How did we do?"),
        row,
        form,
      ),
    );
    if (given) choose(given);
  }

  /** A conversation as the server now has it, if it is still the one in front of them. */
  function land(of, got) {
    if (conv?.id !== of) return;
    const first = !conv.messages;
    conv = got;
    if (isOpen && view === "talk") drawThread(first);
    if (isOpen && view === "talk" && first) move(screen.list, [{ opacity: 0 }, {}], 220);
  }

  async function deliver(m) {
    if (!m || m.sending) return;
    const of = conv.id;
    m.sending = true;
    m.failed = "";
    turn++;
    drawThread();
    try {
      const got = await call(`/conversations/${of}/messages`, {
        body: { id: m.id, text: m.text, photos: m.photos },
      });
      if (conv?.id !== of) return;
      outbox = outbox.filter((x) => x !== m);
      turn++;
      land(of, got);
    } catch (e) {
      m.sending = false;
      m.failed = e.message;
      if (conv?.id === of && isOpen && view === "talk") drawThread();
    }
  }

  function drawTalk(win) {
    const of = conv.id;
    const text = h("textarea", { "aria-label": "Message", rows: 1, maxlength: 4000 });
    text.value = drafts[of] || "";
    const trouble = h("p", { class: "err", role: "alert", hidden: true });
    const say = (m) => {
      trouble.textContent = m;
      trouble.hidden = !m;
    };
    const go = iconButton("up", "Send message", null, "go");
    go.type = "submit";
    const ready = () => {
      go.disabled = pics.busy() || (!text.value.trim() && !pics.any());
    };
    const pics = picker(() => pics && ready(), say);
    const grow = () => {
      text.style.height = "38px";
      text.style.height = `${Math.min(130, text.scrollHeight)}px`;
    };
    let typed = 0;
    text.addEventListener("input", () => {
      drafts[of] = text.value;
      grow();
      ready();
      say("");
      if (text.value.trim() && conv.messages && Date.now() - typed > 3000) {
        typed = Date.now();
        call(`/conversations/${of}/typing`, { body: {} }).catch(() => {});
      }
    });
    text.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      form.requestSubmit();
    });
    const form = h(
      "form",
      {
        class: "comp",
        onsubmit: (e) => {
          e.preventDefault();
          ready();
          if (go.disabled || !conv.messages) return;
          const taken = pics.take();
          const m = {
            id: random(),
            text: text.value.trim(),
            photos: taken.map((p) => p.id),
            files: taken.map((p) => ({ url: p.url, name: p.name })),
          };
          text.value = "";
          delete drafts[of];
          grow();
          ready();
          outbox.push(m);
          screen.done?.();
          follow = true;
          void deliver(m);
          text.focus();
        },
      },
      trouble,
      h(
        "div",
        { class: "box" },
        pics.list,
        pics.input,
        text,
        h("div", { class: "line" }, iconButton("clip", "Add a photo", pics.pick), go),
      ),
    );
    ready();
    screen.focus = text;
    screen.text = text;
    screen.drawn = new Map();
    screen.list = h("div", { class: "list", role: "log", "aria-label": "Conversation" });
    screen.typing = h("div", { class: "them rise", hidden: true });
    screen.rate = h("div", {});
    screen.rating = screen.asked = 0;
    if (!conv.messages) screen.list.append(h("div", { class: "note" }, "Opening\u2026"));
    screen.thread = h("div", { class: "thread" }, screen.list, screen.typing, screen.rate);
    screen.more = more();
    screen.bar = bar(cfg.name, "", { tool: screen.more });
    win.append(screen.bar, screen.thread, form);
    headed(cfg.conversations.find((x) => x.id === of)?.by || "");
    requestAnimationFrame(grow);
  }

  /** The button for what else can be done in a conversation, and its menu. Off until its messages are here. */
  function more() {
    let menu;
    const button = iconButton("more", "More options", () => (menu ? shutMenu() : openMenu()));
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    button.disabled = !conv.messages;
    const away = (e) => {
      const path = e.composedPath();
      if (!path.includes(menu) && !path.includes(button)) shutMenu(false);
    };
    function shutMenu(focus = true) {
      document.removeEventListener("pointerdown", away, true);
      menu?.remove();
      menu = null;
      button.setAttribute("aria-expanded", "false");
      if (focus) button.focus({ preventScroll: true });
    }
    const item = (name, label, does, cls) =>
      h(
        "button",
        {
          type: "button",
          role: "menuitem",
          tabindex: -1,
          class: cls,
          onclick: () => {
            shutMenu();
            does();
          },
        },
        icon(name, 18),
        label,
      );
    function openMenu() {
      menu = h(
        "div",
        { class: "menu", role: "menu", "aria-label": "More options" },
        item(
          kept.wide ? "narrower" : "wider",
          kept.wide ? "Make window smaller" : "Expand window",
          () => widen(!kept.wide, { wide: !kept.wide }),
          "size",
        ),
        item("find", "Search conversation", hunt),
        item("save", "Download transcript", transcript),
        cfg.look.sound !== "off" &&
          item(kept.quiet ? "bell" : "quiet", kept.quiet ? "Turn on sound" : "Mute sound", () =>
            keep({ quiet: !kept.quiet }),
          ),
      );
      menu.addEventListener("keydown", (e) => {
        const all = [...menu.children].filter((x) => x.offsetParent);
        const at = all.indexOf(root.getRootNode().activeElement);
        const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
        if (to !== undefined) all.at(to % all.length).focus();
        // Tab goes on from the button, and Escape shuts the menu and not the chat.
        else if (e.key === "Tab") return shutMenu();
        else if (e.key === "Escape") shutMenu();
        else return;
        e.preventDefault();
        e.stopPropagation();
      });
      button.after(menu);
      button.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", away, true);
      move(menu, [{ opacity: 0, transform: "scale(.96)" }, {}], 140);
      [...menu.children].find((x) => x.offsetParent)?.focus({ preventScroll: true });
    }
    return button;
  }

  /** Looks through the conversation from its top bar, newest first, until they are done. */
  function hunt() {
    const { bar: top } = screen;
    const input = h("input", {
      type: "search",
      "aria-label": "Search conversation",
      placeholder: "Search conversation",
      maxlength: 100,
      autocomplete: "off",
      enterkeyhint: "search",
    });
    const older = iconButton("over", "Older result", () => step(-1));
    const newer = iconButton("down", "Newer result", () => step(1));
    const done = () => {
      follow = false;
      screen.done = null;
      screen.term = "";
      screen.count = null;
      screen.list.removeAttribute("aria-live");
      drawThread();
      looking.replaceWith(top);
      screen.more.focus({ preventScroll: true });
    };
    const looking = h(
      "div",
      { class: "bar hunt", role: "search" },
      h("label", { class: "seek box" }, icon("find", 17), input, h("span", { role: "status" })),
      older,
      newer,
      iconButton("x", "Stop searching", done),
    );
    input.oninput = () => {
      screen.term = input.value.trim();
      screen.nth = Number.POSITIVE_INFINITY;
      drawThread();
      step(0);
    };
    looking.addEventListener("keydown", (e) => {
      if (e.key === "Escape") done();
      else if (e.key === "Enter" && e.target === input && !e.isComposing) step(e.shiftKey ? 1 : -1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    screen.done = done;
    screen.count = { status: looking.querySelector("[role=status]"), older, newer };
    // Marking words draws their messages again, which is not news.
    screen.list.setAttribute("aria-live", "off");
    top.replaceWith(looking);
    count();
    input.focus({ preventScroll: true });
  }
  /** Which result they are at, of how many. */
  function count() {
    const { status, older, newer } = screen.count;
    const all = [...screen.list.querySelectorAll("mark")];
    screen.nth = Math.max(0, Math.min(screen.nth ?? 0, all.length - 1));
    all.forEach((x, i) => {
      x.classList.toggle("at", i === screen.nth);
    });
    const said = !screen.term
      ? ""
      : all.length
        ? `${screen.nth + 1} of ${all.length}`
        : "No results";
    if (status.textContent !== said) status.textContent = said;
    older.disabled = newer.disabled = all.length < 2;
    return all;
  }
  /** To the next result, round from the last to the first. */
  function step(by) {
    const total = count().length;
    if (!total) return;
    screen.nth = (screen.nth + by + total) % total;
    const { thread } = screen;
    const at = count()[screen.nth].getBoundingClientRect().top - thread.getBoundingClientRect().top;
    thread.scrollTo({
      top: thread.scrollTop + at - thread.clientHeight / 2,
      behavior: calm() ? "instant" : "smooth",
    });
  }

  /** The conversation as a text file. Made here, from what is already on the screen. */
  function transcript() {
    const when = (at) =>
      new Date(at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    const said = items()
      .filter((x) => x.at && !x.sending && !x.failed)
      .map((x) => {
        if (x.kind === "step") return [when(x.at), ...stepped({ ...conv, step: conv.status })];
        return [
          `${x.mine ? "You" : x.by || cfg.name}, ${when(x.at)}`,
          x.text,
          ...(x.files || []).map((f) => `${f.url.endsWith(".pdf") ? "File" : "Photo"}: ${f.url}`),
        ];
      });
    const text = [[`Conversation with ${cfg.name}`, `Saved ${when(Date.now())}`], ...said]
      .map((lines) => lines.filter(Boolean).join("\n"))
      .join("\n\n");
    const url = URL.createObjectURL(new Blob([`${text}\n`], { type: "text/plain;charset=utf-8" }));
    const name = cfg.name.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    h("a", { href: url, download: `Chat with ${name}.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // ---- a reply they may not see: the sound, and the tab's title

  const hidden = () => document.visibilityState === "hidden";
  /** When this page was last moved over, typed in or come back to. */
  let used = Date.now();
  /** Somebody is looking: a page left open on a screen, or beside the window they are working in, is not that. */
  const here = () => !hidden() && document.hasFocus() && Date.now() - used < 60_000;
  let speaker;
  let tune;
  /** A browser plays nothing until the page has been clicked or typed in. Only for somebody with a reply to wait for. */
  function allowSound() {
    if (speaker || !cfg?.conversations.length || cfg.look.sound === "off") return;
    try {
      speaker = new AudioContext();
      speaker.resume().then(() => speaker.suspend());
    } catch {}
  }
  for (const on of ["click", "keydown"])
    document.addEventListener(on, allowSound, { capture: true, passive: true });
  async function ring() {
    if (!speaker || kept.quiet || cfg.look.sound === "off") return;
    try {
      tune ||= fetch(`${ORIGIN}/sounds/news.mp3`, { referrerPolicy: "no-referrer" })
        .then((r) => r.arrayBuffer())
        .then((b) => speaker.decodeAudioData(b));
      const buffer = await tune;
      await speaker.resume();
      const source = speaker.createBufferSource();
      source.buffer = buffer;
      source.connect(speaker.destination);
      source.onended = () => speaker.suspend();
      source.start();
    } catch {
      tune = null;
    }
  }
  /** The page's own title, while ours is over it. */
  let titled = "";
  const flag = () => `New reply from ${cfg.name}`;
  function untitle() {
    // Left alone when the page has changed it since.
    if (titled && document.title === flag()) document.title = titled;
    titled = "";
  }
  /** The newest thing from the team any tab of this website has told them of. */
  const TOLD = `${KEY}:told`;
  let told = "";
  /** Something from the team, sent `at`. `seen` when it is in front of them or was here before the page was. */
  function hear(at, seen) {
    try {
      told = [told, localStorage.getItem(TOLD) || ""].sort()[1];
    } catch {}
    if (!at || at <= told) return;
    told = at;
    try {
      localStorage.setItem(TOLD, at);
    } catch {}
    if (seen) return;
    void ring();
    if (!hidden() || titled) return;
    titled = document.title || " ";
    document.title = flag();
  }
  const latest = (all) => all.reduce((a, b) => (a > b ? a : b), "");
  const fromTeam = (c) =>
    latest([
      ...c.messages.filter((m) => !m.mine).map((m) => m.at),
      STEP[c.status] || c.status === "declined" ? c.decided : "",
    ]);

  // ---- keeping up with the team

  // shortcut: asks every few seconds while somebody is looking; a socket when that costs too much.
  /** In another tab, only somebody who may still get an answer is kept up to date, and for two hours. */
  const following = () =>
    cfg.conversations.some((x) => !x.closed) && Date.now() - active < 2 * 3600_000;
  function wait() {
    if (hidden()) return following() ? 30_000 : 0;
    const idle = Date.now() - active > 5 * 60_000;
    if (isOpen && view === "talk") return idle ? 15_000 : 3_000;
    if (cfg.conversations.length) return idle ? 60_000 : isOpen ? 8_000 : 20_000;
    return 0;
  }
  async function poll() {
    clearTimeout(timer);
    const asked = turn;
    if (!hidden() || following()) {
      try {
        if (isOpen && view === "talk") {
          const of = conv.id;
          // Not read unless they are here, so it is still emailed if they never come back.
          const away = !here();
          const got = await call(`/conversations/${of}${away ? "" : "?reading=1"}`);
          if (asked === turn && isOpen && view === "talk" && conv?.id === of) {
            if (!conv.messages) screen.list.replaceChildren();
            const first = !conv.messages;
            land(of, got);
            hear(fromTeam(got), first || !away);
            const row = cfg.conversations.find((x) => x.id === of);
            if (row && !away) row.unread = false;
          }
        } else if (cfg.conversations.length || auth()) {
          const got = await call("");
          const same =
            JSON.stringify(got.conversations) === JSON.stringify(cfg.conversations) &&
            (!isOpen || times === ages(got));
          if (asked === turn) {
            cfg = got;
            hear(latest(unread().map((x) => x.at)));
            const news = () => {
              if (!isOpen || view === "home" || view === "messages") return draw(false);
              // Help is left as it is, with what they typed: only the count on Messages changes.
              if (!screen.tabs) return;
              const on = [...screen.tabs.children].indexOf(root.getRootNode().activeElement);
              const next = drawTabs(cfg, view, go);
              screen.tabs.replaceWith(next);
              screen.tabs = next;
              next.children[on]?.focus({ preventScroll: true });
            };
            // A redraw would cut a window that is still moving short.
            if (!same) setTimeout(news, Math.max(0, settled - Date.now()));
            const t = root.querySelector(".peek time");
            if (t) t.textContent = ago(t.dateTime);
          }
        }
      } catch (e) {
        if (e.status === 404 && isOpen && view === "talk" && !conv?.messages)
          screen.list.replaceChildren(h("div", { class: "note" }, e.message));
      }
    }
    clearTimeout(timer);
    const ms = wait();
    if (ms) timer = setTimeout(poll, ms);
  }

  /**
   * Whether this page is where a visit to the website began: not a link within it, a reload or Back.
   * Read off the page itself, so nothing is kept in the browser and nobody is recognised.
   */
  function arrived() {
    // A page that changes its address without loading may run this script again: still one visit.
    if (alone || window.WebsiteChatVisit) return false;
    window.WebsiteChatVisit = true;
    const how = performance.getEntriesByType?.("navigation")[0]?.type;
    if (how && how !== "navigate") return false;
    try {
      return new URL(document.referrer).host !== location.host;
    } catch {
      return true;
    }
  }
  async function begin() {
    try {
      cfg = await call(arrived() ? "?visit=1" : "");
    } catch (e) {
      running.tag = "";
      if (alone) document.querySelector("p").textContent = `${e.message} Then reload this page.`;
      return console.warn(`Website chat: ${e.message}`);
    }
    if (signed && !cfg.customer) {
      console.warn("Website chat: data-customer wasn't accepted. Check its secret, sub and exp.");
      asCustomer = false;
      cfg = await call("").catch(() => cfg);
    }
    const host = h("div", {});
    document.body.append(host);
    running.host = host;
    if (alone) document.querySelector("p").remove();
    root = stage(host, alone ? "dock page" : "dock");
    paint(root, cfg);
    hear(latest(unread().map((x) => x.at)), true);
    night.addEventListener("change", () => paint(root, cfg));
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen && !alone) shut();
      // The page's own keyboard shortcuts must not hear what is typed here.
      e.stopPropagation();
    });
    for (const on of ["pointerdown", "input"])
      root.addEventListener(on, () => {
        active = Date.now();
      });
    document.addEventListener("visibilitychange", () => {
      if (!hidden()) untitle();
      poll();
    });
    // Back at a conversation that was left open: what arrived meanwhile is read now.
    for (const on of ["focus", "pointermove", "pointerdown", "keydown", "wheel"])
      window.addEventListener(
        on,
        () => {
          const was = on !== "focus" && here();
          used = Date.now();
          if (!was && here() && isOpen && view === "talk") poll();
        },
        { capture: true, passive: true },
      );
    // A phone's keyboard covers the page without resizing it, and an iPhone also slides the page up
    // to show the field, so the chat takes the part that can be seen: its height, and how far down it
    // starts. Left alone while somebody has pinched the page bigger.
    const fit = (e) => {
      const { height, offsetTop, scale } = window.visualViewport;
      if (scale > 1.01) return;
      root.style.setProperty("--tall", `${height}px`);
      root.style.setProperty("--over", `${offsetTop}px`);
      if (e.type !== "resize") return;
      toEnd();
      const field = root.getRootNode().activeElement;
      if (field?.matches("input,textarea")) field.scrollIntoView({ block: "nearest" });
    };
    for (const on of ["resize", "scroll"]) window.visualViewport?.addEventListener(on, fit);
    if (link) return arrive();
    isOpen = alone;
    draw(false);
    if (waiting) window.WebsiteChat.open(waiting);
    const ms = wait();
    if (ms) timer = setTimeout(poll, ms);
  }
  async function arrive() {
    isOpen = true;
    try {
      const got = await call("/open", { body: { code: link } });
      cfg = await call("").catch(() => cfg);
      openConversation(got.id);
    } catch (e) {
      answer = 0;
      notice = e.message;
      draw();
      poll();
    }
  }
  if (document.body) begin();
  else document.addEventListener("DOMContentLoaded", begin);
})();
