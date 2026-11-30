import { Body, Sphere, Vec3 } from 'cannon-es'
import * as THREE from 'three'
import { CONFIG } from './config.js'
import { rollSpeedScale, slopeAlong } from './player.js'
import { terrainHeight } from './terrain.js'

const followForce = new Vec3()
const followPoint = new Vec3()

export function createSnowballs({
  scene,
  physics,
  camera,
  domElement,
  ground,
  colliders,
  getPlayer,
  isBlocked,
  showBallMenu,
  closeBallMenu,
}) {
  const list = []
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const geometry = new THREE.SphereGeometry(1, CONFIG.snowball.segments, CONFIG.snowball.segments)
  const material = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.snowball,
    roughness: CONFIG.snowball.roughness,
    metalness: CONFIG.snowball.metalness,
  })
  const outlineMaterial = new THREE.MeshBasicMaterial({
    color: CONFIG.snowball.outlineColor,
    side: THREE.BackSide,
  })

  let dragging = false
  let active = null
  let held = null
  let nextFigure = 1
  let lastPointer = 0
  let lastMoveAt = 0
  let lastGround = null
  let cursorX = 0
  let cursorY = 0
  const holdPoint = new THREE.Vector3()

  function massForRadius(radius) {
    return CONFIG.snowball.density * (4 / 3) * Math.PI * radius * radius * radius
  }

  function setRadius(ball, radius) {
    const shape = ball.body.shapes[0]
    ball.radius = radius
    ball.mesh.scale.setScalar(radius)
    shape.radius = radius
    ball.body.mass = massForRadius(radius)
    ball.body.updateBoundingRadius()
    ball.body.updateMassProperties()
    const lift = terrainHeight(ball.body.position.x, ball.body.position.z) + radius
    if (ball.body.position.y < lift) ball.body.position.y = lift
    ball.body.wakeUp()
  }

  function canGrow(ball, radius) {
    const padding = CONFIG.snowball.growPadding
    for (let i = 0; i < list.length; i += 1) {
      const other = list[i]
      if (other === ball) continue
      const dx = other.body.position.x - ball.body.position.x
      const dy = other.body.position.y - ball.body.position.y
      const dz = other.body.position.z - ball.body.position.z
      if (Math.hypot(dx, dy, dz) < radius + other.radius + padding) return false
    }
    return true
  }

  function grow(ball, traveled, dt) {
    const cfg = CONFIG.snowball
    if (ball.radius >= cfg.maxRadius - 1e-4) return
    const step = Math.min(traveled * cfg.growthPerMeter, cfg.maxGrowthPerSecond * dt)
    const proposed = Math.min(cfg.maxRadius, ball.radius + step)
    if (proposed <= ball.radius || !canGrow(ball, proposed)) return
    setRadius(ball, proposed)
  }

  function spawn(x, z) {
    if (list.length >= CONFIG.snowball.maxCount) return null
    const radius = CONFIG.snowball.minRadius
    const body = new Body({
      mass: massForRadius(radius),
      material: physics.materials.ball,
      linearDamping: CONFIG.snowball.linearDamping,
      angularDamping: CONFIG.snowball.angularDamping,
      allowSleep: true,
      sleepSpeedLimit: CONFIG.snowball.sleepSpeedLimit,
      sleepTimeLimit: CONFIG.snowball.sleepTimeLimit,
    })
    body.addShape(new Sphere(radius))
    body.position.set(x, terrainHeight(x, z) + radius, z)
    physics.world.addBody(body)

    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.scale.setScalar(radius)
    const outline = new THREE.Mesh(geometry, outlineMaterial)
    outline.scale.setScalar(CONFIG.snowball.outlineScale)
    outline.visible = false
    outline.raycast = () => {}
    mesh.add(outline)
    scene.add(mesh)

    const ball = {
      body,
      mesh,
      outline,
      radius,
      held: false,
      fixed: false,
      dying: null,
      figure: null,
      lift: null,
    }
    mesh.userData.ball = ball
    list.push(ball)
    return ball
  }

  function spotClear(x, z, radius) {
    const y = terrainHeight(x, z) + radius
    return !overlapsPlayer(x, y, z, radius) && !overlapsBalls(x, y, z, radius) && !overlapsFence(x, y, z, radius)
  }

  function overlapsBalls(x, y, z, radius) {
    const padding = CONFIG.snowball.growPadding
    for (let i = 0; i < list.length; i += 1) {
      const other = list[i]
      const dx = other.body.position.x - x
      const dy = other.body.position.y - y
      const dz = other.body.position.z - z
      if (Math.hypot(dx, dy, dz) < radius + other.radius + padding) return true
    }
    return false
  }

  function overlapsPlayer(x, y, z, radius) {
    const player = getPlayer()
    const cfg = CONFIG.player
    const closestY = clamp(y, player.y + cfg.radius, player.y + cfg.height - cfg.radius)
    return Math.hypot(x - player.x, y - closestY, z - player.z) < radius + cfg.radius + CONFIG.snowball.growPadding
  }

  function overlapsFence(x, y, z, radius) {
    const padding = CONFIG.snowball.growPadding
    for (let i = 0; i < colliders.length; i += 1) {
      const segment = colliders[i]
      if (pointSegmentDistance(x, y, z, segment) < radius + segment.radius + padding) return true
    }
    return false
  }

  function aim(event) {
    cursorX = event.clientX
    cursorY = event.clientY
    const rect = domElement.getBoundingClientRect()
    pointer.x = ((cursorX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((cursorY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
  }

  function heldUnderCursor() {
    if (!held) return null
    return raycaster.intersectObject(held.mesh, false)[0] ? held : null
  }

  function pickBall() {
    const meshes = []
    for (let i = 0; i < list.length; i += 1) {
      const ball = list[i]
      if (ball.held || ball.dying) continue
      meshes.push(ball.mesh)
    }
    if (!meshes.length) return null
    const hit = raycaster.intersectObjects(meshes, false)[0]
    return hit ? hit.object.userData.ball : null
  }

  function onPointerDown(event) {
    if (event.button !== 0 || isBlocked()) return
    aim(event)
    if (held) {
      const spot = groundPoint()
      if (spot) drop(held, spot.x, spot.z)
      return
    }
    const groundHit = raycaster.intersectObject(ground, false)[0] ?? null
    const existing = pickBall()
    const ballDistance = existing ? raycaster.intersectObject(existing.mesh, false)[0]?.distance : undefined
    const ballInFront = Boolean(existing) && (ballDistance === undefined || !groundHit || ballDistance <= groundHit.distance)
    if (ballInFront && (existing.fixed || existing.dying)) return
    if (!ballInFront && !groundHit) return

    dragging = true
    const now = performance.now()
    lastPointer = now
    lastMoveAt = 0
    document.body.classList.add('rolling')
    if (ballInFront) {
      active = existing
      lastGround = { x: existing.body.position.x, z: existing.body.position.z }
      active.body.wakeUp()
      return
    }
    const placed = placement(groundHit.point.x, groundHit.point.z, CONFIG.snowball.minRadius)
    if (placed) {
      active = spawn(placed.x, placed.z)
      lastGround = placed
      return
    }
    active = null
    lastGround = { x: groundHit.point.x, z: groundHit.point.z }
  }

  function onPointerMove(event) {
    aim(event)
    if (!dragging) {
      setHover(pickBall())
      return
    }
    setHover(null)
    const hit = raycaster.intersectObject(ground, false)[0]
    if (!hit) return
    const x = hit.point.x
    const z = hit.point.z

    if (!active) {
      const placed = placement(x, z, CONFIG.snowball.minRadius)
      if (!placed) {
        lastGround = { x, z }
        return
      }
      active = spawn(placed.x, placed.z)
      lastGround = placed
      lastPointer = performance.now()
      return
    }

    const now = performance.now()
    const dt = Math.min(0.1, Math.max(0.001, (now - lastPointer) / 1000))
    const dx = x - lastGround.x
    const dz = z - lastGround.z
    const traveled = Math.hypot(dx, dz)
    lastGround = { x, z }
    lastPointer = now
    if (traveled > 0.004) lastMoveAt = now
    grow(active, traveled, dt)
  }

  function endDrag() {
    dragging = false
    active = null
    lastGround = null
    document.body.classList.remove('rolling')
  }

  function placement(x, z, radius) {
    if (spotClear(x, z, radius)) return { x, z }
    const y = terrainHeight(x, z) + radius
    if (!overlapsPlayer(x, y, z, radius)) return null
    const player = getPlayer()
    let dx = x - player.x
    let dz = z - player.z
    let len = Math.hypot(dx, dz)
    if (len < 1e-3) {
      dx = Math.sin(player.yaw)
      dz = Math.cos(player.yaw)
      len = 1
    }
    const reach = CONFIG.player.radius + radius + CONFIG.snowball.growPadding + 0.12
    const sx = player.x + (dx / len) * reach
    const sz = player.z + (dz / len) * reach
    return spotClear(sx, sz, radius) ? { x: sx, z: sz } : null
  }

  function applyRoll(ball, dirX, dirZ, dist) {
    const cfg = CONFIG.snowball
    const slopeScale = rollSpeedScale(ball.body.position.x, ball.body.position.z, dirX, dirZ)
    const maxSpeed = Math.max(cfg.maxRollSpeed, CONFIG.player.walkSpeed) * slopeScale
    const desired = Math.min(maxSpeed, dist * cfg.catchup)
    let vx = 0
    let vz = 0
    const speed = Math.hypot(dirX, dirZ)
    if (speed > 1e-6) {
      vx = (dirX / speed) * desired
      vz = (dirZ / speed) * desired
    }
    const mass = Math.max(ball.body.mass, 0.001)
    const gain = cfg.followGain * mass
    let fx = (vx - ball.body.velocity.x) * gain
    let fy = -ball.body.velocity.y * gain * 0.15
    let fz = (vz - ball.body.velocity.z) * gain
    const magnitude = Math.hypot(fx, fy, fz)
    const dirLen = Math.hypot(vx, vz) || 1
    const grade = slopeAlong(ball.body.position.x, ball.body.position.z, vx / dirLen, vz / dirLen)
    const sine = grade / Math.hypot(1, grade)
    const weight = mass * Math.abs(CONFIG.physics.gravity) * Math.max(0, sine)
    const forceCap = weight * cfg.climbMargin + mass * cfg.climbAccel + cfg.rollForce * Math.max(slopeScale, 0.35)
    if (magnitude > forceCap) {
      const limited = forceCap / magnitude
      fx *= limited
      fy *= limited
      fz *= limited
    }
    followForce.set(fx, fy, fz)
    ball.body.applyForce(followForce, followPoint)
  }

  function coast(ball, dt) {
    const keep = Math.exp(-CONFIG.snowball.coastStrength * dt)
    ball.body.velocity.x *= keep
    ball.body.velocity.z *= keep
    ball.body.angularVelocity.x *= keep
    ball.body.angularVelocity.y *= keep
    ball.body.angularVelocity.z *= keep
  }

  function onContextMenu(event) {
    event.preventDefault()
    if (isBlocked()) {
      closeBallMenu()
      return
    }
    aim(event)
    const ball = pickBall() || heldUnderCursor()
    if (!ball) {
      closeBallMenu()
      return
    }
    showBallMenu(event.clientX, event.clientY, actionsFor(ball), (id) => runAction(id, ball))
  }

  function actionsFor(ball) {
    if (ball.dying) return []
    if (held && ball === held) return [{ id: 'destroy', label: 'Destroy' }]
    if (ball.figure) {
      const actions = []
      if (held) actions.push({ id: 'combine', label: 'Combine' })
      actions.push({ id: 'destroy', label: 'Destroy' })
      actions.push({ id: 'decorate', label: 'Decorate' })
      return actions
    }
    if (ball.fixed) {
      if (held) return [{ id: 'combine', label: 'Combine' }]
      return [
        { id: 'destroy', label: 'Destroy' },
        { id: 'decorate', label: 'Decorate' },
      ]
    }
    if (held) return [{ id: 'combine', label: 'Combine' }]
    return [
      { id: 'grab', label: 'Grab' },
      { id: 'fix', label: 'Fix on this spot' },
      { id: 'destroy', label: 'Destroy' },
      { id: 'decorate', label: 'Decorate' },
    ]
  }

  function runAction(id, ball) {
    if (id === 'grab') grab(ball)
    if (id === 'fix') fixInPlace(ball)
    if (id === 'destroy') destroyBall(ball)
    if (id === 'combine') combine(ball)
  }

  function setHover(ball) {
    const parts = ball?.figure?.parts || (ball ? [ball] : [])
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]
      item.outline.visible = !item.dying && parts.includes(item)
    }
  }

  function grab(ball) {
    if (!ball || ball.fixed || ball.dying || ball.held || ball.figure) return
    if (active === ball) endDrag()
    ball.body.velocity.set(0, 0, 0)
    ball.body.angularVelocity.set(0, 0, 0)
    if (ball.body.world) physics.world.removeBody(ball.body)
    ball.held = true
    ball.outline.visible = false
    ball.lift = { from: ball.mesh.position.clone(), start: performance.now() }
    held = ball
  }

  function fixInPlace(ball) {
    if (!ball || ball.fixed || ball.dying || ball.held || ball.figure) return
    if (active === ball) endDrag()
    ball.body.velocity.set(0, 0, 0)
    ball.body.angularVelocity.set(0, 0, 0)
    freeze(ball)
  }

  function destroyBall(ball) {
    if (!ball || ball.dying) return
    const parts = ball.figure ? ball.figure.parts.slice() : [ball]
    const cfg = CONFIG.snowball
    let lift = 0
    for (let i = 0; i < parts.length; i += 1) {
      beginDestroy(parts[i], lift)
      lift += parts[i].radius * 2 * cfg.squashScaleY * (1 - cfg.stackOverlap)
    }
  }

  function beginDestroy(ball, lift) {
    if (!ball || ball.dying) return
    if (held === ball) held = null
    ball.held = false
    ball.lift = null
    ball.drop = null
    ball.figure = null
    ball.flattenLift = lift
    if (active === ball) endDrag()
    if (ball.body.world) physics.world.removeBody(ball.body)
    ball.dying = { squash: 0, wait: 0, fade: 0, draped: false }
    ball.mesh.quaternion.identity()
    ball.mesh.scale.set(ball.radius, ball.radius, ball.radius)
    ball.mesh.updateMatrix()
    const draped = ball.mesh.geometry.clone()
    draped.applyMatrix4(ball.mesh.matrix)
    ball.anchor = ball.mesh.position.clone()
    ball.squashBase = new Float32Array(draped.attributes.position.array)
    ball.mesh.geometry = draped
    ball.mesh.position.set(0, 0, 0)
    ball.mesh.scale.set(1, 1, 1)
    ball.mesh.updateMatrix()
    ball.outline.visible = false
    const fading = ball.mesh.material.clone()
    fading.transparent = true
    ball.mesh.material = fading
  }

  function combine(base) {
    if (!held || !base || held === base || base.dying || base.held) return
    const figure = base.figure || createFigure(base)
    const anchor = figure.parts[0]
    const top = highest(figure)
    const overlap = Math.min(top.radius, held.radius) * CONFIG.snowball.stackOverlap
    held.mesh.position.set(
      anchor.body.position.x,
      top.body.position.y + top.radius + held.radius - overlap,
      anchor.body.position.z,
    )
    held.lift = null
    held.held = false
    freeze(held)
    for (let i = 0; i < figure.parts.length; i += 1) freeze(figure.parts[i])
    figure.parts.push(held)
    held.figure = figure
    held = null
  }

  function createFigure(ball) {
    const figure = { id: nextFigure, parts: [ball] }
    nextFigure += 1
    ball.figure = figure
    return figure
  }

  function highest(figure) {
    let top = figure.parts[0]
    for (let i = 1; i < figure.parts.length; i += 1) {
      if (figure.parts[i].body.position.y > top.body.position.y) top = figure.parts[i]
    }
    return top
  }

  function freeze(ball) {
    ball.fixed = true
    ball.held = false
    ball.body.position.copy(ball.mesh.position)
    ball.body.velocity.set(0, 0, 0)
    ball.body.angularVelocity.set(0, 0, 0)
    ball.body.type = Body.STATIC
    ball.body.mass = 0
    ball.body.updateMassProperties()
    if (!ball.body.world) physics.world.addBody(ball.body)
  }

  function drape(ball, t) {
    const cfg = CONFIG.snowball
    const spread = 1 + (cfg.squashScaleXZ - 1) * t
    const base = ball.squashBase
    const attr = ball.mesh.geometry.attributes.position
    const arr = attr.array
    const ax = ball.anchor.x
    const ay = ball.anchor.y
    const az = ball.anchor.z
    const bottom = ay - ball.radius
    const span = ball.radius * 2
    for (let i = 0; i < arr.length; i += 3) {
      const ox = base[i]
      const oy = base[i + 1]
      const oz = base[i + 2]
      const x = ax + (ox - ax) * spread
      const z = az + (oz - az) * spread
      const rel = clamp((oy - bottom) / span, 0, 1)
      const settled = terrainHeight(x, z) - 0.02 + rel * span * cfg.squashScaleY + ball.flattenLift
      arr[i] = x
      arr[i + 1] = oy + (settled - oy) * t
      arr[i + 2] = z
    }
    attr.needsUpdate = true
    ball.mesh.geometry.computeVertexNormals()
    ball.mesh.geometry.computeBoundingSphere()
  }

  function updateDying(ball, dt) {
    const cfg = CONFIG.snowball
    const state = ball.dying
    if (state.squash < cfg.squashSeconds) {
      state.squash += dt
      drape(ball, smooth(state.squash / cfg.squashSeconds))
      return
    }
    if (!state.draped) {
      drape(ball, 1)
      state.draped = true
    }
    if (state.wait < cfg.destroyPause) {
      state.wait += dt
      return
    }
    state.fade += dt
    ball.mesh.material.opacity = 1 - smooth(state.fade / cfg.fadeSeconds)
    if (state.fade >= cfg.fadeSeconds) removeBall(ball)
  }

  function groundPoint() {
    const hits = raycaster.intersectObjects(scene.children, true)
    for (let i = 0; i < hits.length; i += 1) {
      const object = hits[i].object
      if (object === held?.mesh || object.parent === held?.mesh) continue
      if (!object.isMesh) continue
      if (object === ground) return hits[i].point
      return null
    }
    return null
  }

  function drop(ball, x, z) {
    ball.lift = null
    ball.drop = {
      from: ball.mesh.position.clone(),
      to: new THREE.Vector3(x, terrainHeight(x, z) + ball.radius, z),
      start: performance.now(),
    }
  }

  function release(ball) {
    ball.mesh.position.copy(ball.drop.to)
    ball.body.position.copy(ball.mesh.position)
    ball.body.velocity.set(0, 0, 0)
    ball.body.angularVelocity.set(0, 0, 0)
    ball.body.type = Body.DYNAMIC
    ball.body.mass = massForRadius(ball.radius)
    ball.body.updateMassProperties()
    if (!ball.body.world) physics.world.addBody(ball.body)
    ball.body.wakeUp()
    ball.held = false
    ball.lift = null
    ball.drop = null
    if (held === ball) held = null
  }

  function placeHeld() {
    if (!held) return
    if (held.drop) {
      const t = smooth((performance.now() - held.drop.start) / CONFIG.snowball.dropMs)
      held.mesh.position.lerpVectors(held.drop.from, held.drop.to, t)
      held.body.position.copy(held.mesh.position)
      if (t >= 1) release(held)
      return
    }
    const rect = domElement.getBoundingClientRect()
    pointer.x = ((cursorX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((cursorY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    const groundHit = raycaster.intersectObject(ground, false)[0]
    const distance = groundHit
      ? Math.max(CONFIG.snowball.holdDistance, groundHit.distance * 0.7)
      : CONFIG.snowball.holdDistance
    holdPoint.copy(raycaster.ray.direction).multiplyScalar(distance).add(raycaster.ray.origin)
    const minY = terrainHeight(holdPoint.x, holdPoint.z) + held.radius + 0.35
    if (holdPoint.y < minY) holdPoint.y = minY
    const lift = held.lift
    if (lift) {
      const t = smooth((performance.now() - lift.start) / CONFIG.snowball.liftMs)
      held.mesh.position.lerpVectors(lift.from, holdPoint, t)
      if (t >= 1) held.lift = null
    } else {
      held.mesh.position.copy(holdPoint)
    }
    held.body.position.copy(held.mesh.position)
  }

  function removeBall(ball) {
    if (ball.body.world) physics.world.removeBody(ball.body)
    if (ball.mesh.geometry !== geometry) ball.mesh.geometry.dispose()
    scene.remove(ball.mesh)
    const index = list.indexOf(ball)
    if (index >= 0) list.splice(index, 1)
    if (held === ball) held = null
    if (active === ball) endDrag()
  }

  domElement.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
  domElement.addEventListener('contextmenu', onContextMenu)

  return {
    list,
    update(dt) {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i].dying) updateDying(list[i], dt)
      }
      if (!active || active.fixed || active.held || active.dying) return
      const idle = !lastGround || performance.now() - lastMoveAt > CONFIG.snowball.coastDelayMs
      const dx = lastGround ? lastGround.x - active.body.position.x : 0
      const dz = lastGround ? lastGround.z - active.body.position.z : 0
      if (idle || Math.hypot(dx, dz) < 0.04) {
        coast(active, dt)
        return
      }
      applyRoll(active, dx, dz, Math.hypot(dx, dz))
    },
    rollingBall() {
      if (!active || active.fixed || active.held || active.dying) return null
      return active
    },
    sync() {
      placeHeld()
      for (let i = 0; i < list.length; i += 1) {
        const ball = list[i]
        if (ball.held || ball.dying) continue
        ball.mesh.position.set(ball.body.position.x, ball.body.position.y, ball.body.position.z)
        ball.mesh.quaternion.set(
          ball.body.quaternion.x,
          ball.body.quaternion.y,
          ball.body.quaternion.z,
          ball.body.quaternion.w,
        )
      }
    },
    clear() {
      closeBallMenu()
      held = null
      for (let i = 0; i < list.length; i += 1) {
        if (list[i].body.world) physics.world.removeBody(list[i].body)
        scene.remove(list[i].mesh)
      }
      list.length = 0
      endDrag()
    },
  }
}

function smooth(value) {
  const t = clamp(value, 0, 1)
  return t * t * (3 - 2 * t)
}

function pointSegmentDistance(px, py, pz, segment) {
  const abx = segment.bx - segment.ax
  const aby = segment.by - segment.ay
  const abz = segment.bz - segment.az
  const ab2 = abx * abx + aby * aby + abz * abz || 1
  const t = clamp(((px - segment.ax) * abx + (py - segment.ay) * aby + (pz - segment.az) * abz) / ab2, 0, 1)
  const x = segment.ax + abx * t
  const y = segment.ay + aby * t
  const z = segment.az + abz * t
  return Math.hypot(px - x, py - y, pz - z)
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}
