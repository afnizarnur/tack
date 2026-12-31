import tokens from '@tack/tokens/tokens.css?inline'
import choices from './choices.css?inline'
import derived from './derived.css?inline'
import focus from './focus.css?inline'
import motion from './motion.css?inline'
import panel from './panel.css?inline'
import components from './styles.css?inline'
import arcade from './themes/arcade.css?inline'
import aubergine from './themes/aubergine.css?inline'
import bubblegum from './themes/bubblegum.css?inline'
import clover from './themes/clover.css?inline'
import consoleTheme from './themes/console.css?inline'
import darkroom from './themes/darkroom.css?inline'
import ember from './themes/ember.css?inline'
import frost from './themes/frost.css?inline'
import iris from './themes/iris.css?inline'
import lantern from './themes/lantern.css?inline'
import linen from './themes/linen.css?inline'
import midnight from './themes/midnight.css?inline'
import nebula from './themes/nebula.css?inline'
import office from './themes/office.css?inline'
import oracle from './themes/oracle.css?inline'
import paper from './themes/paper.css?inline'
import sunset from './themes/sunset.css?inline'
import tack from './themes/tack.css?inline'
import taxi from './themes/taxi.css?inline'
import tide from './themes/tide.css?inline'
import tomato from './themes/tomato.css?inline'

const details = [
  arcade,
  aubergine,
  bubblegum,
  clover,
  consoleTheme,
  darkroom,
  ember,
  frost,
  iris,
  lantern,
  linen,
  midnight,
  nebula,
  office,
  oracle,
  paper,
  sunset,
  tack,
  taxi,
  tide,
  tomato,
]

export const css = [derived, tokens, motion, components, choices, ...details, panel, focus].join(
  '\n',
)
