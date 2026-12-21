import { writeFileSync } from "node:fs";

const P = {
  rn: { name: "Rodrigo N", ini: "RN", c: "#EA580C" },
  ni: { name: "Nico", ini: "NI", c: "#2563EB" },
  af: { name: "Afnizar", ini: "AF", c: "#7C3AED" },
  ai: { name: "Claude", sub: ", for Afnizar", agent: true },
};

const svg = (d, extra = "") =>
  `<svg class="i" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" ${extra}>${d}</svg>`;
const I = {
  comment: svg(`<path d="M3.5 2.75h9a1.25 1.25 0 0 1 1.25 1.25v6a1.25 1.25 0 0 1-1.25 1.25H8.25L5 13.25v-2H3.5A1.25 1.25 0 0 1 2.25 10V4A1.25 1.25 0 0 1 3.5 2.75z"/><path d="M8 5.25v3.5M6.25 7h3.5"/>`),
  list: svg(`<path d="M2.75 4.25h10.5M2.75 8h10.5M2.75 11.75h6.5"/>`),
  check: svg(`<circle cx="8" cy="8" r="5.75"/><path d="M5.75 8.1l1.55 1.55 2.95-3.15"/>`),
  more: svg(`<circle cx="3.75" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="12.25" cy="8" r="1" fill="currentColor" stroke="none"/>`),
  x: svg(`<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>`),
  smile: svg(`<path d="M13.7 7.25A5.75 5.75 0 1 1 8.75 2.3"/><path d="M5.9 9.6c.5.65 1.25 1.05 2.1 1.05s1.6-.4 2.1-1.05"/><path d="M6 6.6v.05M9.9 6.6v.05"/><path d="M12.25 1.5v4M10.25 3.5h4"/>`),
  pencil: svg(`<path d="M10.25 2.75l3 3-7.5 7.5h-3v-3z"/><path d="M8.75 4.25l3 3"/>`),
  trash: svg(`<path d="M2.75 4.5h10.5M6.25 4.5v-1.5h3.5v1.5M4 4.5l.55 8.1a1 1 0 0 0 1 .9h4.9a1 1 0 0 0 1-.9L12 4.5"/>`),
  up: svg(`<path d="M8 12.75v-9.5M4.25 7L8 3.25 11.75 7"/>`),
  search: svg(`<circle cx="7.25" cy="7.25" r="4.5"/><path d="M10.5 10.5l3 3"/>`),
  chev: svg(`<path d="M6.5 4.5L10 8l-3.5 3.5"/>`),
  clock: svg(`<circle cx="8" cy="8" r="5.75"/><path d="M8 5v3l2 1.25"/>`),
  phone: svg(`<rect x="4.75" y="2" width="6.5" height="12" rx="1.5"/><path d="M7.25 11.75h1.5"/>`),
  tablet: svg(`<rect x="3" y="2" width="10" height="12" rx="1.5"/><path d="M7.25 11.75h1.5"/>`),
  desktop: svg(`<rect x="2" y="3" width="12" height="8" rx="1.25"/><path d="M6 13.5h4M8 11v2.5"/>`),
  bubble: svg(`<path d="M3.5 2.75h9a1.25 1.25 0 0 1 1.25 1.25v6a1.25 1.25 0 0 1-1.25 1.25H8.25L5 13.25v-2H3.5A1.25 1.25 0 0 1 2.25 10V4A1.25 1.25 0 0 1 3.5 2.75z"/>`),
  mark: svg(`<path d="M8 2.5a5.5 5.5 0 1 1 0 11H3.5a1 1 0 0 1-1-1V8A5.5 5.5 0 0 1 8 2.5z" fill="currentColor" stroke="none"/>`),
};
const spark = `<svg class="spark" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.75C8.45 5.6 10.4 7.55 14.25 8 10.4 8.45 8.45 10.4 8 14.25 7.55 10.4 5.6 8.45 1.75 8 5.6 7.55 7.55 5.6 8 1.75z" fill="currentColor"/></svg>`;
const cursor = `<svg class="cursor" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M4 2.5l11.5 7.2-5.1.9-2.6 4.9z" fill="#111" stroke="#fff" stroke-width="1.25" stroke-linejoin="round"/></svg>`;

const av = (p, cls = "") =>
  p.agent
    ? `<span class="av av-agent ${cls}">${spark}</span>`
    : `<span class="av ${cls}" style="--pc:${p.c}">${p.ini}</span>`;
const kbd = (...k) => k.map((x) => `<kbd>${x}</kbd>`).join("");
const who = (p) =>
  p.agent ? `<span class="who"><span class="nm">${p.name}</span><span class="nm-sub">${p.sub}</span></span>` : `<span class="nm">${p.name}</span>`;

const pin = (p, cls = "", style = "") =>
  p.agent
    ? `<span class="pin pin-agent w ${cls}" style="${style}"><span class="pin-in">${spark}</span></span>`
    : `<span class="pin w ${cls}" style="--pc:${p.c};${style}"><span class="pin-in">${p.ini}</span></span>`;

/* ---------- toolbar ---------- */
const toolbar = ({ on = false, hoverList = false, style = "", tip = false } = {}) => `
<div class="tb w ${on ? "tb-on" : ""}" style="${style}">
  <span class="tb-mark">${I.mark}</span>
  <span class="tb-btn ${on ? "on" : ""}">${I.comment}<span class="lbl">Comment</span>${kbd("C")}</span>
  <span class="tb-btn has-tip ${hoverList ? "is-hover" : ""}">${I.list}<span class="lbl">Comments</span><span class="cnt">6</span>${
    tip ? `<span class="tip tip-up">Open comments ${kbd("⇧", "C")}</span>` : ""
  }</span>
  ${on ? `<span class="tb-sep"></span><span class="tb-hint">Click anything to comment ${kbd("Esc")}</span>` : ""}
</div>`;

/* ---------- faux prototype page ---------- */
const cards = [
  ["Seed tray set", "Twelve cells with a clear lid.", "$18"],
  ["Garden kit", "Everything to start a balcony bed.", "$42"],
  ["Herb starter", "Basil, mint and parsley seeds.", "$24"],
  ["Watering can", "A one litre can with a long spout.", "$29"],
];
const page = (slots = {}) => `
<div class="pg">
  <div class="pg-nav"><span class="pg-logo"></span><b>Sprout &amp; Co</b><span class="pg-links"><span>Shop</span><span>Guides</span><span>About</span></span><span class="pg-cart">Cart 0</span></div>
  <div class="pg-hero"><h1 class="pg-h1">Grow something this spring${slots.h1 || ""}</h1><p class="pg-sub">Seeds, soil and tools for small spaces. Free delivery over $40.</p></div>
  <div class="pg-grid">
    ${cards
      .map(
        ([t, d, pr], i) => `<div class="pg-card ${i === 1 ? "tight" : ""}">
      <div class="pg-img">${(slots.img || [])[i] || ""}</div>
      <div class="pg-body"><h3 class="pg-h3 ${slots.pick === i ? "picked" : ""}">${t}${(slots.h3 || [])[i] || ""}</h3><p class="pg-p">${d}</p><div class="pg-row"><span class="pg-price">${pr}${(slots.price || [])[i] || ""}</span><span class="pg-add">Add to cart</span></div></div>
    </div>`
      )
      .join("")}
  </div>
  ${slots.over || ""}
</div>`;

const pickLabel = `<span class="pick-label w"><span class="tag">h3</span>Garden kit</span>`;

/* ---------- frame 1: toolbar + picker ---------- */
const f1 = () =>
  page({
    pick: 1,
    h3: [, pickLabel + `<span class="cursor-wrap">${cursor}</span>`],
    over: toolbar({ on: true, style: "left:50%;bottom:24px;translate:-50% 0" }),
  });
const f1strip = () => `
<div class="strip">
  <div class="strip-cell"><span class="strip-cap">At rest</span><div class="strip-stage">${toolbar({ style: "position:relative" })}</div></div>
  <div class="strip-cell"><span class="strip-cap">Hover, with tooltip</span><div class="strip-stage">${toolbar({ hoverList: true, tip: true, style: "position:relative" })}</div></div>
  <div class="strip-cell"><span class="strip-cap">Comment mode on</span><div class="strip-stage">${toolbar({ on: true, style: "position:relative" })}</div></div>
</div>`;

