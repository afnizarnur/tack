export type Values = Record<string, string>

type Rule = { selector: string; media: string; body: string }

function rules(css: string, media = ''): Rule[] {
  const out: Rule[] = []
  let at = 0
  for (;;) {
    const open = css.indexOf('{', at)
    if (open < 0) return out
    const head = css.slice(at, open).trim()
    let depth = 1
    let end = open + 1
    while (depth > 0) {
      if (css[end] === '{') depth++
      if (css[end] === '}') depth--
      end++
    }
    const body = css.slice(open + 1, end - 1)
    if (head.startsWith('@')) out.push(...rules(body, `${media} ${head}`.trim()))
    else out.push({ selector: head, media, body })
    at = end
  }
}

function declarations(body: string): Values {
  const out: Values = {}
  for (const [, name, value] of body.matchAll(/(--tack-[\w-]+)\s*:\s*([^;]+);/g)) {
    out[name] = value.replace(/\s+/g, ' ').trim()
  }
  return out
}

export function valuesFor(css: string, theme: string, mode: 'light' | 'dark' = 'light'): Values {
  const out: Values = {}
  for (const own of [false, true]) {
    for (const { selector, media, body } of rules(css.replace(/\/\*[\s\S]*?\*\//g, ''))) {
      if (media.includes('@media')) continue
      const isTheme = selector === `:host([data-tack-theme="${theme}"])`
      const isMode = selector === `:host([data-tack-theme="${theme}"][data-tack-mode="${mode}"])`
      if (own ? isTheme || isMode : selector === ':host') Object.assign(out, declarations(body))
    }
  }
  return out
}

export function resolve(values: Values, value: string): string {
  let out = value
  for (let i = 0; i < 12 && out.includes('var('); i++) {
    out = out.replace(/var\((--tack-[\w-]+)\)/g, (_, name: string) => {
      if (values[name] === undefined) throw new Error(`unknown token ${name}`)
      return values[name]
    })
  }
  return out
}
