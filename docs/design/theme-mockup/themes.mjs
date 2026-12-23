import { clampChroma, converter, formatHex, formatHex8, interpolate, parse, wcagContrast } from 'culori'
const rgb = converter('rgb'), ok = converter('oklch')
export const c = (l, ch = 0, h = 0) => formatHex(clampChroma({ mode: 'oklch', l, c: ch, h }, 'oklch'))
export const a = (hex, alpha) => formatHex8({ ...rgb(parse(hex)), alpha })
export const over = (top, bottom) => {
  const t = rgb(parse(top)), b = rgb(parse(bottom)), k = t.alpha ?? 1
  const m = (x) => t[x] * k + b[x] * (1 - k)
  return formatHex({ mode: 'rgb', r: m('r'), g: m('g'), b: m('b') })
}
const worst = (fg, bgs) => Math.min(...bgs.map((b) => wcagContrast(fg, b)))
// keep hue and chroma, move lightness until every background passes
export const fit = (fg, bgs, min) => {
  let { l, c: ch, h = 0 } = ok(parse(fg))
  const dir = wcagContrast('#fff', bgs[0]) > wcagContrast('#000', bgs[0]) ? 1 : -1
  let hex = c(l, ch, h)
  while (worst(hex, bgs) < min && l > 0 && l < 1) { l += dir * 0.005; hex = c(Math.min(1, Math.max(0, l)), ch, h) }
  return hex
}
const SANS = '-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,"Helvetica Neue",Arial,sans-serif'
const SERIF = 'ui-serif,"New York","Iowan Old Style",Charter,Georgia,serif'
const MONO = 'ui-monospace,"SF Mono",Menlo,Consolas,monospace'
const ROUND = 'ui-rounded,"SF Pro Rounded","Hiragino Maru Gothic ProN","Arial Rounded MT Bold",Nunito,sans-serif'
const GROT = '"Helvetica Neue",Helvetica,Arial,sans-serif'
const soft = (h, k = 1) => `0 2px 4px ${a(c(.3, .04, h), .05 * k)},0 18px 40px -12px ${a(c(.3, .05, h), .22 * k)}`
const deep = '0 8px 20px rgba(0,0,0,.35),0 28px 56px -12px rgba(0,0,0,.6)'
const R = (sm, md, lg, round = 999) => ({ sm, md, lg, round })

