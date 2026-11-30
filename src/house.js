import { Body, Box, Cylinder, Vec3 } from 'cannon-es'
import * as THREE from 'three'
import { CONFIG } from './config.js'
import { terrainHeight } from './terrain.js'

const bulbGeometry = new THREE.SphereGeometry(0.09, 18, 14)
const socketGeometry = new THREE.CylinderGeometry(0.026, 0.032, 0.055, 8)

export function createHouse(scene, physics) {
  const cfg = CONFIG.house
  const group = new THREE.Group()
  const ground = terrainHeight(cfg.x, cfg.z)
  group.position.set(cfg.x, ground - 0.08, cfg.z)
  group.rotation.y = cfg.yaw
  scene.add(group)

  const stone = new THREE.MeshStandardMaterial({
    map: createStoneTexture(),
    color: cfg.stone,
    roughness: 0.92,
    metalness: 0,
  })
  const trim = new THREE.MeshStandardMaterial({ color: cfg.trim, roughness: 0.84 })
  const wood = new THREE.MeshStandardMaterial({ color: cfg.wood, roughness: 0.78 })
  const snow = new THREE.MeshStandardMaterial({ color: cfg.snow, roughness: 0.9 })
  const panes = new THREE.MeshStandardMaterial({
    color: '#243044',
    emissive: '#000000',
    emissiveIntensity: 0,
    roughness: 0.25,
    toneMapped: false,
  })
  const bulbs = new THREE.MeshStandardMaterial({
    color: '#d9d3c8',
    emissive: '#000000',
    emissiveIntensity: 0,
    roughness: 0.18,
    toneMapped: false,
  })
  const cable = new THREE.MeshStandardMaterial({ color: '#241c18', roughness: 0.86 })

  addWalls(group, cfg, stone)
  addRoof(group, cfg, wood, snow, stone)
  addPorch(group, cfg, wood, snow, stone)
  addDoor(group, cfg, wood, trim, panes)
  addWindows(group, cfg, trim, panes)
  const bulbLights = addLights(group, cfg, cable, bulbs)
  const interior = new THREE.PointLight(cfg.windowGlow, 0, 7.5, 2)
  interior.position.set(0, 1.45, 0.2)
  group.add(interior)

  addBody(physics, cfg, ground)

  setMode(CONFIG.lighting.defaultMode)

  return {
    colliders: footprint(cfg, ground),
    setMode,
  }

  function setMode(id) {
    const lights = CONFIG.house.lights[id] || { windows: false, bulbs: false }
    const house = CONFIG.house
    panes.color.set(lights.windows ? '#ffe6c2' : '#243044')
    panes.emissive.set(lights.windows ? house.windowGlow : '#000000')
    panes.emissiveIntensity = lights.windows ? house.windowIntensity : 0
    bulbs.color.set(lights.bulbs ? '#fff6e8' : '#d9d3c8')
    bulbs.emissive.set(lights.bulbs ? house.bulbGlow : '#000000')
    bulbs.emissiveIntensity = lights.bulbs ? house.bulbIntensity : 0
    interior.color.set(house.windowGlow)
    interior.intensity = lights.windows ? house.interiorLight : 0
    for (let i = 0; i < bulbLights.length; i += 1) {
      bulbLights[i].color.set(house.bulbGlow)
      bulbLights[i].intensity = lights.bulbs ? house.bulbLight : 0
    }
  }
}

function addWalls(group, cfg, stone) {
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width, cfg.wallHeight, cfg.depth),
    stone,
  )
  walls.position.y = cfg.wallHeight / 2
  walls.castShadow = true
  walls.receiveShadow = true
  group.add(walls)
}

function addRoof(group, cfg, wood, snow, stone) {
  const run = cfg.depth / 2 + 0.55
  const rise = cfg.roofRise
  const slopeLen = Math.hypot(run, rise) + 0.25
  const angle = Math.atan2(rise, run)
  const roofGeo = new THREE.BoxGeometry(cfg.width + 0.9, 0.14, slopeLen)
  const snowGeo = new THREE.BoxGeometry(cfg.width + 1.15, 0.1, slopeLen + 0.12)

  for (const sign of [1, -1]) {
    const roof = new THREE.Mesh(roofGeo, wood)
    roof.castShadow = true
    roof.receiveShadow = true
    roof.rotation.x = sign * angle
    roof.position.set(0, cfg.wallHeight + rise / 2, sign * run / 2)
    const cap = new THREE.Mesh(snowGeo, snow)
    cap.castShadow = true
    cap.receiveShadow = true
    cap.position.y = 0.14
    roof.add(cap)
    group.add(roof)
  }

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(cfg.width + 1.05, 0.16, 0.34), snow)
  ridge.position.set(0, cfg.wallHeight + rise + 0.02, 0)
  ridge.castShadow = true
  group.add(ridge)

  const shape = new THREE.Shape()
  shape.moveTo(-cfg.depth / 2, 0)
  shape.lineTo(0, rise)
  shape.lineTo(cfg.depth / 2, 0)
  const gableGeo = new THREE.ShapeGeometry(shape)
  for (const sign of [1, -1]) {
    const gable = new THREE.Mesh(gableGeo, stone)
    gable.rotation.y = sign * Math.PI / 2
    gable.position.set(sign * (cfg.width / 2 - 0.02), cfg.wallHeight, 0)
    gable.castShadow = true
    group.add(gable)
  }

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.7, 0.58), stone)
  chimney.position.set(-cfg.width * 0.3, cfg.wallHeight + rise * 0.95, 0.85)
  chimney.castShadow = true
  chimney.receiveShadow = true
  const chimneySnow = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.12, 0.74), snow)
  chimneySnow.position.y = 0.8
  chimney.add(chimneySnow)
  group.add(chimney)
}