/* ---------- frame 2: pins ---------- */
const peek = `
<div class="card peek w" style="left:34px;top:-30px">
  <div class="peek-top">${av(P.rn, "av-sm")}<span class="nm">Rodrigo N</span><span class="tm">2h ago</span></div>
  <p class="peek-text">This card feels tighter than the others. Is the padding smaller here?</p>
  <div class="peek-foot"><span>3 replies</span></div>
</div>`;
const f2 = () =>
  page({
    h1: pin(P.af, "", "left:-6px;top:4px;--i:0"),
    img: [pin(P.ni, "pin-many", "left:60px;top:70px;--i:1", "2"), pin(P.ai, "", "left:180px;top:120px;--i:2"), pin(P.ni, "pin-done", "left:120px;top:60px;--i:3"), ""],
    h3: [, `<span class="pin-anchor" style="left:-4px;top:2px">${pin(P.rn, "is-hover", "--i:4")}${peek}</span>`],
    price: [, , , pin(P.ni, "", "left:-4px;top:0;--i:5")],
    over: toolbar({ style: "left:50%;bottom:24px;translate:-50% 0" }),
  }).replace(
    /<span class="pin w pin-many"([^>]*)><span class="pin-in">NI<\/span><\/span>/,
    `<span class="pin w pin-many"$1><span class="pin-in">2</span></span>`
  );

/* ---------- frame 3: composer ---------- */
const composer = `
<div class="card composer w" style="left:100%;top:-6px;margin-left:16px">
  <div class="cp-name">
    <label class="cp-label">Your name</label>
    <div class="in">Afnizar</div>
    <p class="cp-help">Shown with your comments. We only ask once.</p>
  </div>
  <div class="cp-body"><div class="cp-text is-focus">Should this say “Garden starter kit”? “Garden kit” sounds like tools only.<span class="caret"></span></div></div>
  <div class="cp-foot"><span class="cp-hint">${kbd("⌘", "↵")} to post</span><span class="btn btn-ghost">Cancel</span><span class="btn btn-primary">Post</span></div>
</div>`;
const f3 = () =>
  page({
    pick: 1,
    h3: [, pickLabel + composer],
    over: toolbar({ on: true, style: "left:50%;bottom:24px;translate:-50% 0" }),
  });

/* ---------- frame 4: thread ---------- */
const chip = (e, n, mine = false, hover = false) =>
  `<span class="chip ${mine ? "mine" : ""} ${hover ? "is-hover" : ""}"><span class="em">${e}</span><span class="n">${n}</span></span>`;
const emojiRow = `<div class="emoji-row w">${["👍", "❤️", "😂", "🎉", "👀", "✅", "🤔", "🔥"]
  .map((e, i) => `<span class="eb ${i === 2 ? "is-hover" : ""}">${e}</span>`)
  .join("")}</div>`;
const comment = (p, time, text, { rx = "", own = false, hover = false, after = "" } = {}) => `
<div class="cm ${own ? "own" : ""} ${hover ? "is-hover" : ""}">
  ${av(p)}
  <div class="cm-main">
    <div class="cm-meta">${who(p)}<span class="tm">${time}</span></div>
    <p class="cm-text">${text}</p>
    ${rx}
    ${after}
  </div>
  ${
    own
      ? `<div class="cm-tools"><span class="ib ib-sm">${I.smile}</span><span class="ib ib-sm is-hover">${I.pencil}</span><span class="ib ib-sm">${I.trash}</span></div>`
      : ""
  }
</div>`;
const thread = (style) => `
<div class="card thread w" style="${style}">
  <div class="th-head">
    <div class="th-title"><span class="tag">h3</span><span class="th-name">Garden kit</span></div>
    <div class="th-actions">
      <span class="ib has-tip is-hover">${I.check}<span class="tip tip-down">Resolve ${kbd("R")}</span></span>
      <span class="ib">${I.more}</span>
      <span class="ib">${I.x}</span>
    </div>
  </div>
  <div class="th-body">
    ${comment(P.rn, "2h ago", "This card feels tighter than the others. Is the padding smaller here?", {
      rx: `<div class="rx">${chip("👍", 2, true)}${chip("👀", 1)}<span class="rx-add">${I.smile}</span></div>`,
    })}
    ${comment(P.af, "1h ago", "Yes, it’s 12 here and 16 on the other three. I’ll match it.", { own: true, hover: true })}
    ${comment(P.rn, "48m ago", `Thanks. While you’re in there, the heading notes are in <a href="#">docs.example.com/garden-copy</a>`, {
      rx: `<div class="rx"><span class="rx-add on">${I.smile}</span></div>`,
      after: emojiRow,
    })}
    ${comment(P.ai, "12m ago", "I compared the four cards. The other three use 16 px inside padding and this one uses 12 px, so it looks cramped next to them. 16 px keeps the grid even.")}
  </div>
  <div class="th-hist">${I.clock}<span>History</span><span class="t3">3 updates</span>${I.chev}</div>
  <div class="th-reply">
    <div class="rp-box is-focus">
      <div class="rp-text">Updated to 16. Looking at the heading next.<span class="caret"></span></div>
      <div class="rp-row"><span class="rp-hint">${kbd("⌘", "↵")} to send</span><span class="send">${I.up}</span></div>
    </div>
  </div>
</div>`;
const f4 = () =>
  page({
    h3: [, pin(P.rn, "is-active", "left:-4px;top:2px")],
    img: [pin(P.ni, "pin-many", "left:60px;top:70px"), "", "", ""],
    over: thread("left:602px;top:40px") + toolbar({ style: "left:50%;bottom:24px;translate:-50% 0" }),
  }).replace(
    /<span class="pin w pin-many"([^>]*)><span class="pin-in">NI<\/span><\/span>/,
    `<span class="pin w pin-many"$1><span class="pin-in">2</span></span>`
  );

/* ---------- frame 5: list ---------- */
const row = (p, time, quote, n, size, { unread = false, hover = false, active = false, path = "" } = {}) => `
<div class="row ${hover ? "is-hover" : ""} ${active ? "active" : ""}">
  ${av(p)}
  <div class="row-main">
    <div class="row-top">${who(p)}<span class="tm">${time}</span></div>
    <div class="row-quote">${path ? `<span class="row-path">${path}</span>` : ""}<span class="q">${quote}</span></div>
    <div class="row-meta"><span class="rm">${I.bubble}${n}</span><span class="rm">${I[size]}${size[0].toUpperCase() + size.slice(1)}</span></div>
  </div>
  ${unread ? `<span class="dot" aria-label="Unread"></span>` : ""}
</div>`;
const list = (style) => `
<div class="card list w" style="${style}">
  <div class="ls-head"><span class="ls-title">Comments</span><span class="ib">${I.x}</span></div>
  <div class="ls-tools">
    <div class="in in-search">${I.search}<span class="ph">Search comments</span>${kbd("/")}</div>
    <div class="ls-ctrl">
      <div class="seg"><span class="seg-i on">Open <span class="n">6</span></span><span class="seg-i">Resolved <span class="n">3</span></span></div>
      <label class="sw-row"><span>Only mine</span><span class="sw"></span></label>
    </div>
  </div>
  <div class="ls-scroll">
    ${row(P.rn, "2h ago", "Garden kit", 4, "desktop", { unread: true, active: true })}
    ${row(P.af, "1h ago", "Grow something this spring", 1, "phone")}
    <div class="grp">Not on screen</div>
    ${row(P.ni, "3h ago", "Free delivery over $40, ends Sunday", 2, "tablet", { hover: true })}
    ${row(P.ai, "20m ago", "Watering can", 1, "desktop")}
    <div class="grp">Other pages</div>
    ${row(P.ni, "Yesterday", "Pay now", 3, "phone", { path: "/checkout" })}
    ${row(P.rn, "2d ago", "Our story starts on a small balcony in Lisbon", 1, "desktop", { path: "/about" })}
  </div>
</div>`;
const f5 = () =>
  page({
    h1: pin(P.af, "", "left:-6px;top:4px"),
    h3: [, pin(P.rn, "is-active", "left:-4px;top:2px")],
    img: [pin(P.ni, "pin-many", "left:60px;top:70px"), "", pin(P.ni, "pin-done", "left:120px;top:60px"), ""],
    over: list("right:16px;top:16px") + toolbar({ style: "left:50%;bottom:24px;translate:-50% 0" }),
  }).replace(
    /<span class="pin w pin-many"([^>]*)><span class="pin-in">NI<\/span><\/span>/,
    `<span class="pin w pin-many"$1><span class="pin-in">2</span></span>`
  );

/* ---------- frame 6: specimen ---------- */
const states = ["", "is-hover", "is-focus", "is-disabled"];
const ctrlRow = (name, fn) =>
  `<div class="sp-ctrl"><span class="sp-k">${name}</span>${states.map((s) => `<div class="sp-cell">${fn(s)}</div>`).join("")}</div>`;