// s surface, s2 field, ink text, ac action, on action text, tool toolbar
export const themes = [
  { id: 'ink', name: 'Ink', note: "Today's look, unchanged", group: 'Quiet', base: true, s: '#ffffff', s2: '#f7f7f8', ink: '#161618', ac: '#161618', tool: '#161618' },
  { id: 'paper', name: 'Paper', note: 'Warm cream, serif comments, rust', group: 'Quiet', s: c(.955, .018, 80), s2: c(.925, .024, 80), ink: c(.27, .025, 55), ac: c(.47, .115, 42), tool: c(.30, .03, 50), r: R(4, 8, 14), body: SERIF, title: SERIF, size: 14, sh: soft(60) },
  { id: 'linen', name: 'Linen', note: 'Soft beige, big round cream cards', group: 'Quiet', s: c(.985, .006, 95), s2: c(.945, .010, 90), ink: c(.29, .015, 80), ac: c(.36, .02, 80), tool: c(.945, .010, 90), toolInk: c(.29, .015, 80), toolOn: '#ffffff', r: R(8, 12, 22), title: SERIF, sh: soft(80, .8) },
  { id: 'oracle', name: 'Oracle', note: 'Pale grey, mono labels, small black buttons', group: 'Quiet', s: c(.965), s2: c(.965), ink: c(.23), ac: c(.18), tool: c(.965), toolInk: c(.23), toolOn: c(.18), r: R(2, 2, 2, 2), title: MONO, meta: MONO, line: .22, sh: '0 1px 0 rgba(0,0,0,.05)' },
  { id: 'office', name: 'Office', note: 'White and blue, tight corners', group: 'Quiet', s: '#ffffff', s2: c(.975, .005, 255), ink: c(.29, .045, 262), ac: c(.52, .195, 260), tool: '#ffffff', toolInk: c(.38, .04, 262), toolOn: c(.935, .035, 258), toolOnInk: c(.47, .19, 260), r: R(3, 4, 6, 6), line: .16, sh: soft(260, .8) },

  { id: 'iris', name: 'Iris', note: 'Pale lavender, serif title, black buttons', group: 'Quiet', s: c(.988, .007, 300), s2: c(.955, .022, 298), ink: c(.22, .025, 295), ac: c(.22, .025, 295), tool: '#ffffff', toolInk: c(.24, .03, 295), toolOn: c(.84, .085, 296), toolOnInk: c(.24, .06, 295), r: R(8, 12, 20), title: SERIF, sh: soft(295) },

  { id: 'console', name: 'Console', note: 'Near-black, all mono, green prompt', group: 'Dark', dark: 1, s: c(.175), s2: c(.14), ink: c(.90, .02, 145), ac: c(.80, .17, 148), tool: c(.14), r: R(2, 3, 4, 4), font: MONO, size: 12, line: .16, sh: deep },
  { id: 'midnight', name: 'Midnight', note: 'Blue-black with indigo', group: 'Dark', dark: 1, s: c(.205, .028, 268), s2: c(.165, .026, 268), ink: c(.94, .012, 270), ac: c(.53, .195, 278), on: '#ffffff', tool: c(.165, .026, 268), r: R(5, 7, 12), sh: deep },
  { id: 'darkroom', name: 'Darkroom', note: 'Pure black, one thin green outline', group: 'Dark', dark: 1, s: '#000000', s2: c(.17), ink: c(.96), ac: c(.92), tool: '#000000', edge: c(.68, .17, 146), r: R(5, 8, 12), sh: '0 20px 50px rgba(0,0,0,.6)' },
  { id: 'nebula', name: 'Nebula', note: 'Violet-black, purple glow', group: 'Dark', dark: 1, s: c(.205, .05, 298), s2: a(c(.75, .10, 300), .10), ink: c(.95, .015, 300), ac: c(.55, .225, 296), on: '#ffffff', tool: c(.205, .05, 298), stops: [c(.33, .13, 305), c(.205, .05, 298)], fill: (s) => `radial-gradient(120% 70% at 80% 0,${s[0]},${s[1]} 75%)`, r: R(8, 12, 20), sh: `0 0 44px ${a(c(.55, .22, 300), .38)},${deep}`, btn: `0 0 16px ${a(c(.60, .22, 300), .7)}` },
  { id: 'lantern', name: 'Lantern', note: 'Night blue lit by soft yellow', group: 'Dark', dark: 1, s: c(.215, .055, 274), s2: c(.175, .05, 274), ink: c(.96, .02, 98), ac: c(.92, .13, 102), tool: c(.215, .055, 274), edge: a(c(.92, .13, 102), .38), r: R(8, 12, 18), title: ROUND, sh: deep },
  { id: 'ember', name: 'Ember', note: 'Black fading into hot orange', group: 'Dark', dark: 1, s: c(.165, .012, 40), s2: 'rgba(0,0,0,.38)', ink: c(.97, .01, 60), ac: c(.70, .195, 45), tool: c(.165, .012, 40), stops: [c(.165, .012, 40), c(.24, .06, 38), c(.47, .16, 40)], fill: (s) => `linear-gradient(180deg,${s[0]} 35%,${s[1]} 68%,${s[2]})`, r: R(5, 8, 16), sh: deep },

  { id: 'aubergine', name: 'Aubergine', note: 'Deep purple bar, white cards', group: 'Colour', s: '#ffffff', s2: c(.975, .008, 325), ink: c(.24, .03, 325), ac: c(.36, .125, 325), tool: c(.27, .095, 325), toolInk: c(.93, .03, 325), toolOn: '#ffffff', toolOnInk: c(.33, .12, 325), head: c(.27, .095, 325), r: R(4, 8, 12, 10), sh: soft(325) },
  { id: 'tomato', name: 'Tomato', note: 'White with bold red buttons', group: 'Colour', s: '#ffffff', s2: c(.982, .008, 40), ink: c(.25, .015, 30), ac: c(.55, .205, 28), tool: '#ffffff', toolInk: c(.25, .015, 30), toolOn: c(.55, .205, 28), toolOnInk: '#ffffff', r: R(5, 7, 12), sh: soft(30) },
  { id: 'frost', name: 'Frost', note: 'See-through and blurred', group: 'Colour', s: a('#ffffff', .74), s2: a('#ffffff', .45), ink: c(.20, .015, 265), ac: c(.22, .015, 265), tool: a('#ffffff', .74), toolInk: c(.20, .015, 265), toolOn: c(.22, .015, 265), glass: 24, r: R(8, 12, 22), edge: a('#ffffff', .75), sh: soft(265) },
  { id: 'tide', name: 'Tide', note: 'Violet sinking into deep blue', group: 'Colour', dark: 1, s: c(.40, .14, 280), s2: 'rgba(8,10,50,.30)', ink: '#ffffff', ac: c(.87, .10, 212), tool: c(.36, .13, 275), stops: [c(.43, .17, 303), c(.40, .15, 278), c(.42, .115, 250)], fill: (s) => `linear-gradient(180deg,${s[0]},${s[1]} 45%,${s[2]})`, r: R(8, 12, 20), edge: 'rgba(255,255,255,.20)', sh: soft(270, 1.6) },
  { id: 'sunset', name: 'Sunset', note: 'Red to yellow under smoky glass', group: 'Colour', dark: 1, s: c(.30, .09, 12), s2: 'rgba(0,0,0,.18)', ink: '#ffffff', ac: c(.86, .15, 85), tool: c(.30, .09, 12), stops: [c(.47, .19, 5), c(.62, .21, 32), c(.83, .16, 82)], panel: 'rgba(34,8,18,.70)', fill: (s) => `linear-gradient(168deg,${s[0]} 8%,${s[1]} 52%,${s[2]})`, r: R(8, 12, 20), edge: 'rgba(255,255,255,.22)', sh: soft(20, 1.6) },
  { id: 'bubblegum', name: 'Bubblegum', note: 'Lilac and pink, very round', group: 'Colour', s: c(.97, .022, 330), s2: '#ffffff', ink: c(.33, .09, 318), ac: c(.55, .20, 345), tool: c(.88, .075, 320), toolInk: c(.33, .10, 315), toolOn: '#ffffff', stops: [c(.955, .035, 345), c(.94, .04, 300)], fill: (s) => `linear-gradient(160deg,${s[0]},${s[1]})`, r: R(10, 14, 26), font: ROUND, weight: 600, sh: soft(320, 1.2) },

  { id: 'taxi', name: 'Taxi', note: 'White, black and one loud yellow', group: 'Playful', s: '#ffffff', s2: c(.97, .012, 95), ink: c(.20, .01, 90), ac: c(.87, .175, 93), on: c(.20, .02, 90), tool: c(.20, .01, 90), toolOn: c(.87, .175, 93), toolOnInk: c(.20, .02, 90), r: R(4, 6, 10, 8), weight: 600, edge: c(.20, .01, 90), edgeW: 1.5, sh: soft(90) },
  { id: 'arcade', name: 'Arcade', note: 'Chunky buttons with a thick bottom edge', group: 'Playful', s: '#ffffff', s2: c(.97, .006, 230), ink: c(.34, .025, 250), ac: c(.78, .20, 140), on: c(.25, .08, 142), tool: '#ffffff', toolInk: c(.42, .03, 250), toolOn: c(.92, .055, 230), toolOnInk: c(.43, .12, 245), r: R(8, 12, 18, 14), font: ROUND, weight: 700, edge: c(.90, .008, 250), edgeW: 2, chunk: c(.90, .008, 250), sh: `0 4px 0 ${c(.90, .008, 250)}`, btn: `inset 0 -3px 0 ${c(.62, .17, 141)}` },
]

