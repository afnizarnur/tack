import { options, type VNode } from 'preact'
import { report } from '../sync'

type Handler = (this: unknown, ...args: unknown[]) => unknown

const guarded = new WeakMap<Handler, Handler>()

function guard(handler: Handler): Handler {
  let wrapper = guarded.get(handler)
  if (!wrapper) {
    wrapper = function (this: unknown, ...args: unknown[]) {
      try {
        const result = handler.apply(this, args)
        if (result instanceof Promise) result.catch(report)
        return result
      } catch (e) {
        report(e)
        return undefined
      }
    }
    guarded.set(handler, wrapper)
    guarded.set(wrapper, wrapper)
  }
  return wrapper
}

let installed = false

export function guardHandlers(): void {
  if (installed) return
  installed = true
  const previous = options.vnode
  options.vnode = (vnode: VNode) => {
    const props = vnode.props as Record<string, unknown> | null
    if (typeof vnode.type === 'string' && props) {
      for (const key in props) {
        const value = props[key]
        if (key.startsWith('on') && typeof value === 'function')
          props[key] = guard(value as Handler)
      }
    }
    previous?.(vnode)
  }
}
