import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const LIGHT = [-3.6, 5, 8]
const SHADOW = { passes: 160, spread: 2.3, height: 10, strength: 0.62 }
const WALL = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)

// Points of the outline from the tip up: [radius, height, corner radius].
const NEEDLE = [
  [0, 0],
  [0.055, 0.4, 0.2],
  [0.055, 1.25],
]
const BODY = [
  [0, 1.05],
  [0.66, 1.05, 0.07],
  [0.66, 1.24, 0.09],
  [0.36, 1.34, 0.12],
  [0.3, 1.75, 0.4],
  [0.4, 2.2, 0.12],
  [0.68, 2.3, 0.09],
  [0.68, 2.56, 0.12],
  [0, 2.62],
]

const point = ([x, y]) => new THREE.Vector2(x, y)

function rounded(points, steps = 10) {
  return points.flatMap((at, i) => {
    const corner = point(at)
    const radius = at[2]
    if (!radius || i === 0 || i === points.length - 1) return [corner]
    const [before, after] = [points[i - 1], points[i + 1]].map((next) => {
      const way = point(next).sub(corner)
      return corner.clone().add(way.setLength(Math.min(radius, way.length() / 2)))
    })
    return new THREE.QuadraticBezierCurve(before, corner, after).getPoints(steps)
  })
}

const turned = (points, material) =>
  new THREE.Mesh(new THREE.LatheGeometry(rounded(points), 128), material)

function makePin(color) {
  const steel = new THREE.MeshStandardMaterial({ color: '#c9ccd2', metalness: 1, roughness: 0.22 })
  const plastic = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.42,
    clearcoat: 0.55,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.5,
  })
  const pin = new THREE.Group()
  pin.add(turned(NEEDLE, steel), turned(BODY, plastic))
  pin.traverse((part) => {
    if (!part.isMesh) return
    part.castShadow = true
    part.material.side = THREE.DoubleSide
  })
  return pin
}

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
})
renderer.toneMapping = THREE.NeutralToneMapping
renderer.shadowMap.enabled = true
const room = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture

// Many faint shadows from slightly different places add up to one soft one.
function drawShadow(pin, camera, canvas) {
  const parts = []
  pin.traverse((part) => part.isMesh && parts.push([part, part.material]))
  for (const [part] of parts) {
    part.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  }
  const page = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.ShadowMaterial({ opacity: 1 }),
  )
  page.receiveShadow = true
  const light = new THREE.DirectionalLight('#fff', 1)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  light.shadow.bias = -0.001
  Object.assign(light.shadow.camera, { left: -5, right: 5, bottom: -5, top: 5, far: 30 })
  const scene = new THREE.Scene()
  scene.add(page, pin, light, light.target)

  canvas.globalCompositeOperation = 'lighter'
  canvas.globalAlpha = SHADOW.strength / SHADOW.passes
  for (let i = 0; i < SHADOW.passes; i++) {
    const angle = i * 2.39996
    const reach = Math.sqrt((i + 0.5) / SHADOW.passes) * SHADOW.spread
    light.position.set(
      LIGHT[0] + reach * Math.cos(angle),
      LIGHT[1] + reach * Math.sin(angle),
      SHADOW.height,
    )
    renderer.render(scene, camera)
    canvas.drawImage(renderer.domElement, 0, 0)
  }
  canvas.globalAlpha = 1
  canvas.globalCompositeOperation = 'source-over'
  for (const [part, material] of parts) part.material = material
}

/**
 * `lean` is where the head points, from the tip. `sunk` is how much of the needle is in the wall.
 * `only` draws the pin or its shadow alone, both in the same place, so the page can move them apart.
 */
window.drawPin = ({ color, lean, size, sunk = 0, only, type }) => {
  renderer.setSize(size, size, false)
  const pin = new THREE.Group()
  const model = makePin(color)
  model.position.y = -sunk
  pin.add(model)
  pin.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(...lean).normalize(),
  )
  const box = new THREE.Box3().setFromObject(pin, true)
  const middle = box.getCenter(new THREE.Vector3())
  const { x, y } = box.getSize(new THREE.Vector3())
  let half = (Math.max(x, y) / 2) * 1.06
  if (only) {
    half *= 1.7
    middle.x += 0.4
    middle.y -= 0.45
  }
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 50)
  camera.position.set(middle.x, middle.y, 20)

  const out = Object.assign(document.createElement('canvas'), { width: size, height: size })
  const canvas = out.getContext('2d')
  if (only === 'shadow') {
    drawShadow(pin, camera, canvas)
    return out.toDataURL(type, 0.9)
  }

  const light = new THREE.DirectionalLight('#fff', 1.9)
  light.position.set(...LIGHT)
  const scene = new THREE.Scene()
  scene.environment = room
  scene.environmentIntensity = 0.6
  scene.add(pin, light, light.target)
  renderer.clippingPlanes = only ? [WALL] : []
  renderer.render(scene, camera)
  renderer.clippingPlanes = []
  canvas.drawImage(renderer.domElement, 0, 0)
  return out.toDataURL(type, 0.9)
}
