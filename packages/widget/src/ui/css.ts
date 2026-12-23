import tokens from '@tack/tokens/tokens.css?inline'
import choices from './choices.css?inline'
import derived from './derived.css?inline'
import components from './styles.css?inline'

export const css = [derived, tokens, components, choices].join('\n')