function addPorch(group, cfg, wood, snow, stone) {
  const front = cfg.depth / 2
  const postGeo = new THREE.CapsuleGeometry(0.085, 1.55, 4, 8)
  for (const sign of [1, -1]) {
    const post = new THREE.Mesh(postGeo, wood)
    post.position.set(sign * (cfg.width / 2 - 0.42), 0.95, front + cfg.porchDepth - 0.16)
    post.castShadow = true
    group.add(post)
  }

  const beam = new THREE.Mesh(new THREE.BoxGeometry(cfg.width + 0.15, 0.14, 0.16), wood)
  beam.position.set(0, 1.82, front + cfg.porchDepth - 0.16)
  beam.castShadow = true
  group.add(beam)

  const porchRoof = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width + 0.45, 0.1, cfg.porchDepth + 0.35),
    wood,
  )
  porchRoof.position.set(0, 1.96, front + cfg.porchDepth / 2 - 0.05)
  porchRoof.castShadow = true
  porchRoof.receiveShadow = true
  const porchSnow = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width + 0.7, 0.1, cfg.porchDepth + 0.5),
    snow,
  )
  porchSnow.position.y = 0.1
  porchSnow.castShadow = true
  porchRoof.add(porchSnow)
  group.add(porchRoof)

  for (let i = 0; i < 3; i += 1) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.25 + i * 0.22, 0.12, 0.36), stone)
    step.position.set(0, 0.06 + i * 0.12, front + 0.28 + i * 0.34)
    step.castShadow = true
    step.receiveShadow = true
    group.add(step)
  }
}

function addDoor(group, cfg, wood, trim, panes) {
  const front = cfg.depth / 2 + 0.04
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.7, 0.08), wood)
  door.position.set(0, 0.9, front)
  door.castShadow = true
  group.add(door)

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.04), trim)
  frame.position.set(0, 1.28, front + 0.05)
  const pane = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.03), panes)
  pane.position.z = 0.02
  frame.add(pane)
  group.add(frame)

  const wreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.055, 8, 18),
    new THREE.MeshStandardMaterial({ color: '#2f6b45', roughness: 0.8 }),
  )
  wreath.position.set(0.72, 1.72, front + 0.02)
  group.add(wreath)
  const bow = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#9d3030', roughness: 0.6 }),
  )
  bow.position.set(0.72, 1.5, front + 0.06)
  group.add(bow)
}

function addWindows(group, cfg, trim, panes) {
  const front = cfg.depth / 2 + 0.05
  addWindow(group, -1.35, 1.35, front, 0.78, 0.95, 0, trim, panes)
  addWindow(group, 1.35, 1.35, front, 0.78, 0.95, 0, trim, panes)
  addWindow(group, cfg.width / 2 + 0.04, 1.4, 0.15, 0.7, 0.82, Math.PI / 2, trim, panes)
  addWindow(group, -cfg.width / 2 - 0.04, 1.4, -0.2, 0.7, 0.82, -Math.PI / 2, trim, panes)
  addWindow(group, cfg.width / 2 + 0.03, cfg.wallHeight + cfg.roofRise * 0.38, 0, 0.48, 0.48, Math.PI / 2, trim, panes)
  addWindow(group, -cfg.width / 2 - 0.03, cfg.wallHeight + cfg.roofRise * 0.38, 0, 0.48, 0.48, -Math.PI / 2, trim, panes)
}

function addWindow(group, x, y, z, w, h, rotY, trim, panes) {
  const frame = new THREE.Group()
  frame.position.set(x, y, z)
  frame.rotation.y = rotY
  const border = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), trim)
  border.castShadow = true
  const pane = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, h * 0.76, 0.035), panes)
  pane.position.z = 0.025
  frame.add(border, pane)
  group.add(frame)
}

