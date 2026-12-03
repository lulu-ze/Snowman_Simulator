import { Body, Cylinder } from 'cannon-es'
import * as THREE from 'three'
import { CONFIG } from './config.js'
import { terrainHeight } from './terrain.js'

const bulbGeometry = new THREE.SphereGeometry(0.09, 14, 12)
const puffGeometry = new THREE.SphereGeometry(0.16, 12, 10)
const baubleGeometry = new THREE.SphereGeometry(0.09, 14, 12)

export function createTree(scene, physics) {
  const cfg = CONFIG.tree
  const ground = terrainHeight(cfg.x, cfg.z)
  const group = new THREE.Group()
  group.position.set(cfg.x, ground - 0.04, cfg.z)
  scene.add(group)

  const foliage = new THREE.MeshStandardMaterial({ color: cfg.foliage, roughness: 0.86 })
  const foliageLight = new THREE.MeshStandardMaterial({ color: cfg.foliageLight, roughness: 0.84 })
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: cfg.trunk, roughness: 0.8 })
  const snow = new THREE.MeshStandardMaterial({ color: cfg.snow, roughness: 0.92 })
  const bulbs = new THREE.MeshStandardMaterial({
    color: '#d9d3c8',
    emissive: '#000000',
    emissiveIntensity: 0,
    roughness: 0.2,
    toneMapped: false,
  })
  const cable = new THREE.MeshStandardMaterial({ color: '#241c18', roughness: 0.86 })
  const starMaterial = new THREE.MeshStandardMaterial({
    color: cfg.star,
    emissive: '#000000',
    emissiveIntensity: 0,
    roughness: 0.38,
    metalness: 0.12,
    toneMapped: false,
  })

  addTrunk(group, trunkMaterial)
  const tiers = addTiers(group, cfg, foliage, foliageLight, snow)
  addBaubles(group, cfg, tiers)
  const glow = addGarland(group, cfg, tiers, cable, bulbs)
  addStar(group, cfg.height - 0.18, starMaterial)

  addBody(physics, cfg, ground)
  setMode(CONFIG.lighting.defaultMode)

  return {
    colliders: [{
      ax: cfg.x,
      ay: ground + 0.4,
      az: cfg.z,
      bx: cfg.x,
      by: ground + cfg.height * 0.72,
      bz: cfg.z,
      radius: 0.95,
    }],
    setMode,
  }

  function setMode(id) {
    const on = Boolean(CONFIG.house.lights[id]?.bulbs)
    bulbs.color.set(on ? '#fff6e8' : '#d9d3c8')
    bulbs.emissive.set(on ? cfg.bulbGlow : '#000000')
    bulbs.emissiveIntensity = on ? cfg.bulbIntensity : 0
    starMaterial.emissive.set(on ? cfg.star : '#000000')
    starMaterial.emissiveIntensity = on ? 1.4 : 0
    glow.color.set(cfg.bulbGlow)
    glow.intensity = on ? cfg.light : 0
  }
}

function addTrunk(group, material) {
  const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.55, 4, 10), material)
  trunk.position.y = 0.42
  trunk.castShadow = true
  group.add(trunk)
}

function addTiers(group, cfg, foliage, foliageLight, snow) {
  const tiers = [
    { y: cfg.height * 0.28, radius: 1.42, height: cfg.height * 0.4 },
    { y: cfg.height * 0.5, radius: 1.08, height: cfg.height * 0.34 },
    { y: cfg.height * 0.7, radius: 0.74, height: cfg.height * 0.28 },
    { y: cfg.height * 0.86, radius: 0.4, height: cfg.height * 0.2 },
  ]
  for (let i = 0; i < tiers.length; i += 1) {
    const tier = tiers[i]
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(tier.radius, tier.height, 22),
      i % 2 === 0 ? foliage : foliageLight,
    )
    cone.position.y = tier.y
    cone.castShadow = true
    cone.receiveShadow = true
    group.add(cone)
    addSnow(group, tier, snow)
  }
  return tiers
}

function addSnow(group, tier, material) {
  const count = tier.radius > 1 ? 8 : 6
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + 0.4
    const puff = new THREE.Mesh(puffGeometry, material)
    const reach = tier.radius * 0.78
    puff.position.set(
      Math.cos(angle) * reach,
      tier.y - tier.height * 0.22,
      Math.sin(angle) * reach,
    )
    puff.scale.set(1.15, 0.62, 1.15)
    puff.castShadow = true
    puff.receiveShadow = true
    group.add(puff)
  }
}

function addBaubles(group, cfg, tiers) {
  const materials = cfg.baubles.map((color) => new THREE.MeshStandardMaterial({
    color,
    roughness: 0.42,
    metalness: 0.08,
  }))
  let ornament = 0
  for (let t = 0; t < tiers.length - 1; t += 1) {
    const tier = tiers[t]
    const count = 4 + t
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + t * 0.7
      const bauble = new THREE.Mesh(baubleGeometry, materials[ornament % materials.length])
      const reach = tier.radius * 0.62
      bauble.position.set(
        Math.cos(angle) * reach,
        tier.y - tier.height * 0.08,
        Math.sin(angle) * reach,
      )
      bauble.castShadow = true
      group.add(bauble)
      ornament += 1
    }
  }
}

function addGarland(group, cfg, tiers, cable, bulbs) {
  const points = []
  const count = 34
  for (let i = 0; i <= count; i += 1) {
    const t = i / count
    const y = cfg.height * 0.16 + t * cfg.height * 0.68
    const radius = THREE.MathUtils.lerp(tiers[0].radius * 0.78, tiers[3].radius * 0.7, t)
    const angle = t * Math.PI * 2 * 3.25
    points.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius))
  }
  const curve = new THREE.CatmullRomCurve3(points)
  const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.012, 5, false), cable)
  wire.castShadow = true
  group.add(wire)
  const step = Math.max(1, Math.round(count / 26))
  for (let i = 0; i <= count; i += step) {
    const bulb = new THREE.Mesh(bulbGeometry, bulbs)
    bulb.position.copy(points[i])
    bulb.castShadow = true
    group.add(bulb)
  }
  const glow = new THREE.PointLight(cfg.bulbGlow, 0, 8, 2)
  glow.position.y = cfg.height * 0.48
  group.add(glow)
  return glow
}

function addStar(group, y, material) {
  const star = new THREE.Group()
  star.position.y = y
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), material)
  core.castShadow = true
  star.add(core)
  const pointGeo = new THREE.CapsuleGeometry(0.04, 0.18, 3, 8)
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / 5
    const point = new THREE.Mesh(pointGeo, material)
    point.position.set(Math.cos(angle) * 0.16, Math.sin(angle) * 0.16, 0)
    point.rotation.z = angle - Math.PI / 2
    point.castShadow = true
    star.add(point)
  }
  group.add(star)
}

function addBody(physics, cfg, ground) {
  const body = new Body({ mass: 0, material: physics.materials.wood })
  body.addShape(new Cylinder(0.85, 0.85, cfg.height * 0.7, 10))
  body.position.set(cfg.x, ground + cfg.height * 0.32, cfg.z)
  physics.world.addBody(body)
}
