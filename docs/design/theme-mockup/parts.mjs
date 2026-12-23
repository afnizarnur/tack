import { wcagContrast, parse } from 'culori'
import { c, a, over, fit } from './themes.mjs'
const HUES = [262, 295, 354, 27, 42, 70, 237, 277]
// solid: filled, tint: pale fill with dark initials, line: outline with coloured initials
const P = {
  iris: ['tint', .86, .07], lantern: ['line', .84, .11], tide: ['tint', .86, .085], taxi: ['solid', .46, .15],
  paper: ['solid', .44, .085], broadsheet: ['line', .45, .16], linen: ['tint', .87, .055], oracle: ['line', .42, .075], office: ['solid', .50, .15], grove: ['solid', .43, .085],
  console: ['line', .80, .13], midnight: ['solid', .48, .17], lichen: ['line', .82, .10], darkroom: ['line', .78, .16], nebula: ['solid', .50, .19], ember: ['solid', .36, .11],
  aubergine: ['solid', .45, .15], tomato: ['solid', .50, .18], frost: ['line', .42, .15], sunset: ['solid', .45, .17], bubblegum: ['tint', .85, .10], arcade: ['tint', .80, .14], poster: ['solid', .48, .22],
}
const pinR = (r) => `.pin{border-radius:${r}}`
const avR = (r) => `.avatar{border-radius:${r}}.pin .avatar{border-radius:inherit}.pin .avatar .photo{border-radius:inherit}`
const dock = `.list{top:0;right:0;height:100%;max-height:none}`
const flatRing = `.pin .bubble{box-shadow:none}`
export const X = {
  iris: { css: `.list-title{font-size:20px}.list-scroll{border:0}.list-row{border-radius:14px}.list-row.on{background:${c(.93, .04, 297)}}.field.search,.segmented,.segment{border-radius:999px}` },
  lantern: { css: `.list-title{font-size:15px}.list-row.on{background:none;box-shadow:inset 0 0 0 1px ${a(c(.92, .13, 102), .55)}}.field.search{border-radius:999px}.group-title{color:${c(.92, .13, 102)}}.avatar{box-shadow:inset 0 0 0 1.5px var(--pr)!important}` },
  tide: { css: `.list-rows{display:grid;gap:6px}.list-scroll{border:0;padding-top:0}.list-row{background:rgba(8,10,50,.26);border-radius:14px}.list-row.on{background:rgba(8,10,50,.26);box-shadow:inset 0 0 0 1.5px ${c(.87, .10, 212)}}.field.search,.segmented,.segment{border-radius:999px}` },
  taxi: { css: `.card-head{background:var(--tack-inverse);border-radius:9px 9px 0 0;margin-bottom:6px;box-shadow:0 1.5px 0 #17160f}.card-head button.icon{color:#17160f}.list-head{background:var(--tack-inverse);padding-bottom:12px;box-shadow:0 1.5px 0 #17160f}.list-close button.icon,.list .switch,.list .switch[aria-checked=true]{color:#17160f}.list .segmented{background:rgba(0,0,0,.12)}.list .segment,.list .segment .n{color:#17160f}.field.search{background:#fff;box-shadow:inset 0 0 0 1.5px #17160f}.track{background:rgba(0,0,0,.4)}.list-scroll{border:0;padding-top:6px}.list-row.on{background:${c(.965, .05, 95)}}.chip.mine{border-color:#17160f}` },
  paper: { say: 'Wax-seal pins, dotted rules in the sidebar', css: `${pinR('50%')}.pin .avatar{box-shadow:inset 0 0 0 2px var(--pr),inset 0 0 0 3px rgba(255,248,235,.55);font-family:var(--tack-font-body);font-size:12px}
    .bar{border-radius:10px}.bar button{border-radius:7px}.list-title{font-size:18px}.list-rows li+li{border-top:1px dotted var(--tack-line-2)}.list-row{border-radius:0}` },
  broadsheet: { say: 'Square ruled pins, a newspaper column for the sidebar', css: `${pinR('0')}${avR('0')}.avatar{font-family:var(--tack-font-body);box-shadow:inset 0 0 0 1.5px var(--pr)!important}
    .bar{border-radius:0;bottom:0;box-shadow:0 -1px 0 #111,0 -4px 0 #fff,0 -5px 0 #111;padding:4px 14px}.bar button[aria-pressed=true]{background:none!important;color:var(--tack-inverse)!important;box-shadow:inset 0 -2px 0 var(--tack-inverse)}
    ${dock}.list{border-radius:0;box-shadow:-1px 0 0 #111}.list-title{font-size:24px}.list-head{border-bottom:3px double #111}.list-scroll{border:0}.list-rows li+li{border-top:1px solid #111}.list-row{border-radius:0}.list .row-comment{font-size:14px}.segmented{background:none;padding:0;gap:12px}.segment{padding:0}.list .segment:has(input:checked){box-shadow:inset 0 -2px 0 var(--tack-inverse);border-radius:0}` },
  linen: { say: 'Pastel pebble pins, sidebar rows as soft cards', css: `${pinR('50% 50% 50% 30%')}.pin .avatar{box-shadow:inset 0 0 0 3px #fffdf8}.bar{height:48px;padding:8px}.bar .dot{top:2px}
    .list{background:var(--tack-surface-2)}.list-scroll{border:0}.list-rows{display:grid;gap:6px}.list-row{background:var(--tack-surface);border-radius:14px}.field.search{background:var(--tack-surface);border-radius:999px;box-shadow:none}.segmented,.segment{border-radius:999px}.reply-box{border-radius:16px}` },
  oracle: { say: 'Everyone in grey, told apart by initials', css: `${pinR('50%')}.avatar{font-family:var(--tack-font-meta);box-shadow:inset 0 0 0 1px var(--pr)!important}.avatar[data-color],.pin .avatar{font-size:10px}.comment .avatar,.list .avatar{font-size:8px}
    .bar{gap:0;padding:0;overflow:hidden}.bar button,.bar .brand{height:40px;width:44px;min-width:44px;border-radius:0}.bar .tw+.tw,.bar .brand+.tw{border-left:1px solid var(--tack-line)}.bar .dot{top:5px;right:3px;width:6px;height:6px}
    ${dock}.list{border-radius:0}.list-title{font-family:var(--tack-font-meta)}.list-rows li+li{border-top:1px solid var(--tack-line)}.list-row{border-radius:0}` },
  office: { say: 'Speech-bubble pins, a blue bar on the open row', css: `${pinR('7px 7px 7px 0')}.bar{padding:3px}.bar .tw+.tw{border-left:1px solid var(--tack-line);padding-left:2px}
    ${dock}.list{border-radius:0}.list-scroll{padding:0}.list-row{border-radius:0;padding-left:16px}.list-row.on{background:${c(.95, .03, 258)};box-shadow:inset 3px 0 0 var(--tack-inverse)}.list-rows li+li{border-top:1px solid var(--tack-line)}` },
  grove: { say: 'Leaf-shaped pins and avatars', css: `${pinR('70% 4px 70% 4px')}${avR('70% 3px 70% 3px')}.bar{border-radius:22px 6px 22px 6px}.bar button{border-radius:16px 4px 16px 4px}.send{border-radius:12px 3px 12px 3px}
    .list{border-radius:22px 6px 22px 6px}.list-row.on{background:${c(.95, .03, 155)}}.segmented,.field.search{border-radius:12px 4px 12px 4px}` },
  console: { say: 'Outlined pins, a status bar across the bottom', css: `${pinR('2px')}${avR('2px')}.avatar{box-shadow:inset 0 0 0 1px var(--pr)!important}
    .bar{left:0;right:0;bottom:0;width:100%;max-width:none;height:34px;border-radius:0;padding:0 8px;box-shadow:0 -1px 0 var(--tack-tool-line)}.bar button{height:26px;border-radius:2px}.bar button[aria-pressed=true]{background:var(--tack-inverse);color:var(--tack-inverse-text)}
    ${dock}.list{height:calc(100% - 35px);border-radius:0}.list-row{border-radius:0}.list-row.on{background:var(--tack-hover)}.list-title::before{content:"> ";color:var(--tack-inverse)}.list-row.on .name::before{content:"> ";color:var(--tack-inverse)}` },
  midnight: { say: 'Glossy rounded-square pins and avatars', css: `${pinR('10px 10px 10px 3px')}${avR('6px')}.avatar{background:linear-gradient(180deg,rgba(255,255,255,.10),transparent 60%),var(--pr);box-shadow:inset 0 1px 0 rgba(255,255,255,.28)!important}
    .bar{border-radius:14px}.bar button{border-radius:10px}.bar button[aria-pressed=true]{background:var(--tack-inverse)!important;color:#fff!important}.list-row.on{background:var(--tack-press)}.send{border-radius:7px}` },
  lichen: { say: 'Label pins with a coloured edge', css: `${pinR('2px')}${avR('2px')}.avatar{box-shadow:inset 3px 0 0 var(--pr)!important;font-family:var(--tack-font-meta);padding-left:2px}.avatar.agent,.avatar.count{padding-left:0}
    .bar button[aria-pressed=true]{background:none!important;color:var(--tack-inverse)!important;box-shadow:inset 0 0 0 1px var(--tack-inverse)}
    .list-rows{display:grid;gap:4px}.list-row{background:var(--tack-surface-2);border-radius:3px}.list-row.on{box-shadow:inset 3px 0 0 var(--tack-inverse)}.list-title{font-family:var(--tack-font-title)}` },
  darkroom: { say: 'Black pins with a thin colour ring', css: `${pinR('50%')}.avatar{box-shadow:inset 0 0 0 1.5px var(--pr)!important}.bar button[aria-pressed=true]{background:none!important;color:${c(.80, .17, 146)}!important;box-shadow:inset 0 0 0 1px ${c(.68, .17, 146)}}
    .list-row.on{box-shadow:inset 0 0 0 1px ${c(.68, .17, 146)}}.field.search{border-radius:999px}` },
  nebula: { say: 'Glowing planets for pins', css: `${pinR('50%')}.avatar{background:radial-gradient(circle at 32% 24%,rgba(255,255,255,.34),transparent 42%),var(--pr);box-shadow:0 0 10px var(--pr)!important}
    .bar{box-shadow:0 0 0 1px ${a(c(.70, .18, 300), .45)},0 0 28px ${a(c(.55, .22, 300), .5)}}.bar button[aria-pressed=true]{background:var(--tack-inverse)!important;color:#fff!important;box-shadow:0 0 14px ${a(c(.6, .22, 300), .8)}}
    .list-row.on{background:var(--tack-press)}` },
  ember: { say: 'Dark coals with a hot lower edge', css: `${pinR('50% 50% 50% 3px')}.avatar{box-shadow:inset 0 -4px 5px -2px ${c(.70, .195, 45)}!important}.pin .avatar{box-shadow:inset 0 -7px 8px -4px ${c(.72, .19, 48)},inset 0 0 0 1px ${a(c(.70, .195, 45), .55)}!important}.avatar.agent,.avatar.count{box-shadow:none!important}
    .bar{background:linear-gradient(180deg,${c(.165, .012, 40)} 40%,${c(.36, .12, 40)})}.bar button[aria-pressed=true]{background:var(--tack-inverse)!important;color:var(--tack-inverse-text)!important}.list-row.on{background:var(--tack-hover);box-shadow:inset 0 -2px 0 var(--tack-inverse)}` },
  aubergine: { say: 'Rounded-square people, a full purple sidebar', css: `${pinR('9px 9px 9px 2px')}${avR('6px')}.pin .avatar{box-shadow:inset 0 0 0 2px #fff}
    ${dock}.list{border-radius:0;--tack-surface:${c(.27, .095, 325)};--tack-card-fill:${c(.27, .095, 325)};--tack-surface-2:${c(.33, .10, 325)};--tack-text-1:#fff;--tack-text-2:${c(.90, .035, 325)};--tack-text-3:${c(.80, .05, 325)};--tack-hover:rgba(255,255,255,.10);--tack-line:rgba(255,255,255,.16);--tack-segment-on:rgba(255,255,255,.18);--tack-switch-off:rgba(255,255,255,.3);background:${c(.27, .095, 325)}}
    .list-row.on{--tack-text-1:${c(.24, .03, 325)};--tack-text-2:${c(.40, .04, 325)};--tack-text-3:${c(.45, .04, 325)};background:#fff!important}.list .avatar{box-shadow:none}` },
  tomato: { say: 'Round pins on a stem, a red sidebar header', css: `${pinR('50%')}.pin .avatar{box-shadow:inset 0 0 0 2px #fff}.pin::before{content:"";position:absolute;left:50%;top:100%;width:2px;height:7px;margin-left:-1px;background:var(--tack-inverse)}
    .list-head{background:var(--tack-inverse);padding-bottom:12px}.list-title,.list-close button.icon,.switch,.switch[aria-checked=true]{color:#fff}.list .segmented{background:rgba(0,0,0,.18)}.list .segment,.list .segment .n{color:#fff}.list .segment:has(:checked),.list .segment:has(:checked) .n{color:${c(.45, .17, 28)}}.field.search{background:#fff;border-radius:999px}.track{background:rgba(0,0,0,.28)}.list-row.on{background:${c(.965, .02, 28)}}` },
  frost: { say: 'Glass pins, glass sidebar', css: `${pinR('50% 50% 50% 4px')}.pin .avatar{background:rgba(255,255,255,.86);box-shadow:inset 0 0 0 1px #fff}.avatar.agent,.avatar.count{background:var(--tack-inverse)!important}.list{backdrop-filter:blur(24px) saturate(1.4)}
    .list-row.on{background:rgba(255,255,255,.5)}.field.search,.segmented,.segment{border-radius:999px}` },
  sunset: { say: 'Pins like low suns, smoky sidebar rows', css: `${pinR('50%')}.avatar{background:linear-gradient(180deg,var(--pr) 55%,${c(.62, .21, 32)})}.pin .avatar{box-shadow:inset 0 0 0 2px ${c(.86, .15, 85)}}.avatar.agent,.avatar.count{background:var(--tack-inverse)!important}
    .bar{background:linear-gradient(90deg,${c(.40, .16, 5)},${c(.50, .17, 30)})}.bar{--tack-tool-text:#fff}.bar button[aria-pressed=true]{background:var(--tack-inverse)!important;color:var(--tack-inverse-text)!important}
    .list-title,.list .switch,.list-close button.icon{color:#fff!important}.list-scroll{border:0}.list-rows{display:grid;gap:6px}.list-row,.field.search,.segmented{background:rgba(34,8,18,.70)!important}.list .group-title{color:#fff;background:rgba(34,8,18,.70);border-radius:8px;padding:4px 8px;margin:8px 0 6px;width:max-content}.list .account-row{background:rgba(34,8,18,.70);border:0}.list-row.on{box-shadow:inset 0 0 0 1px ${c(.86, .15, 85)}}` },
  bubblegum: { say: 'Tilted sticker pins', css: `${pinR('50% 50% 50% 28%')}.pin .avatar{box-shadow:inset 0 0 0 3px #fff;rotate:-8deg}.pin.cluster .avatar{rotate:8deg}.bar{height:48px;padding:8px;box-shadow:0 0 0 3px #fff,0 8px 20px ${a(c(.5, .15, 320), .3)}}
    .list-scroll{border:0}.list-rows{display:grid;gap:6px}.list-row{background:rgba(255,255,255,.7);border-radius:18px}.list-row.on{background:#fff;box-shadow:0 0 0 2px ${c(.80, .12, 345)}}.field.search,.segmented,.segment{border-radius:999px}` },
  arcade: { say: 'Game-tile pins, separate chunky toolbar buttons', css: `${pinR('9px')}${avR('7px')}.pin .avatar{box-shadow:inset 0 -4px 0 rgba(0,0,0,.20)!important;padding-bottom:3px}
    .bar{background:none;box-shadow:none;gap:8px;height:48px}.bar .brand{display:none}.bar button{height:44px;min-width:48px;border-radius:14px;background:#fff;box-shadow:0 0 0 2px ${c(.90, .008, 250)},0 4px 0 2px ${c(.86, .010, 250)}}.bar button[aria-pressed=true]{box-shadow:0 0 0 2px ${c(.72, .13, 235)},0 4px 0 2px ${c(.72, .13, 235)}}.bar .dot{box-shadow:0 0 0 2px #fff}
    .list-scroll{border:0}.list-rows{display:grid;gap:10px;padding:2px 2px 6px}.list-row{border-radius:14px;box-shadow:0 0 0 2px ${c(.90, .008, 250)},0 3px 0 2px ${c(.90, .008, 250)}}.list-row.on{background:${c(.95, .035, 230)};box-shadow:0 0 0 2px ${c(.78, .11, 235)},0 3px 0 2px ${c(.78, .11, 235)}}` },
  poster: { say: 'Hard-edged pins, neon sidebar header', css: `${pinR('0')}${avR('0')}.pin .avatar{box-shadow:inset 0 0 0 2px #fff,3px 3px 0 ${c(.68, .30, 328)}!important;font-weight:700;overflow:visible}
    .list-head{background:var(--tack-inverse)}.list-title{font-family:var(--tack-font-title);font-size:18px;color:#0a0a0a}.list .switch,.list-close button.icon,.list .switch[aria-checked=true]{color:#0a0a0a!important}.field.search{background:#0b0b0b}.list .segmented{background:#0b0b0b}.list .segment:has(:checked){background:#fff;color:#0a0a0a;border-radius:0}.list .segment:has(:checked) .n{color:#333}.track{background:rgba(0,0,0,.35)}.list-scroll{padding:0}.list-row{border-radius:0;padding-left:14px}.list-rows li+li{border-top:2px solid #fff}.list-row.on{background:${c(.28)}}` },
}
export function people(t, surface) {
  const p = P[t.id]
  if (!p) return { css: '', low: 9 }
  const [mode, l, ch] = p
  let low = 99
  const rules = HUES.map((h, i) => {
    const raw = c(l, ch, h)
    let fill = raw, text, ring = raw
    if (mode === 'line') { fill = t.id === 'lichen' ? c(.20, .014, 190) : surface; text = fit(raw, [fill], 4.6); ring = text }
    else if (mode === 'tint') text = fit(c(.35, Math.min(ch, .09), h), [fill], 5)
    else { text = '#ffffff'; fill = ring = fit(raw, ['#ffffff'], 4.6) }
    low = Math.min(low, wcagContrast(text, fill))
    return `.avatar[data-color="${i}"]{--tack-avatar-color:${fill};--pt:${text};--pr:${ring}}`
  })
  return { css: `.avatar{--pr:var(--tack-avatar-color,var(--tack-agent))}.avatar[data-color]{color:var(--pt)}${rules.join('')}.avatar.agent{--pt:var(--tack-agent-text)}`, low }
}