function addLights(group, cfg, cable, bulbs) {
  const front = cfg.depth / 2
  const eaveY = cfg.wallHeight - 0.05
  const hx = cfg.width / 2 - 0.15
  const porchZ = front + cfg.porchDepth - 0.16
  const strings = [
    sagLine(new THREE.Vector3(-hx, eaveY, front + 0.15), new THREE.Vector3(hx, eaveY, front + 0.15), 0.22),
    sagLine(new THREE.Vector3(-hx + 0.2, 1.78, porchZ), new THREE.Vector3(hx - 0.2, 1.78, porchZ), 0.16),
    sagLine(new THREE.Vector3(-hx, eaveY, front + 0.15), new THREE.Vector3(-hx + 0.25, 1.78, porchZ), 0.08),
    sagLine(new THREE.Vector3(hx, eaveY, front + 0.15), new THREE.Vector3(hx - 0.25, 1.78, porchZ), 0.08),
  ]
  const lights = []
  for (let s = 0; s < strings.length; s += 1) {
    const curve = new THREE.CatmullRomCurve3(strings[s])
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.016, 6, false), cable)
    tube.castShadow = true
    group.add(tube)
    const count = Math.max(2, Math.round(curve.getLength() / 0.42))
    for (let i = 0; i <= count; i += 1) {
      const point = curve.getPointAt(i / count)
      const bulb = new THREE.Mesh(bulbGeometry, bulbs)
      bulb.position.copy(point)
      bulb.castShadow = true
      const socket = new THREE.Mesh(socketGeometry, cable)
      socket.position.set(point.x, point.y + 0.05, point.z)
      group.add(bulb, socket)
    }
    if (s > 1) continue
    const glow = new THREE.PointLight(cfg.bulbGlow, 0, 7, 2)
    glow.position.copy(curve.getPointAt(0.5))
    glow.position.y -= 0.45
    group.add(glow)
    lights.push(glow)
  }
  return lights
}

function sagLine(from, to, sag) {
  const points = []
  const steps = 6
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const point = new THREE.Vector3().lerpVectors(from, to, t)
    point.y -= Math.sin(t * Math.PI) * sag
    points.push(point)
  }
  return points
}

function addBody(physics, cfg, ground) {
  const body = new Body({ mass: 0, material: physics.materials.wood })
  body.addShape(
    new Box(new Vec3(cfg.width / 2, cfg.wallHeight / 2, cfg.depth / 2)),
    new Vec3(0, cfg.wallHeight / 2 - 0.08, 0),
  )
  place(body, cfg, ground)
  physics.world.addBody(body)

  const front = cfg.depth / 2 + cfg.porchDepth - 0.16
  for (const sign of [1, -1]) {
    const post = new Body({ mass: 0, material: physics.materials.wood })
    post.addShape(new Cylinder(0.09, 0.09, 1.9, 8))
    place(post, cfg, ground)
    const local = rotate(cfg.yaw, sign * (cfg.width / 2 - 0.42), front)
    post.position.x += local.x
    post.position.z += local.z
    post.position.y += 0.95
    physics.world.addBody(post)
  }
}

function footprint(cfg, ground) {
  const hx = cfg.width / 2
  const front = cfg.depth / 2
  const back = -cfg.depth / 2
  const y = ground + 1.05
  const corners = [
    [-hx, back],
    [hx, back],
    [hx, front],
    [-hx, front],
  ].map(([x, z]) => rotate(cfg.yaw, x, z))
  const segments = []
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i]
    const b = corners[(i + 1) % corners.length]
    segments.push({
      ax: cfg.x + a.x,
      ay: y,
      az: cfg.z + a.z,
      bx: cfg.x + b.x,
      by: y,
      bz: cfg.z + b.z,
      radius: 0.3,
    })
  }
  return segments
}

function place(body, cfg, ground) {
  body.position.set(cfg.x, ground - 0.08, cfg.z)
  if (cfg.yaw !== 0) body.quaternion.setFromAxisAngle(new Vec3(0, 1, 0), cfg.yaw)
}

function rotate(yaw, x, z) {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return { x: x * cos + z * sin, z: -x * sin + z * cos }
}

function createStoneTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  context.fillStyle = '#8a8176'
  context.fillRect(0, 0, size, size)
  for (let i = 0; i < 110; i += 1) {
    const shade = 78 + Math.random() * 78
    context.fillStyle = `rgb(${shade}, ${shade - 6}, ${shade - 14})`
    const x = Math.random() * size
    const y = Math.random() * size
    context.fillRect(x, y, 8 + Math.random() * 20, 6 + Math.random() * 12)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(2.2, 1.5)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
