import { readFileSync, writeFileSync } from 'node:fs'
import { themes, build, over } from './themes.mjs'
import { X, people } from './parts.mjs'
import { restyle } from './pins.mjs'
let base = readFileSync('base.css', 'utf8').replace(/@media \(prefers-color-scheme: dark\) \{[\s\S]*?\n\}\n/, '')
base += `
:host{--tack-card-fill:var(--tack-surface);--tack-blur:0px;--tack-radius-round:999px;--tack-font-body:var(--tack-font);--tack-font-title:var(--tack-font);--tack-font-meta:var(--tack-font);--tack-body-size:13px}
.card,.bar{backdrop-filter:blur(var(--tack-blur)) saturate(1.4)}
.card{background:var(--tack-card-fill);background-clip:border-box;border:0;animation:none!important}
.bar,.bubble,.list{animation:none!important}
.list{color:var(--tack-text-1);background:var(--tack-card-fill);background-clip:border-box;border:0;max-height:calc(100% - 32px)}
.list-title{font-family:var(--tack-font-title)}
.list .row-comment{font-family:var(--tack-font-body)}
.avatar.agent,.avatar.count{--pr:var(--tack-agent)}
@media(max-width:860px){.list{top:auto!important;bottom:72px!important;left:0!important;right:0!important;margin:auto;height:auto!important;max-height:none!important;width:min(340px,calc(100% - 16px))}}
.bar,.bar button,.send,.chip{border-radius:var(--tack-radius-round)}
.comment-body,.reply-field{font-family:var(--tack-font-body)!important;font-size:var(--tack-body-size)!important}
.card-head .title{font-family:var(--tack-font-title)}
.meta{font-family:var(--tack-font-meta)}
`
const SAY = {"iris":"Lavender-toned teardrop pins","lantern":"Teardrop pins with a night-blue rim, thin yellow outlines","tide":"Rounded tile pins, sidebar rows as smoky panels","taxi":"Tag pins, yellow headers with a black rule","paper":"Teardrop pins pressed like wax seals","broadsheet":"Square tag pins, a newspaper column for the sidebar","linen":"Muted speech-bubble pins, sidebar rows as soft cards","oracle":"Small dark tag pins, a toolbar of joined cells","office":"Speech-bubble pins, a blue bar on the open row","grove":"Leaf pins and avatars","console":"Bright tag pins with dark initials","midnight":"Glossy tile pins","lichen":"Tag pins with a shaded edge","darkroom":"Bright teardrops with a black outline","nebula":"Glowing teardrop pins","ember":"Teardrops with a hot orange rim","aubergine":"Tile pins, a full purple sidebar","tomato":"Speech-bubble pins, a red sidebar header","frost":"Glossy teardrop pins, glass sidebar","sunset":"Teardrops with a yellow rim, smoky sidebar rows","bubblegum":"Sticker pins with a white border","arcade":"Game-tile pins, separate chunky toolbar buttons","poster":"Square tags with a white border, neon sidebar header"}
let fails = 0
const data = themes.map((t) => {
  const b = build(t)
  const p = people(t, over(t.s, '#ffffff'))
  b.pairs.initials = p.low
  b.css += p.css + (X[t.id]?.css ?? '')
  const r = restyle(t, b.css)
  b.css = r.css
  b.pairs['pin initials'] = r.low
  if (r.dot < 3) console.log('   unread dot low', t.name, r.dot.toFixed(2))
  const low = Object.entries(b.pairs).filter(([, r]) => r < 4.5)
  fails += low.length
  console.log(t.name.padEnd(11), Object.entries(b.pairs).map(([k, r]) => `${k} ${r.toFixed(1)}`).join('  '), low.length ? '  <-- FAIL' : '')
  return { id: t.id, name: t.name, note: t.note, say: SAY[t.id] ?? 'Teardrop pins, dark pill toolbar, floating sidebar', group: t.group, dark: !!t.dark, css: b.css, path: r.path, sw: b.sw }
})
console.log('failing pairs:', fails)
const page = readFileSync('page.html', 'utf8').replace('/*BASE*/""', () => JSON.stringify(base)).replace('/*DATA*/[]', () => JSON.stringify(data))
writeFileSync('index.html', page)