const specimen = () => `
<div class="spec w">
  <div class="sp-col">
    <div class="sp-h">Type</div>
    <div class="sp-type"><span class="ty ty-14">Garden kit</span><span class="sp-m">14 px, 500, title</span></div>
    <div class="sp-type"><span class="ty ty-13m">Rodrigo N</span><span class="sp-m">13 px, 500, names and buttons</span></div>
    <div class="sp-type"><span class="ty ty-13">Is the padding smaller here?</span><span class="sp-m">13 px, 400, comment text</span></div>
    <div class="sp-type"><span class="ty ty-12">2h ago, 3 replies</span><span class="sp-m">12 px, 400, meta</span></div>
    <div class="sp-type"><span class="ty ty-11">h3, Esc</span><span class="sp-m">11 px, 500, tags and keys</span></div>
    <div class="sp-h">Neutrals</div>
    <div class="sp-sw">${["s-1", "s-2", "s-hover", "line", "line-2", "t-4", "t-3", "t-2", "t-1"]
      .map((t) => `<span class="sw-c"><span class="sw-b" style="background:var(--${t})"></span><span class="sp-m">${t}</span></span>`)
      .join("")}</div>
    <div class="sp-h">People</div>
    <div class="sp-sw">${["#2563EB", "#7C3AED", "#DB2777", "#DC2626", "#EA580C", "#B45309", "#0369A1", "#4F46E5"]
      .map((c, i) => `<span class="sw-c">${pin({ ini: ["RN", "NI", "AF", "JM", "SK", "LT", "OP", "DV"][i], c }, "pin-static")}</span>`)
      .join("")}<span class="sw-c">${pin(P.ai, "pin-static")}</span></div>
    <div class="sp-h">Radii and depth</div>
    <div class="sp-rad">
      <span class="rd" style="border-radius:var(--r-sm)"></span><span class="sp-m">sm</span>
      <span class="rd" style="border-radius:var(--r-ctrl)"></span><span class="sp-m">control</span>
      <span class="rd" style="border-radius:var(--r-card)"></span><span class="sp-m">card</span>
    </div>
    <div class="sp-rad">
      <span class="sh" style="box-shadow:var(--sh-1)"></span><span class="sp-m">1, rows</span>
      <span class="sh" style="box-shadow:var(--sh-2)"></span><span class="sp-m">2, popovers</span>
      <span class="sh" style="box-shadow:var(--sh-3)"></span><span class="sp-m">3, cards</span>
    </div>
  </div>
  <div class="sp-col sp-ctrls">
    <div class="sp-ctrl sp-headrow"><span class="sp-k"></span><span class="sp-m">Rest</span><span class="sp-m">Hover</span><span class="sp-m">Focus</span><span class="sp-m">Disabled</span></div>
    ${ctrlRow("Primary", (s) => `<span class="btn btn-primary ${s}">Post</span>`)}
    ${ctrlRow("Secondary", (s) => `<span class="btn btn-ghost ${s}">Cancel</span>`)}
    ${ctrlRow("Icon button", (s) => `<span class="ib ${s}">${I.check}</span>`)}
    ${ctrlRow("Input", (s) => `<div class="in ${s}" style="width:120px">${s === "is-disabled" ? '<span class="ph">Your name</span>' : "Afnizar"}</div>`)}
    ${ctrlRow("Switch", (s) => `<span class="sw ${s} ${s === "is-hover" ? "" : "on"}"></span>`)}
    ${ctrlRow("Segmented", (s) => `<div class="seg ${s}"><span class="seg-i on">Open</span><span class="seg-i">Resolved</span></div>`)}
    ${ctrlRow("Reaction", (s) => `<span class="chip ${s} ${s === "is-focus" ? "mine" : ""}"><span class="em">👍</span><span class="n">2</span></span>`)}
    ${ctrlRow("Send", (s) => `<span class="send ${s}">${I.up}</span>`)}
    <div class="sp-ctrl"><span class="sp-k">Tooltip, key</span>
      <div class="sp-cell sp-wide"><span class="tip tip-static">Resolve ${kbd("R")}</span><span class="tip tip-static">Open comments ${kbd("⇧", "C")}</span>${kbd("C")}${kbd("⌘", "↵")}${kbd("Esc")}</div>
    </div>
  </div>
</div>`;

/* ---------- assembly ---------- */
const FR = [
  ["Toolbar and picker", f1, 600, f1strip],
  ["Pins on the page", f2, 600],
  ["Composer, first comment", f3, 720],
  ["Thread", f4, 760],
  ["Comments list", f5, 700],
  ["Specimen", specimen, null],
];
const DIRS = [
  {
    id: "a",
    title: "A. Vercel-style",
    bullets: [
      "A near-black capsule toolbar with icon-only buttons that looks the same on any page.",
      "Crisp white or black cards held together by 1 px hairlines, small radii and almost no shadow.",
      "High contrast type, a full-width reply bar and grey footers like Vercel’s dialogs.",
    ],
  },
  {
    id: "b",
    title: "B. Linear-style",
    bullets: [
      "A soft light toolbar with words and key hints, sitting on the page like a popover.",
      "Grey-on-grey surfaces with layered, quiet shadows and slightly larger corners.",
      "Tinted avatars, controls that only show their background on hover, a boxed reply field with a round send button.",
    ],
  },
  {
    id: "c",
    title: "C. Recommended mix",
    bullets: [
      "Anything on the prototype page is Vercel: the dark capsule toolbar, the picker label and solid colour pins.",
      "Anything you read or type is Linear: soft cards, medium weights, hover-only chrome, the boxed reply with a round send.",
      "One token set ties them: the toolbar’s dark surface is the dark card surface, and pins reuse the card avatars.",
    ],
  },
];

const frames = (d) =>
  FR.map(([t, fn, h, extra], i) =>
    ["light", "dark"]
      .map(
        (th) => `
  <figure class="fig th-${th}" id="${d.id}-${th}-${i + 1}">
    <figcaption><span>${i + 1}. ${t}</span><span class="cap-th">${th === "light" ? "Light" : "Dark"}</span></figcaption>
    <div class="scroller"><div class="frame dir-${d.id} ${th}" ${h ? `style="height:${h}px"` : ""}>${fn()}</div>${
          extra ? `<div class="frame dir-${d.id} ${th} frame-strip">${extra()}</div>` : ""
        }</div>
  </figure>`
      )
      .join("")
  ).join("");