export function build(t) {
  const glass = parse(t.s).alpha < 1
  const bases = t.panel ? t.stops.map((x) => over(t.panel, x)) : t.stops ?? (glass ? [over(t.s, '#ffffff'), over(t.s, '#000000')] : [t.s])
  const fields = bases.map((b) => over(t.s2, b))
  const hov = bases.map((b) => over(a(t.ink, t.dark ? .08 : .05), b))
  const all = [...bases, ...fields, ...hov]
  const t1 = fit(t.ink, all, 7), t2 = fit(over(a(t.ink, .8), bases[0]), all, 5), t3 = fit(over(a(t.ink, .62), bases[0]), all, 4.5)
  const on = t.on ?? (wcagContrast('#fff', t.ac) >= 4.5 ? '#ffffff' : c(.17, .03, ok(parse(t.ac)).h ?? 0))
  const toolBg = parse(t.tool).alpha < 1 ? [over(t.tool, '#ffffff'), over(t.tool, '#000000')] : [t.tool]
  const toolDark = wcagContrast('#fff', toolBg[0]) > 4.5
  const toolInk = t.toolInk ?? c(.95)
  const toolMuted = fit(over(a(toolInk, .75), toolBg[0]), toolBg, 4.5)
  const toolOn = t.toolOn ?? c(.93), toolOnInk = t.toolOnInk ?? (wcagContrast('#fff', toolOn) > 7 ? '#ffffff' : c(.18))
  const danger = fit(t.dark ? c(.75, .14, 25) : c(.52, .19, 27), all, 4.5)
  const focus = fit(t.ac, bases, 3)
  const pairs = {
    ...(t.base ? { text: worst('#161618', all), secondary: worst('#4b4c52', all), meta: worst('#6b6c72', all), danger: worst('#c42b2b', all) } : { text: worst(t1, all), secondary: worst(t2, all), meta: worst(t3, all), danger: worst(danger, all) }),
    button: wcagContrast(on, t.ac), toolbar: worst(toolMuted, toolBg), 'toolbar on': wcagContrast(toolOnInk, toolOn),
    ...(t.panel ? { title: wcagContrast('#fff', t.stops[0]) } : {}),
    ...(t.head ? { title: wcagContrast('#fff', t.head) } : {}),
  }
  if (t.base) return { css: '', pairs, sw: ['#ffffff', '#f7f7f8', '#161618', '#6b6c72', '#3b94fd'] }
  const line = a(t.ink, t.rule ?? t.line ?? (t.dark ? .13 : .10))
  const edgeW = t.edgeW ?? 1, edge = t.edge ?? a(t.ink, t.line ?? (t.dark ? .14 : .08))
  const { sm, md, lg, round } = t.r
  const solid = over(t.s, '#ffffff')
  const agentOn = on
  const v = {
    font: t.font ?? SANS, 'font-body': t.body ?? t.font ?? SANS, 'font-title': t.title ?? t.font ?? SANS, 'font-meta': t.meta ?? t.font ?? SANS,
    'body-size': `${t.size ?? 13}px`, 'weight-medium': t.weight ?? 500,
    'radius-sm': `${sm}px`, 'radius-md': `${md}px`, 'radius-lg': `${lg}px`, 'radius-pop': `${Math.max(md, lg - 4)}px`, 'radius-round': `${round}px`,
    surface: t.s, 'card-fill': t.fill ? t.fill(t.stops) : t.s, 'surface-2': t.s2, raised: solid, blur: `${t.glass ?? 0}px`,
    hover: a(t.ink, t.dark ? .08 : .05), press: a(t.ink, t.dark ? .14 : .09), line, 'line-2': a(t.ink, .22),
    'text-1': t1, 'text-2': t2, 'text-3': t3, inverse: t.ac, 'inverse-text': on, 'inverse-hover': t.ac, 'inverse-edge': t.btn ?? '0 0 0 transparent',
    danger, focus, 'switch-off': a(t.ink, t.dark ? .32 : .22), 'switch-on': t.ac, 'switch-on-thumb': on, 'me-neutral': t.ac,
    'shadow-3': `0 0 0 ${edgeW}px ${edge}${t.sh === 'none' ? '' : `,${t.sh}`}`, 'tools-shadow': `0 0 0 1px ${line}`,
    tool: t.tool, 'tool-text': toolMuted, 'tool-text-1': toolInk, 'tool-on': toolOn, 'tool-on-text': toolOnInk, 'tool-hover': a(toolInk, .1),
    'tool-line': a(toolInk, .15),
    'tool-shadow': `0 0 0 ${edgeW}px ${t.edge ?? (toolDark ? 'rgba(255,255,255,.14)' : a(toolInk, t.line ?? .1))}${t.toolSh ? `,${t.toolSh}` : t.chunk ? `,${t.sh}` : t.sh === 'none' ? '' : ',0 6px 18px rgba(0,0,0,.18)'}`,
    'pin-gap': solid, agent: t.ac, 'agent-text': agentOn, 'agent-edge': '0 0 0 transparent',
    cluster: t.ac, 'cluster-text': on, scrollbar: line,
  }
  let css = `:host{${Object.entries(v).map(([k, x]) => `--tack-${k}:${x}`).join(';')}}`
  if (t.head) css += `.card-head{background:${t.head};border-radius:${lg - 1}px ${lg - 1}px 0 0;margin-bottom:6px}.card-head .title,.card-head button.icon{color:#fff}.card-head button.icon:hover{background:rgba(255,255,255,.14)!important;color:#fff!important}`
  if (t.dark) css += `.pin.active .bubble{box-shadow:0 0 0 2px ${solid},0 0 0 4px ${t.id === 'darkroom' ? t.edge : t.ac},var(--tack-pin-shadow)}`
  css += `.app[data-me]{--tack-me:${t.ac}}`
  if (t.panel) css += `.card-head .title,.card-head button.icon{color:#fff}.comment{background:${t.panel}!important;margin-bottom:6px}.thread-scroll{padding-bottom:0}.reply{padding-top:0}.reply-box,.reply-box:focus-within{background:${t.panel}!important}`
  if (t.chunk) css += `.chip{border:2px solid ${t.chunk};border-bottom-width:4px;height:28px;background:#fff}.send{width:28px;height:28px}`
  return { css, pairs, sw: [solid, ...(t.stops ? [t.stops.at(-1)] : [over(t.s2, solid)]), t1, t.ac, over(t.tool, '#ffffff')] }
}
