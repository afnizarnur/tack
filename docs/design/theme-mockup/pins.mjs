import { wcagContrast } from 'culori'
import { c, a, over, fit } from './themes.mjs'
const HUES = [262, 295, 354, 27, 42, 70, 237, 277]
const PATH = {
  teardrop: 'M3 28H14A14 14 0 1 0 0 14V25A3 3 0 0 0 3 28Z',
  speech: 'M10 0H18A10 10 0 0 1 28 10V18A10 10 0 0 1 18 28H8.5L1.6 33.3A1 1 0 0 1 0 32.5V10A10 10 0 0 1 10 0Z',
  tile: 'M8 0H20A8 8 0 0 1 28 8V20A8 8 0 0 1 20 28H2A2 2 0 0 1 0 26V8A8 8 0 0 1 8 0Z',
  tag: 'M2 0H26A2 2 0 0 1 28 2V26A2 2 0 0 1 26 28H8L1.6 33.3A1 1 0 0 1 0 32.5V2A2 2 0 0 1 2 0Z',
}
const O = c(.78, .17, 58), Y = c(.86, .15, 85)
// shape, fill lightness, chroma, initials, unread colour, finish css
const T = {
  paper: ['teardrop', .44, .10, 'w', c(.61, .12, 235), '.i{stroke:var(--pf);stroke-width:4}.i2{stroke:rgba(255,248,235,.6);stroke-width:6}'],
  linen: ['speech', .52, .10, 'w', c(.55, .14, 245), ''],
  oracle: ['tag', .40, .095, 'w', c(.55, .20, 262), ''],
  office: ['speech', .50, .16, 'w', c(.62, .20, 38), ''],
  iris: ['teardrop', .50, .15, 'w', c(.58, .22, 293), ''],
  console: ['tag', .82, .15, 'd', c(.86, .16, 88), ''],
  midnight: ['tile', .50, .18, 'w', c(.82, .12, 205), '.gl{display:block}'],
  darkroom: ['teardrop', .80, .15, 'd', c(.86, .16, 88), ''],
  nebula: ['teardrop', .54, .21, 'w', c(.85, .13, 195), '.gl{display:block}.ps{filter:drop-shadow(0 0 5px var(--pf))}'],
  lantern: ['teardrop', .82, .12, 'd', c(.80, .14, 50), ''],
  ember: ['teardrop', .50, .17, 'w', c(.86, .11, 210), `.i{stroke:${O};stroke-width:3}`],
  aubergine: ['tile', .47, .17, 'w', c(.66, .20, 42), ''],
  tomato: ['speech', .50, .18, 'w', c(.50, .19, 262), ''],
  frost: ['teardrop', .52, .17, 'w', c(.52, .20, 262), '.gl{display:block}'],
  tide: ['tile', .84, .11, 'd', c(.86, .15, 88), ''],
  sunset: ['teardrop', .47, .18, 'w', c(.87, .11, 205), `.i{stroke:${Y};stroke-width:3}`],
  bubblegum: ['teardrop', .56, .20, 'w', c(.52, .20, 262), '.pin:not(.active,.unread) .g{stroke-width:5}'],
  taxi: ['tag', .46, .15, 'w', c(.58, .22, 28), ''],
  arcade: ['tile', .80, .14, 'd', c(.60, .22, 25), '.e{display:block;fill:var(--pf);transform:translateY(-4px)}.f{filter:brightness(.78)}.pin .avatar{padding-bottom:3px!important}'],
}
const BAR = {
  paper: '.bar{border-radius:10px}.bar button{border-radius:7px}',
  linen: `.bar{height:48px;padding:8px;background:${c(.985, .006, 95)};box-shadow:0 0 0 1px ${a(c(.3, .02, 80), .10)},0 10px 24px -6px ${a(c(.3, .04, 80), .28)}}.bar button[aria-pressed=true]{background:${c(.36, .02, 80)}!important;color:#fff!important}`,
  oracle: '.bar{gap:0;padding:0;overflow:hidden}.bar button,.bar .brand{height:40px;width:44px;min-width:44px;border-radius:0}.bar .tw+.tw,.bar .brand+.tw{border-left:1px solid var(--tack-line)}.bar .dot{top:5px;right:3px;width:6px;height:6px}',
  office: '.bar button{border-radius:4px}',
  console: `.bar{border-radius:4px;box-shadow:0 0 0 1px ${a(c(.80, .17, 148), .45)},0 8px 20px rgba(0,0,0,.35)}.bar button{border-radius:2px}.bar button[aria-pressed=true]{background:var(--tack-inverse)!important;color:var(--tack-inverse-text)!important}`,
  tomato: '',
  taxi: '.bar{box-shadow:0 0 0 1px rgba(255,255,255,.28),0 6px 18px rgba(0,0,0,.2)}',
  lantern: `.bar button[aria-pressed=true]{background:var(--tack-inverse)!important;color:var(--tack-inverse-text)!important}`,
  tide: `.bar{background:linear-gradient(90deg,${c(.43, .17, 303)},${c(.40, .13, 262)});--tack-tool-text:#fff}.bar button[aria-pressed=true]{background:var(--tack-inverse)!important;color:var(--tack-inverse-text)!important}`,
}
export function restyle(t, css) {
  const s = T[t.id]
  if (!s) return { css, low: 9, dot: 9 }
  css = css.split('}').filter((r) => {
    const sel = r.split('{')[0].trim()
    return !(sel.startsWith('.pin') || (sel.startsWith('.bar') && t.id in BAR))
  }).join('}')
  const [name, l, ch, mode, unread, finish] = s
  let low = 99
  const fills = HUES.map((h, i) => {
    const text = mode === 'w' ? '#ffffff' : c(.20, .03, h)
    const fill = fit(c(l, ch, h), [text], 4.6)
    low = Math.min(low, wcagContrast(text, fill))
    return `.pin[data-c="${i}"]{--pf:${fill};--pc:${text}}`
  }).join('')
  const solid = t.id === 'frost' ? '#ffffff' : over(t.s, '#ffffff')
  const act = t.id === 'darkroom' ? t.edge : t.dark ? t.ac : 'var(--tack-text-1)'
  css += `.pin{border-radius:0;--pf:var(--tack-agent);--pc:var(--tack-agent-text)}${fills}
  .bubble{position:relative;box-shadow:none!important}
  .ps{position:absolute;left:-7px;top:-7px;width:42px;height:48px;overflow:visible;filter:drop-shadow(0 2px 3px rgba(0,0,0,.22))}
  .ps path{fill:none;stroke:none;stroke-linejoin:round}.ps .f{fill:var(--pf)}.ps .g{stroke:${solid};stroke-width:3}.ps .gl{fill:url(#gl);display:none}.ps .e{display:none}
  .pin.active .g,.pin.unread .g{stroke-width:4}
  .pin.active .r,.pin.unread .r{stroke-width:8;stroke:${unread}}.pin.active .r{stroke:${act}}
  .pin.active .o,.pin.unread .o{stroke-width:10;stroke:${solid}}
  .pin .avatar{position:relative;background:none!important;box-shadow:none!important;overflow:visible;color:var(--pc)!important;font-size:11px!important;padding:0}
  :host{--tack-unread:${unread}}.dot{background:${unread}}
  ${finish.replace(/(^|\})\.(i2|i|gl|e|f|g)\{/g, '$1.ps .$2{')}`
  if (t.id === 'console') css += '.list{height:100%!important}'
  css += BAR[t.id] ?? ''
  const list = t.id === 'aubergine' ? c(.27, .095, 325) : solid
  return { css, low, path: PATH[name], dot: Math.min(...[solid, list, over(t.tool, '#ffffff')].map((b) => wcagContrast(unread, b))) }
}