const css = String.raw`
:root{--sys:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Inter,Roboto,sans-serif;color-scheme:light}
*{box-sizing:border-box}
html,body{margin:0}
body{font-family:var(--sys);background:#f4f4f4;color:#161616;-webkit-font-smoothing:antialiased;font-size:14px;line-height:20px}
body[data-theme="dark"]{background:#0b0b0b;color:#ececec}
.doc{max-width:1264px;margin:0 auto;padding:48px 32px 96px}
.doc-head{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;flex-wrap:wrap;margin-bottom:48px}
.doc-head h1{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-0.4px;margin:0}
.doc-head p{margin:4px 0 0;color:#6b6b6b;font-size:14px}
body[data-theme="dark"] .doc-head p,body[data-theme="dark"] .sec-head ul{color:#8e8e8e}
.switches{display:none;gap:8px}
.js .switches{display:flex}
.dsw{display:flex;padding:2px;border-radius:8px;background:rgba(0,0,0,.06)}
body[data-theme="dark"] .dsw{background:rgba(255,255,255,.08)}
.dsw button{all:unset;cursor:pointer;font-size:13px;font-weight:500;height:28px;padding:0 10px;border-radius:6px;color:inherit;opacity:.6;display:flex;align-items:center}
.dsw button[aria-pressed="true"]{background:#fff;opacity:1;box-shadow:0 1px 2px rgba(0,0,0,.1)}
body[data-theme="dark"] .dsw button[aria-pressed="true"]{background:#2a2a2a}
.dsw button:focus-visible{outline:2px solid currentColor;outline-offset:1px}
.sec{margin-bottom:80px}
.sec-head{margin-bottom:24px}
.sec-head h2{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-0.3px;margin:0 0 8px}
.sec-head ul{margin:0;padding-left:18px;color:#5c5c5c;max-width:760px}
.fig{margin:0 0 40px}
figcaption{display:flex;gap:8px;font-size:13px;font-weight:500;margin-bottom:10px}
.cap-th{color:#8a8a8a;font-weight:400}
.scroller{overflow-x:auto;border-radius:12px;box-shadow:0 0 0 1px rgba(0,0,0,.08)}
body[data-theme="dark"] .scroller{box-shadow:0 0 0 1px rgba(255,255,255,.1)}
body[data-dir="a"] .sec:not(#sec-a),body[data-dir="b"] .sec:not(#sec-b),body[data-dir="c"] .sec:not(#sec-c){display:none}
body[data-theme="light"] .th-dark,body[data-theme="dark"] .th-light{display:none}

/* ===== frame + prototype page ===== */
.frame{position:relative;width:1200px;overflow:hidden;font-family:var(--sys);
  --pg-bg:#f7f7f5;--pg-card:#fff;--pg-line:#e8e7e3;--pg-t1:#1e1e1c;--pg-t2:#787770;--pg-img:#eeede9;--pg-img2:#e4e3de}
.frame.dark{--pg-bg:#121211;--pg-card:#1b1b1a;--pg-line:#2a2a28;--pg-t1:#edece7;--pg-t2:#8d8c85;--pg-img:#232321;--pg-img2:#2b2b29}
.pg{position:absolute;inset:0;background:var(--pg-bg);color:var(--pg-t1)}
.pg-nav{height:56px;display:flex;align-items:center;gap:10px;padding:0 48px;border-bottom:1px solid var(--pg-line);font-size:14px}
.pg-logo{width:20px;height:20px;border-radius:6px;background:var(--pg-t1)}
.pg-links{display:flex;gap:24px;margin-left:40px;color:var(--pg-t2)}
.pg-cart{margin-left:auto;color:var(--pg-t2)}
.pg-hero{padding:44px 48px 0}
.pg-h1{position:relative;display:inline-block;font-size:32px;line-height:40px;font-weight:600;letter-spacing:-0.8px;margin:0}
.pg-sub{margin:8px 0 0;color:var(--pg-t2);font-size:15px;line-height:22px}
.pg-grid{display:grid;grid-template-columns:repeat(4,258px);gap:24px;padding:36px 48px 0}
.pg-card{background:var(--pg-card);border:1px solid var(--pg-line);border-radius:12px;position:relative}
.pg-img{position:relative;height:148px;border-radius:11px 11px 0 0;background:var(--pg-img)}
.pg-img::after{content:"";position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px;border-radius:50%;background:var(--pg-img2)}
.pg-body{padding:16px}
.pg-card.tight .pg-body{padding:12px}
.pg-h3{position:relative;display:inline-block;font-size:15px;line-height:20px;font-weight:600;letter-spacing:-0.2px;margin:0}
.pg-p{margin:4px 0 0;font-size:13px;line-height:18px;color:var(--pg-t2)}
.pg-row{display:flex;justify-content:space-between;align-items:center;margin-top:14px}
.pg-price{position:relative;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
.pg-add{font-size:12px;font-weight:500;height:28px;padding:0 10px;display:flex;align-items:center;border-radius:8px;border:1px solid var(--pg-line)}
.frame-strip{height:132px;border-top:1px solid var(--pg-line);background:var(--pg-bg)}
.strip{display:grid;grid-template-columns:repeat(3,1fr);height:100%}
.strip-cell{position:relative;display:flex;align-items:center;justify-content:center;border-left:1px solid var(--pg-line)}
.strip-cell:first-child{border-left:0}
.strip-cap{position:absolute;top:12px;left:16px;font-size:12px;color:var(--pg-t2)}
.strip-stage{margin-top:16px}

/* ===== tokens ===== */
.dir-a{--ls:-0.05px;--fs:13px;--lh:20px;--fs-s:12px;--lh-s:16px;
  --r-sm:4px;--r-ctrl:6px;--r-card:8px;--r-pop:8px;
  --dur-1:120ms;--dur-2:180ms;--ease:cubic-bezier(.16,1,.3,1);--me:#7C3AED}
.dir-a.light{--s-1:#fff;--s-2:#fafafa;--s-hover:rgba(0,0,0,.05);--s-press:rgba(0,0,0,.08);
  --line:rgba(0,0,0,.08);--line-2:rgba(0,0,0,.15);
  --t-1:#171717;--t-2:#5f5f5f;--t-3:#8f8f8f;--t-4:#c2c2c2;
  --inv-bg:#171717;--inv-t:#fff;--inv-hover:#3a3a3a;
  --ring:0 0 0 2px var(--s-1),0 0 0 4px rgba(23,23,23,.35);
  --sh-1:0 0 0 1px var(--line),0 1px 1px rgba(0,0,0,.03);
  --sh-2:0 0 0 1px var(--line),0 2px 4px rgba(0,0,0,.04),0 6px 12px -4px rgba(0,0,0,.06);
  --sh-3:0 0 0 1px var(--line),0 2px 4px rgba(0,0,0,.03),0 12px 24px -8px rgba(0,0,0,.10);
  --tb-bg:#0a0a0a;--tb-line:rgba(255,255,255,.14);--tb-t:#a1a1a1;--tb-t1:#ededed;--tb-hover:rgba(255,255,255,.1);--tb-on:#ededed;--tb-on-t:#0a0a0a;
  --tip-bg:#171717;--tip-t:#fafafa;--tip-k:rgba(255,255,255,.18)}
.dir-a.dark{--s-1:#0a0a0a;--s-2:#111;--s-hover:rgba(255,255,255,.07);--s-press:rgba(255,255,255,.1);
  --line:rgba(255,255,255,.1);--line-2:rgba(255,255,255,.18);
  --t-1:#ededed;--t-2:#a1a1a1;--t-3:#787878;--t-4:#444;
  --inv-bg:#ededed;--inv-t:#0a0a0a;--inv-hover:#cfcfcf;
  --ring:0 0 0 2px var(--s-1),0 0 0 4px rgba(237,237,237,.45);
  --sh-1:0 0 0 1px var(--line);
  --sh-2:0 0 0 1px var(--line),0 8px 16px -4px rgba(0,0,0,.5);
  --sh-3:0 0 0 1px var(--line),0 16px 32px -8px rgba(0,0,0,.6);
  --tb-bg:#0a0a0a;--tb-line:rgba(255,255,255,.16);--tb-t:#a1a1a1;--tb-t1:#ededed;--tb-hover:rgba(255,255,255,.1);--tb-on:#ededed;--tb-on-t:#0a0a0a;
  --tip-bg:#ededed;--tip-t:#0a0a0a;--tip-k:rgba(0,0,0,.16)}

.dir-b{--ls:-0.12px;--fs:13px;--lh:20px;--fs-s:12px;--lh-s:16px;
  --r-sm:4px;--r-ctrl:6px;--r-card:12px;--r-pop:10px;
  --dur-1:140ms;--dur-2:240ms;--ease:cubic-bezier(.22,1,.36,1);--me:#7C3AED}
.dir-b.light{--s-1:#fff;--s-2:#f6f6f7;--s-hover:rgba(20,20,40,.045);--s-press:rgba(20,20,40,.08);
  --line:rgba(20,20,40,.075);--line-2:rgba(20,20,40,.13);
  --t-1:#1f2024;--t-2:#686b73;--t-3:#9a9ca3;--t-4:#c6c7cc;
  --inv-bg:#26272b;--inv-t:#fff;--inv-hover:#3d3e43;
  --ring:0 0 0 1px var(--s-1),0 0 0 3px rgba(31,32,36,.22);
  --sh-1:0 0 0 1px rgba(20,20,40,.06),0 1px 2px rgba(20,20,40,.05);
  --sh-2:0 0 0 1px rgba(20,20,40,.06),0 1px 1px rgba(20,20,40,.03),0 3px 6px -2px rgba(20,20,40,.06),0 10px 24px -6px rgba(20,20,40,.10);
  --sh-3:0 0 0 1px rgba(20,20,40,.06),0 2px 2px rgba(20,20,40,.03),0 6px 12px -4px rgba(20,20,40,.07),0 22px 48px -12px rgba(20,20,40,.18);
  --tb-bg:var(--s-1);--tb-line:transparent;--tb-t:var(--t-2);--tb-t1:var(--t-1);--tb-hover:var(--s-hover);--tb-on:var(--s-press);--tb-on-t:var(--t-1);
  --tip-bg:var(--s-1);--tip-t:var(--t-1);--tip-k:var(--s-press)}
.dir-b.dark{--s-1:#1b1c1f;--s-2:#141518;--s-hover:rgba(255,255,255,.05);--s-press:rgba(255,255,255,.09);
  --line:rgba(255,255,255,.07);--line-2:rgba(255,255,255,.12);
  --t-1:#e6e6e9;--t-2:#9c9da4;--t-3:#6f7178;--t-4:#46474d;
  --inv-bg:#e6e6e9;--inv-t:#16171a;--inv-hover:#c9c9cd;
  --ring:0 0 0 1px var(--s-1),0 0 0 3px rgba(230,230,233,.28);
  --sh-1:inset 0 0 0 1px var(--line);
  --sh-2:inset 0 1px 0 rgba(255,255,255,.04),0 0 0 1px rgba(255,255,255,.07),0 4px 12px rgba(0,0,0,.3),0 12px 32px -8px rgba(0,0,0,.4);
  --sh-3:inset 0 1px 0 rgba(255,255,255,.05),0 0 0 1px rgba(255,255,255,.08),0 6px 16px rgba(0,0,0,.32),0 24px 56px -12px rgba(0,0,0,.55);
  --tb-bg:var(--s-1);--tb-line:transparent;--tb-t:var(--t-2);--tb-t1:var(--t-1);--tb-hover:var(--s-hover);--tb-on:var(--s-press);--tb-on-t:var(--t-1);
  --tip-bg:#26272b;--tip-t:var(--t-1);--tip-k:var(--s-press)}

/* C: one set. Ink #161618 is both the toolbar and the dark card surface. */
.dir-c{--ls:-0.12px;--fs:13px;--lh:20px;--fs-s:12px;--lh-s:16px;
  --r-sm:4px;--r-ctrl:6px;--r-card:12px;--r-pop:10px;
  --dur-1:140ms;--dur-2:220ms;--ease:cubic-bezier(.22,1,.36,1);--me:#7C3AED;--ink:#161618}
.dir-c.light{--s-1:#fff;--s-2:#f7f7f8;--s-hover:rgba(22,22,24,.045);--s-press:rgba(22,22,24,.08);
  --line:rgba(22,22,24,.08);--line-2:rgba(22,22,24,.14);
  --t-1:#161618;--t-2:#66676d;--t-3:#96979d;--t-4:#c5c6ca;
  --inv-bg:var(--ink);--inv-t:#fff;--inv-hover:#36373b;
  --ring:0 0 0 1px var(--s-1),0 0 0 3px rgba(22,22,24,.24);
  --sh-1:0 0 0 1px var(--line),0 1px 2px rgba(22,22,24,.04);
  --sh-2:0 0 0 1px var(--line),0 1px 1px rgba(22,22,24,.03),0 4px 8px -2px rgba(22,22,24,.06),0 12px 24px -8px rgba(22,22,24,.10);
  --sh-3:0 0 0 1px var(--line),0 2px 2px rgba(22,22,24,.03),0 6px 12px -4px rgba(22,22,24,.07),0 24px 48px -12px rgba(22,22,24,.18);
  --tb-bg:var(--ink);--tb-line:rgba(255,255,255,.12);--tb-t:#9e9fa5;--tb-t1:#ececee;--tb-hover:rgba(255,255,255,.09);--tb-on:#ececee;--tb-on-t:var(--ink);
  --tip-bg:var(--ink);--tip-t:#ececee;--tip-k:rgba(255,255,255,.14)}
.dir-c.dark{--s-1:var(--ink);--s-2:#111113;--s-hover:rgba(255,255,255,.05);--s-press:rgba(255,255,255,.09);
  --line:rgba(255,255,255,.08);--line-2:rgba(255,255,255,.13);
  --t-1:#ececee;--t-2:#9e9fa5;--t-3:#717278;--t-4:#46474c;
  --inv-bg:#ececee;--inv-t:var(--ink);--inv-hover:#cfcfd2;
  --ring:0 0 0 1px var(--s-1),0 0 0 3px rgba(236,236,238,.28);
  --sh-1:0 0 0 1px var(--line);
  --sh-2:inset 0 1px 0 rgba(255,255,255,.04),0 0 0 1px var(--line),0 4px 12px rgba(0,0,0,.3),0 12px 32px -8px rgba(0,0,0,.45);
  --sh-3:inset 0 1px 0 rgba(255,255,255,.05),0 0 0 1px var(--line),0 6px 16px rgba(0,0,0,.32),0 24px 56px -12px rgba(0,0,0,.55);
  --tb-bg:var(--ink);--tb-line:rgba(255,255,255,.12);--tb-t:#9e9fa5;--tb-t1:#ececee;--tb-hover:rgba(255,255,255,.09);--tb-on:#ececee;--tb-on-t:var(--ink);
  --tip-bg:#26272b;--tip-t:#ececee;--tip-k:rgba(255,255,255,.14)}

/* ===== base widget ===== */
.w{font-family:var(--sys);font-size:var(--fs);line-height:var(--lh);letter-spacing:var(--ls);color:var(--t-1);font-variant-numeric:tabular-nums;font-weight:400}
.i{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.t3{color:var(--t-3)}
kbd{font-family:var(--sys);font-size:11px;line-height:16px;font-weight:500;letter-spacing:0;min-width:18px;height:18px;padding:0 4px;display:inline-flex;align-items:center;justify-content:center;border-radius:var(--r-sm);color:var(--t-2);font-variant-numeric:tabular-nums}
kbd+kbd{margin-left:2px}
.dir-a kbd{background:var(--s-1);box-shadow:inset 0 0 0 1px var(--line-2)}
:is(.dir-b,.dir-c) kbd{background:var(--s-press)}
a{color:inherit;text-decoration:underline;text-decoration-color:var(--line-2);text-underline-offset:2px;text-decoration-thickness:1px;transition:text-decoration-color var(--dur-1) var(--ease)}
a:hover{text-decoration-color:currentColor}
.caret{display:inline-block;width:1px;height:16px;margin-left:1px;vertical-align:-3px;background:var(--t-1);animation:blink 1.1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}

/* buttons */
.btn{height:28px;padding:0 10px;border-radius:var(--r-ctrl);font-size:13px;line-height:1;font-weight:500;letter-spacing:var(--ls);display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;cursor:default;
  transition:background-color var(--dur-1) var(--ease),box-shadow var(--dur-1) var(--ease),color var(--dur-1) var(--ease),transform var(--dur-1) var(--ease)}
.btn:active{transform:scale(.97)}
.btn-primary{background:var(--inv-bg);color:var(--inv-t)}
.btn-primary:hover,.btn-primary.is-hover{background:var(--inv-hover)}
.dir-a .btn-ghost{background:var(--s-1);color:var(--t-1);box-shadow:inset 0 0 0 1px var(--line-2)}
.dir-a .btn-ghost:hover,.dir-a .btn-ghost.is-hover{background:var(--s-2);box-shadow:inset 0 0 0 1px var(--t-4)}
:is(.dir-b,.dir-c) .btn-ghost{background:transparent;color:var(--t-2)}
:is(.dir-b,.dir-c) .btn-ghost:hover,:is(.dir-b,.dir-c) .btn-ghost.is-hover{background:var(--s-hover);color:var(--t-1)}
:is(.dir-b,.dir-c) .btn-primary{box-shadow:inset 0 1px 0 rgba(255,255,255,.12)}
.btn:focus-visible,.btn.is-focus{outline:none;box-shadow:var(--ring)}
.dir-a .btn-ghost.is-focus{box-shadow:inset 0 0 0 1px var(--line-2),var(--ring)}
.btn.is-disabled,.btn[disabled]{background:var(--s-hover);color:var(--t-4);box-shadow:none}

.ib{position:relative;width:28px;height:28px;flex:none;display:inline-grid;place-items:center;border-radius:var(--r-ctrl);color:var(--t-2);
  transition:background-color var(--dur-1) var(--ease),color var(--dur-1) var(--ease)}
.ib:hover,.ib.is-hover{background:var(--s-hover);color:var(--t-1)}
.ib.is-focus,.ib:focus-visible{outline:none;box-shadow:var(--ring);color:var(--t-1)}
.ib.is-disabled{color:var(--t-4);background:none}
.ib-sm{width:24px;height:24px;border-radius:var(--r-sm)}

.in{height:32px;padding:0 10px;border-radius:var(--r-ctrl);display:flex;align-items:center;gap:8px;color:var(--t-1);
  transition:box-shadow var(--dur-1) var(--ease),background-color var(--dur-1) var(--ease)}
.in .ph{color:var(--t-3);flex:1}
.in .i{color:var(--t-3)}
.dir-a .in{background:var(--s-1);box-shadow:inset 0 0 0 1px var(--line-2)}
.dir-a .in.is-hover{box-shadow:inset 0 0 0 1px var(--t-4)}
.dir-a .in.is-focus{box-shadow:inset 0 0 0 1px var(--t-2),0 0 0 3px var(--s-hover)}
:is(.dir-b,.dir-c) .in{background:var(--s-2);box-shadow:inset 0 0 0 1px var(--line)}
:is(.dir-b,.dir-c) .in.is-hover{box-shadow:inset 0 0 0 1px var(--line-2)}
:is(.dir-b,.dir-c) .in.is-focus{background:var(--s-1);box-shadow:inset 0 0 0 1px var(--line-2),0 0 0 3px var(--s-hover)}
.in.is-disabled{opacity:.5}

.sw{position:relative;width:28px;height:16px;border-radius:8px;flex:none;background:var(--line-2);transition:background-color var(--dur-2) var(--ease)}
.sw::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:6px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:transform var(--dur-2) var(--ease)}
.sw.on{background:var(--t-1)}
.sw.on::after{transform:translateX(12px);background:var(--s-1)}
.sw.is-hover{background:var(--t-4)}
.sw.is-focus{box-shadow:var(--ring)}
.sw.is-disabled{opacity:.4}
.sw-row{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--t-2);font-weight:500}

.seg{display:inline-flex;height:28px;padding:2px;border-radius:var(--r-ctrl);gap:2px}
.seg-i{height:24px;padding:0 8px;display:inline-flex;align-items:center;gap:4px;border-radius:var(--r-sm);font-size:12px;font-weight:500;color:var(--t-2);white-space:nowrap;transition:background-color var(--dur-1) var(--ease),color var(--dur-1) var(--ease)}
.seg-i .n{color:var(--t-3);font-weight:400}
.seg-i.on{color:var(--t-1)}
.seg.is-hover .seg-i:not(.on){color:var(--t-1)}
.seg.is-focus{box-shadow:var(--ring)}
.seg.is-disabled{opacity:.45}
.dir-a .seg{box-shadow:inset 0 0 0 1px var(--line);background:var(--s-2)}
.dir-a .seg-i.on{background:var(--s-1);box-shadow:0 0 0 1px var(--line-2)}
:is(.dir-b,.dir-c) .seg{background:var(--s-hover)}
:is(.dir-b,.dir-c) .seg-i.on{background:var(--s-1);box-shadow:var(--sh-1)}
.dark:is(.dir-b,.dir-c) .seg-i.on{background:var(--s-press);box-shadow:none}

.chip{height:24px;padding:0 7px 0 6px;display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:500;color:var(--t-2);transition:background-color var(--dur-1) var(--ease),box-shadow var(--dur-1) var(--ease)}
.chip .em{font-size:13px;line-height:1}
.dir-a .chip{border-radius:var(--r-ctrl);box-shadow:inset 0 0 0 1px var(--line-2)}
.dir-a .chip.is-hover,.dir-a .chip:hover{background:var(--s-hover)}
.dir-a .chip.mine{box-shadow:inset 0 0 0 1px var(--t-1);color:var(--t-1);background:var(--s-hover)}
:is(.dir-b,.dir-c) .chip{border-radius:12px;background:var(--s-hover)}
:is(.dir-b,.dir-c) .chip.is-hover,:is(.dir-b,.dir-c) .chip:hover{background:var(--s-press)}
:is(.dir-b,.dir-c) .chip.mine{background:color-mix(in srgb,var(--me) 10%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--me) 40%,transparent);color:color-mix(in srgb,var(--me) 80%,var(--t-1))}
.dark:is(.dir-b,.dir-c) .chip.mine{background:color-mix(in srgb,var(--me) 22%,transparent);color:color-mix(in srgb,var(--me) 35%,#fff)}
.chip.is-focus{box-shadow:var(--ring)}
.chip.is-disabled{opacity:.4}

.send{width:28px;height:28px;display:inline-grid;place-items:center;flex:none;background:var(--inv-bg);color:var(--inv-t);transition:background-color var(--dur-1) var(--ease),transform var(--dur-1) var(--ease)}
.send.is-hover{background:var(--inv-hover)}
.send.is-focus{box-shadow:var(--ring)}
.send.is-disabled{background:var(--s-press);color:var(--t-4)}
.dir-a .send{border-radius:var(--r-ctrl)}
:is(.dir-b,.dir-c) .send{width:24px;height:24px;border-radius:12px}

/* tooltip */
.has-tip{position:relative}
.tip{position:absolute;z-index:5;left:50%;translate:-50% 0;white-space:nowrap;height:24px;padding:0 4px 0 8px;display:inline-flex;align-items:center;gap:6px;border-radius:var(--r-ctrl);font-size:12px;line-height:1;font-weight:500;letter-spacing:var(--ls);background:var(--tip-bg);color:var(--tip-t);pointer-events:none}
.tip kbd{background:var(--tip-k);box-shadow:none;color:inherit;opacity:.85;height:16px;min-width:16px}
.tip-up{bottom:calc(100% + 10px)}
.tip-down{top:calc(100% + 6px)}
.dir-b .tip{box-shadow:var(--sh-2)}
.tip-static{position:static;translate:none}

/* avatar */
.av{width:20px;height:20px;border-radius:50%;flex:none;display:inline-grid;place-items:center;font-size:8.5px;line-height:1;font-weight:600;letter-spacing:.1px}
.av-sm{width:16px;height:16px;font-size:7px}
:is(.dir-a,.dir-c) .av{background:var(--pc);color:#fff;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.dir-b .av{background:color-mix(in srgb,var(--pc) 14%,var(--s-1));color:color-mix(in srgb,var(--pc) 82%,#000);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pc) 30%,transparent)}
.dark.dir-b .av{background:color-mix(in srgb,var(--pc) 42%,var(--s-1));color:color-mix(in srgb,var(--pc) 18%,#fff);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pc) 70%,transparent)}
.av-agent{background:#161618 !important;color:#fff !important;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14) !important}
.dark .av-agent{background:#2c2d31 !important}
.spark{width:10px;height:10px}
.av-sm .spark{width:8px;height:8px}

/* pins */
.pin{position:absolute;z-index:2;translate:0 -100%;transform-origin:0 100%;display:inline-grid;place-items:center;cursor:default;
  transition:transform var(--dur-1) var(--ease),opacity var(--dur-1) var(--ease);animation:pop var(--dur-2) var(--ease) both;animation-delay:calc(var(--i,0) * 50ms + 120ms)}
.pin:hover,.pin.is-hover{transform:scale(1.08)}
.pin-static{position:relative;translate:none;animation:none}
.pin-anchor{position:absolute;z-index:3}
.pin-anchor>.pin{left:0;top:0}
:is(.dir-a,.dir-c) .pin{width:26px;height:26px;border-radius:13px 13px 13px 3px;background:var(--pc);color:#fff;font-size:9.5px;font-weight:600;letter-spacing:.1px;
  box-shadow:inset 0 0 0 1px rgba(0,0,0,.12),0 0 0 1px rgba(255,255,255,.9),0 2px 6px rgba(0,0,0,.18)}
.dark:is(.dir-a,.dir-c) .pin{box-shadow:inset 0 0 0 1px rgba(255,255,255,.14),0 0 0 1px rgba(0,0,0,.6),0 2px 8px rgba(0,0,0,.5)}
:is(.dir-a,.dir-c) .pin-many{background:var(--tb-bg);color:#fff;font-size:11px}
.dark:is(.dir-a,.dir-c) .pin-many{background:#ededed;color:#0a0a0a}
.dark.dir-c .pin-many{background:#ececee;color:var(--ink)}
:is(.dir-a,.dir-c) .pin-agent{background:#161618}
.dark:is(.dir-a,.dir-c) .pin-agent{background:#2c2d31}
:is(.dir-a,.dir-c) .pin-agent .spark{width:11px;height:11px}
:is(.dir-a,.dir-c) .pin.is-active{box-shadow:inset 0 0 0 1px rgba(0,0,0,.12),0 0 0 2px var(--pg-bg),0 0 0 3.5px var(--pc)}
.dir-b .pin{width:28px;height:28px;padding:3px;border-radius:14px 14px 14px 4px;background:var(--s-1);box-shadow:var(--sh-2)}
.dir-b .pin-in{width:22px;height:22px;border-radius:11px 11px 11px 2px;display:grid;place-items:center;font-size:8.5px;font-weight:600;
  background:color-mix(in srgb,var(--pc) 14%,var(--s-1));color:color-mix(in srgb,var(--pc) 82%,#000);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pc) 30%,transparent)}
.dark.dir-b .pin-in{background:color-mix(in srgb,var(--pc) 42%,var(--s-1));color:color-mix(in srgb,var(--pc) 18%,#fff);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pc) 70%,transparent)}
.dir-b .pin-many .pin-in{background:var(--s-press);color:var(--t-1);box-shadow:none;font-size:11px;font-weight:500}
.dir-b .pin-many::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--s-1);box-shadow:var(--sh-1);transform:translate(3px,-3px);z-index:-1}
.dir-b .pin-agent .pin-in{background:#161618;color:#fff;box-shadow:none}
.dark.dir-b .pin-agent .pin-in{background:#2c2d31}
.dir-b .pin.is-active{box-shadow:var(--sh-2),0 0 0 2px var(--pc)}
.pin-done{opacity:.42}
.pin-done::after{content:"";position:absolute;right:-3px;bottom:-3px;width:12px;height:12px;border-radius:6px;background:var(--t-2) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M3.5 6.1l1.6 1.6 3.4-3.6' fill='none' stroke='white' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/12px no-repeat;box-shadow:0 0 0 1.5px var(--pg-bg)}

/* picker */
.picked::after{content:"";position:absolute;inset:-4px -6px;border-radius:var(--r-sm);pointer-events:none;
  box-shadow:0 0 0 1.5px var(--me);background:color-mix(in srgb,var(--me) 7%,transparent)}
.dir-b .picked::after{box-shadow:0 0 0 1px color-mix(in srgb,var(--me) 70%,transparent);background:color-mix(in srgb,var(--me) 5%,transparent)}
.pick-label{position:absolute;left:-6px;bottom:calc(100% + 8px);height:20px;padding:0 6px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;
  font-size:11px;line-height:1;font-weight:500;letter-spacing:0;border-radius:var(--r-sm);animation:in var(--dur-2) var(--ease) both}
.pick-label .tag{opacity:.7}
:is(.dir-a,.dir-c) .pick-label{background:var(--me);color:#fff}
.dir-c .pick-label{background:var(--ink);color:#ececee;box-shadow:0 0 0 1px rgba(255,255,255,.1)}
.dir-c .pick-label::before{content:"";width:6px;height:6px;border-radius:3px;background:var(--me)}
.dir-b .pick-label{background:var(--s-1);color:var(--t-1);box-shadow:var(--sh-2)}
.dir-b .pick-label .tag{color:var(--t-3);opacity:1}
.cursor-wrap{position:absolute;left:84px;top:14px;z-index:4}
.cursor{display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,.25))}
.dark .cursor path{fill:#fff;stroke:#111}

/* toolbar */
.tb{position:absolute;z-index:6;display:flex;align-items:center;gap:2px;height:40px;padding:4px;animation:in var(--dur-2) var(--ease) both}
.tb-mark{width:28px;height:28px;display:grid;place-items:center}
.tb-btn{position:relative;height:32px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;cursor:default;
  transition:background-color var(--dur-1) var(--ease),color var(--dur-1) var(--ease)}
.tb-btn .cnt{font-size:12px;font-weight:500;line-height:1}
.tb-sep{width:1px;height:16px;margin:0 4px}
.tb-hint{display:inline-flex;align-items:center;gap:8px;padding:0 6px 0 4px;font-size:12px;font-weight:500;line-height:1;white-space:nowrap}
:is(.dir-a,.dir-c) .tb{background:var(--tb-bg);border-radius:20px;box-shadow:inset 0 0 0 1px var(--tb-line),0 0 0 1px rgba(0,0,0,.08),0 4px 12px rgba(0,0,0,.16),0 1px 2px rgba(0,0,0,.2)}
.dark:is(.dir-a,.dir-c) .tb{box-shadow:inset 0 0 0 1px var(--tb-line),0 4px 16px rgba(0,0,0,.6)}
:is(.dir-a,.dir-c) .tb-mark{color:var(--tb-t1)}
:is(.dir-a,.dir-c) .tb-btn{padding:0 8px;min-width:32px;justify-content:center;border-radius:16px;color:var(--tb-t)}
:is(.dir-a,.dir-c) .tb-btn>.lbl,:is(.dir-a,.dir-c) .tb-btn>kbd{display:none}
:is(.dir-a,.dir-c) .tb-btn .cnt{color:var(--tb-t1)}
:is(.dir-a,.dir-c) .tb-btn:hover,:is(.dir-a,.dir-c) .tb-btn.is-hover{background:var(--tb-hover);color:var(--tb-t1)}
:is(.dir-a,.dir-c) .tb-btn.on{background:var(--tb-on);color:var(--tb-on-t)}
:is(.dir-a,.dir-c) .tb-sep{background:var(--tb-line)}
:is(.dir-a,.dir-c) .tb-hint{color:var(--tb-t)}
:is(.dir-a,.dir-c) .tb-hint kbd{background:rgba(255,255,255,.1);box-shadow:none;color:var(--tb-t1)}
:is(.dir-a,.dir-c) .tip{background:var(--tb-bg);color:var(--tb-t1);box-shadow:inset 0 0 0 1px var(--tb-line)}
:is(.dir-a,.dir-c) .tip kbd{background:rgba(255,255,255,.12)}
.dir-b .tb{background:var(--tb-bg);border-radius:10px;box-shadow:var(--sh-2)}
.dir-b .tb-mark{color:var(--t-1)}
.dir-b .tb-btn{padding:0 6px 0 8px;border-radius:6px;color:var(--tb-t);font-weight:500}
.dir-b .tb-btn .cnt{color:var(--t-3);padding-right:2px}
.dir-b .tb-btn:hover,.dir-b .tb-btn.is-hover{background:var(--tb-hover);color:var(--t-1)}
.dir-b .tb-btn.on{background:var(--tb-on);color:var(--t-1)}
.dir-b .tb-btn.on .i{color:var(--me)}
.dir-b .tb-sep{background:var(--line-2)}
.dir-b .tb-hint{color:var(--t-3);font-weight:400}

/* cards */
.card{position:absolute;z-index:5;background:var(--s-1);border-radius:var(--r-card);box-shadow:var(--sh-3);animation:in var(--dur-2) var(--ease) both;animation-delay:80ms}
.tag{font-size:11px;font-weight:500;color:var(--t-3)}
.nm{font-weight:500;color:var(--t-1);white-space:nowrap}
.nm-sub{color:var(--t-2);white-space:nowrap}
.who{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.tm{font-size:var(--fs-s);color:var(--t-3);white-space:nowrap}

/* peek */
.peek{width:260px;padding:10px 12px;z-index:6;transform-origin:0 50%}
.peek-top{display:flex;align-items:center;gap:8px}
.peek-text{margin:4px 0 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:var(--t-1)}
.peek-foot{margin-top:6px;font-size:12px;color:var(--t-3)}
.dir-a .peek{box-shadow:var(--sh-2)}

/* composer */
.composer{width:300px;transform-origin:0 0}
.cp-name{padding:12px 12px 12px}
.cp-label{display:block;font-size:12px;font-weight:500;color:var(--t-2);margin-bottom:6px}
.cp-help{margin:6px 0 0;font-size:12px;line-height:16px;color:var(--t-3)}
.cp-body{padding:0 12px}
.cp-text{min-height:64px;color:var(--t-1)}
.cp-foot{display:flex;align-items:center;gap:6px;padding:8px}
.cp-hint{margin-right:auto;display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--t-3);padding-left:4px}
.dir-a .cp-name{border-bottom:1px solid var(--line)}
.dir-a .cp-body{padding:12px 12px 8px}
.dir-a .cp-foot{border-top:1px solid var(--line);background:var(--s-2);border-radius:0 0 var(--r-card) var(--r-card)}
:is(.dir-b,.dir-c) .cp-name{padding-bottom:4px}
:is(.dir-b,.dir-c) .cp-body{margin:8px 8px 0;padding:8px;border-radius:var(--r-ctrl);box-shadow:inset 0 0 0 1px var(--line-2),0 0 0 3px var(--s-hover)}
:is(.dir-b,.dir-c) .cp-text{min-height:56px}

/* thread */
.thread{width:352px;transform-origin:0 0}
.th-head{display:flex;align-items:center;justify-content:space-between;gap:8px;height:44px;padding:0 8px 0 14px}
.th-title{display:flex;align-items:baseline;gap:6px;min-width:0}
.th-name{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.th-actions{display:flex;gap:2px}
.th-body{padding:4px 0}
.cm{position:relative;display:grid;grid-template-columns:20px minmax(0,1fr);gap:10px;padding:10px 14px;transition:background-color var(--dur-1) var(--ease)}
.cm .av{margin-top:0}
.cm-meta{display:flex;align-items:baseline;gap:6px;height:20px;min-width:0}
.cm-text{margin:2px 0 0;color:var(--t-1);text-wrap:pretty}
.rx{display:flex;gap:4px;margin-top:8px}
.rx-add{width:24px;height:24px;display:grid;place-items:center;color:var(--t-3);transition:background-color var(--dur-1) var(--ease),color var(--dur-1) var(--ease),opacity var(--dur-1) var(--ease)}
.rx-add:hover,.rx-add.on{color:var(--t-1);background:var(--s-hover)}
.cm-tools{position:absolute;top:6px;right:10px;display:flex;gap:0;padding:2px;opacity:0;transition:opacity var(--dur-1) var(--ease)}
.cm:hover .cm-tools,.cm.is-hover .cm-tools{opacity:1}
.cm-tools .ib{color:var(--t-2)}
.emoji-row{display:inline-flex;gap:0;margin-top:6px;padding:4px;background:var(--s-1);border-radius:var(--r-pop);box-shadow:var(--sh-2);animation:in var(--dur-2) var(--ease) both;animation-delay:200ms;transform-origin:0 0}
.eb{width:28px;height:28px;display:grid;place-items:center;font-size:16px;line-height:1;border-radius:calc(var(--r-pop) - 4px);transition:background-color var(--dur-1) var(--ease),transform var(--dur-1) var(--ease)}
.eb:hover,.eb.is-hover{background:var(--s-hover);transform:scale(1.12)}
.th-hist{display:flex;align-items:center;gap:6px;height:36px;padding:0 14px;font-size:12px;font-weight:500;color:var(--t-2);border-top:1px solid var(--line)}
.th-hist .i{color:var(--t-3)}
.th-hist .t3{font-weight:400}
.th-hist .i:last-child{margin-left:auto}
.rp-text{color:var(--t-1)}
.dir-a .th-head{border-bottom:1px solid var(--line)}
.dir-a .rx-add{border-radius:var(--r-ctrl);box-shadow:inset 0 0 0 1px var(--line-2)}
.dir-a .cm.is-hover,.dir-a .cm:hover{background:var(--s-2)}
.dark.dir-a .cm.is-hover{background:rgba(255,255,255,.03)}
.dir-a .cm-tools{background:var(--s-1);border-radius:var(--r-ctrl);box-shadow:var(--sh-1)}
.dir-a .th-reply{border-top:1px solid var(--line)}
.dir-a .rp-box{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 14px}
.dir-a .rp-text{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dir-a .rp-hint{display:none}
:is(.dir-b,.dir-c) .th-head{height:44px}
:is(.dir-b,.dir-c) .th-actions .ib:not(.is-hover){color:var(--t-3)}
:is(.dir-b,.dir-c) .rx-add{border-radius:12px;opacity:.75}
:is(.dir-b,.dir-c) .cm{margin:0 6px;padding:8px 8px;border-radius:var(--r-ctrl)}
:is(.dir-b,.dir-c) .cm.is-hover,:is(.dir-b,.dir-c) .cm:hover{background:var(--s-hover)}
:is(.dir-b,.dir-c) .cm-tools{top:2px;right:4px;background:var(--s-1);border-radius:var(--r-ctrl);box-shadow:var(--sh-2)}
.dark:is(.dir-b,.dir-c) .cm-tools{background:#25262a}
:is(.dir-b,.dir-c) .th-hist{border-top:0;margin:0 6px;padding:0 8px;border-radius:var(--r-ctrl)}
:is(.dir-b,.dir-c) .th-reply{padding:6px}
:is(.dir-b,.dir-c) .rp-box{padding:8px 8px 8px 10px;border-radius:var(--r-ctrl);background:var(--s-2);box-shadow:inset 0 0 0 1px var(--line)}
:is(.dir-b,.dir-c) .rp-box.is-focus{background:var(--s-1);box-shadow:inset 0 0 0 1px var(--line-2),0 0 0 3px var(--s-hover)}
:is(.dir-b,.dir-c) .rp-row{display:flex;align-items:center;justify-content:space-between;margin-top:8px}
:is(.dir-b,.dir-c) .rp-hint{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--t-3)}

/* list */
.list{width:360px;transform-origin:100% 0;display:flex;flex-direction:column}
.ls-head{display:flex;align-items:center;justify-content:space-between;height:44px;padding:0 8px 0 14px}
.ls-title{font-weight:500}
.ls-tools{padding:0 10px 10px;display:flex;flex-direction:column;gap:8px}
.in-search kbd{margin-left:auto}
.ls-ctrl{display:flex;align-items:center;justify-content:space-between}
.ls-scroll{max-height:500px;overflow-y:auto;padding:4px 0 6px;scrollbar-width:thin;scrollbar-color:var(--line-2) transparent}
.row{position:relative;display:grid;grid-template-columns:20px minmax(0,1fr);gap:10px;padding:10px 28px 10px 14px;transition:background-color var(--dur-1) var(--ease)}
.row-top{display:flex;align-items:baseline;gap:6px;height:20px}
.row-top .tm{margin-left:auto;flex:none}
.row-quote{display:flex;gap:6px;min-width:0;margin-top:1px}
.row-quote .q{color:var(--t-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.row-quote .q::before{content:"“"}.row-quote .q::after{content:"”"}
.row-path{color:var(--t-3);font-size:12px;flex:none}
.row-meta{display:flex;gap:12px;margin-top:4px;font-size:12px;line-height:16px;color:var(--t-3)}
.rm{display:inline-flex;align-items:center;gap:4px}
.rm .i{width:14px;height:14px}
.dot{position:absolute;right:12px;top:17px;width:6px;height:6px;border-radius:3px;background:var(--t-1)}
.grp{font-size:12px;font-weight:500;color:var(--t-3);padding:14px 14px 4px}
.dir-a .ls-head{border-bottom:1px solid var(--line)}
.dir-a .ls-tools{padding-top:10px;border-bottom:1px solid var(--line)}
.dir-a .row{border-top:1px solid var(--line)}
.dir-a .grp+.row,.dir-a .ls-scroll>.row:first-child{border-top:0}
.dir-a .row.is-hover,.dir-a .row:hover{background:var(--s-2)}
.dark.dir-a .row.is-hover{background:rgba(255,255,255,.03)}
.dir-a .row.active{box-shadow:inset 2px 0 0 var(--t-1)}
:is(.dir-b,.dir-c) .row{margin:0 6px;padding:8px 26px 8px 8px;border-radius:var(--r-ctrl)}
:is(.dir-b,.dir-c) .row.is-hover,:is(.dir-b,.dir-c) .row:hover{background:var(--s-hover)}
:is(.dir-b,.dir-c) .row.active{background:var(--s-press)}
:is(.dir-b,.dir-c) .dot{background:var(--me);right:10px;top:15px}
:is(.dir-b,.dir-c) .grp{padding:12px 14px 4px}
:is(.dir-b,.dir-c) .ls-scroll{border-top:1px solid var(--line)}

/* specimen */
.spec{display:grid;grid-template-columns:420px 1fr;gap:0;background:var(--s-1)}
.sp-col{padding:28px 32px}
.sp-col+.sp-col{border-left:1px solid var(--line)}
.sp-h{font-size:12px;font-weight:500;color:var(--t-3);margin:20px 0 10px}
.sp-h:first-child{margin-top:0}
.sp-m{font-size:11px;line-height:14px;color:var(--t-3);letter-spacing:0}
.sp-type{display:flex;align-items:baseline;justify-content:space-between;gap:16px;padding:6px 0;border-bottom:1px solid var(--line)}
.ty-14{font-size:14px;font-weight:500}.ty-13m{font-size:13px;font-weight:500}.ty-13{font-size:13px}.ty-12{font-size:12px;color:var(--t-2)}.ty-11{font-size:11px;font-weight:500;color:var(--t-3)}
.sp-sw{display:flex;flex-wrap:wrap;gap:12px 10px}
.sw-c{display:flex;flex-direction:column;align-items:center;gap:4px;width:44px;text-align:center}
.sw-b{width:32px;height:32px;border-radius:var(--r-ctrl);box-shadow:inset 0 0 0 1px var(--line)}
.sp-rad{display:grid;grid-template-columns:repeat(3,40px auto);align-items:center;gap:10px 10px;justify-content:start;margin-bottom:14px}
.rd{width:40px;height:40px;background:var(--s-2);box-shadow:inset 0 0 0 1px var(--line-2)}
.sh{width:40px;height:40px;border-radius:var(--r-ctrl);background:var(--s-1)}
.sp-ctrl{display:grid;grid-template-columns:110px repeat(4,1fr);align-items:center;min-height:52px;border-bottom:1px solid var(--line)}
.sp-headrow{min-height:28px}
.sp-k{font-size:12px;color:var(--t-2);font-weight:500}
.sp-cell{display:flex;align-items:center}
.sp-wide{grid-column:2/-1;gap:12px}
.sp-ctrls{padding-top:20px}

@keyframes in{from{opacity:0;transform:translateY(4px) scale(.98)}}
@keyframes pop{from{opacity:0;transform:scale(.6)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none !important;transition:none !important}}
@media (max-width:700px){.doc{padding:24px 16px 64px}}
`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stet: two directions</title>
<style>${css}</style>
</head>
<body>
<div class="doc">
  <header class="doc-head">
    <div><h1>Stet: two directions</h1><p>Static mockups of the comment widget, light and dark, with a recommended mix at the end.</p></div>
    <div class="switches">
      <div class="dsw" data-k="dir"><button data-v="all">All</button><button data-v="a">A</button><button data-v="b">B</button><button data-v="c">C</button></div>
      <div class="dsw" data-k="theme"><button data-v="both">Both</button><button data-v="light">Light</button><button data-v="dark">Dark</button></div>
    </div>
  </header>
  ${DIRS.map(
    (d) => `<section class="sec" id="sec-${d.id}"><div class="sec-head"><h2>${d.title}</h2><ul>${d.bullets
      .map((b) => `<li>${b}</li>`)
      .join("")}</ul></div>${frames(d)}</section>`
  ).join("")}
</div>
<script>
(function(){var b=document.body,q=new URLSearchParams(location.search),s={dir:q.get("dir")||"all",theme:q.get("theme")||"both"};
document.documentElement.classList.add("js");b.classList.add("js");
function r(){b.dataset.dir=s.dir;b.dataset.theme=s.theme;document.querySelectorAll(".dsw").forEach(function(g){g.querySelectorAll("button").forEach(function(x){x.setAttribute("aria-pressed",x.dataset.v===s[g.dataset.k])})})}
document.querySelectorAll(".dsw").forEach(function(g){g.addEventListener("click",function(e){var v=e.target.closest("button");if(v){s[g.dataset.k]=v.dataset.v;r()}})});r()})();
</script>
</body>
</html>`;

writeFileSync(new URL("./index.html", import.meta.url), html);
console.log("ok", html.length);
