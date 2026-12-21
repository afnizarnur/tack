import { Component, type FunctionComponent, h } from 'preact'

function shallowEqual(a: object, b: object): boolean {
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.is(left[key], right[key]))
  )
}

export function memo<P extends object>(render: FunctionComponent<P>) {
  return class Memo extends Component<P> {
    shouldComponentUpdate(next: P): boolean {
      return !shallowEqual(this.props, next)
    }

    render() {
      return h(render, this.props)
    }
  }
}
