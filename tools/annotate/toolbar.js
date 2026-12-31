import { Agentation } from 'agentation'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'

const host = document.createElement('div')
document.body.append(host)
createRoot(host).render(createElement(Agentation, { appName: 'Tack' }))
