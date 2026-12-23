import tokens from '@tack/tokens/tokens.css?inline'
import derived from './derived.css?inline'
import components from './styles.css?inline'

export const css = [derived, tokens, components].join('\n')
