import * as THREE from 'three'
import { BUILDING, TOP_LEVEL, levelBase, roofY } from '../data/project'
import { darkMarble, interiorCard, radialGlow, signage, stoneCladding, washTexture, rng } from './canvasTextures'
import { loadPBR, repeatSet } from './assets'

/**
 * Procedural 3D model of NOVA LUX RESIDENCE, built from the supplied
 * elevations: cream stone pilasters, black-framed recessed bays with glass
 * balconies, a dark marble central core with vertical gold light lines,
 * a crowned parapet with signage and a ground floor of two storefronts
 * flanking the private residential entrance.
 *
 * Every storey is its own group so the building can be "opened" floor by floor.
 */

const W = BUILDING.width
const D = BUILDING.depth
const FZ = D / 2 // façade line (front)
const H = BUILDING.floorHeight

/** Box with UVs scaled to metres (1 UV unit = `uvScale` m) so textures keep a constant size. */
export function worldBox(w: number, h: number, d: number, uvScale = 1): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.attributes.uv as THREE.BufferAttribute
  // face order: +x, -x, +y, -y, +z, -z (4 verts each)
  const dims: [number, number][] = [
    [d, h], [d, h], [w, d], [w, d], [w, h], [w, h],
  ]
  for (let f = 0; f < 6; f++)
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i
      uv.setXY(k, (uv.getX(k) * dims[f][0]) / uvScale, (uv.getY(k) * dims[f][1]) / uvScale)
    }
  uv.needsUpdate = true
  return g
}

export interface BuildingMaterials {
  stone: THREE.MeshStandardMaterial
  black: THREE.MeshStandardMaterial
  charcoal: THREE.MeshStandardMaterial
  marble: THREE.MeshStandardMaterial
  glass: THREE.MeshPhysicalMaterial
  rail: THREE.MeshPhysicalMaterial
  led: THREE.MeshBasicMaterial
  ledSoft: THREE.MeshBasicMaterial
  downlight: THREE.MeshBasicMaterial
  wash: THREE.MeshBasicMaterial
  pot: THREE.MeshStandardMaterial
  leaf: THREE.MeshStandardMaterial
  cards: THREE.MeshBasicMaterial[]
  cafe: THREE.MeshBasicMaterial
  boutique: THREE.MeshBasicMaterial
  lobby: THREE.MeshBasicMaterial
}

export function createMaterials(): BuildingMaterials {
  const st = stoneCladding()
  const stone = new THREE.MeshStandardMaterial({
    map: st.map,
    roughnessMap: st.rough,
    roughness: 0.85,
    color: 0xffffff,
  })
  st.map.repeat.set(1 / 1.2, 1 / 1.2)
  st.rough.repeat.set(1 / 1.2, 1 / 1.2)
  const black = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.42, metalness: 0.35 })
  const charcoal = new THREE.MeshStandardMaterial({ color: 0x1b1b1e, roughness: 0.55, metalness: 0.15 })
  const mt = darkMarble()
  mt.repeat.set(1 / 4, 1 / 4)
  const marble = new THREE.MeshStandardMaterial({ map: mt, roughness: 0.16, metalness: 0.05, envMapIntensity: 1.3 })
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x2a3238,
    roughness: 0.04,
    metalness: 0,
    transparent: true,
    opacity: 0.28,
    envMapIntensity: 1.6,
    depthWrite: false,
  })
  const rail = new THREE.MeshPhysicalMaterial({
    color: 0xb8c8cf,
    roughness: 0.05,
    transparent: true,
    opacity: 0.16,
    envMapIntensity: 1.4,
    depthWrite: false,
  })
  const led = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.0, 0.9), toneMapped: false })
  const ledSoft = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.15, 0.6), toneMapped: false })
  const downlight = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3, 2), toneMapped: false })
  const wash = new THREE.MeshBasicMaterial({
    map: washTexture(),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.22,
  })
  const pot = new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.5 })
  const leaf = new THREE.MeshStandardMaterial({ color: 0x2f4a24, roughness: 0.8, flatShading: true })
  const cardMat = (t: THREE.Texture, k = 1) =>
    new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(k, k, k), toneMapped: true })
  const cards = [0, 1, 2, 3, 4, 5].map((i) => cardMat(interiorCard(10 + i * 17, 'home'), 0.8))
  return {
    stone,
    black,
    charcoal,
    marble,
    glass,
    rail,
    led,
    ledSoft,
    downlight,
    wash,
    pot,
    leaf,
    cards,
    cafe: cardMat(interiorCard(91, 'cafe'), 0.85),
    boutique: cardMat(interiorCard(77, 'boutique'), 0.85),
    lobby: cardMat(interiorCard(55, 'lobby'), 0.95),
  }
}

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, shadow = true) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  m.castShadow = shadow
  m.receiveShadow = shadow
  parent.add(m)
  return m
}

/** A box defined by its min/max extents. */
function slab(parent: THREE.Object3D, mat: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, uv = 1, shadow = true) {
  return add(parent, worldBox(x1 - x0, y1 - y0, z1 - z0, uv), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, shadow)
}

function plane(parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
  m.position.set(x, y, z)
  m.rotation.y = ry
  parent.add(m)
  return m
}

/** Simple sculpted potted shrub (pot + clustered foliage). */
function plant(parent: THREE.Object3D, M: BuildingMaterials, x: number, y: number, z: number, s = 1, seed = 1) {
  const g = new THREE.Group()
  const r = rng(seed)
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.16 * s, 0.38 * s, 16), M.pot)
  pot.position.y = 0.19 * s
  pot.castShadow = true
  g.add(pot)
  const n = 5
  for (let i = 0; i < n; i++) {
    const geo = new THREE.IcosahedronGeometry((0.18 + r() * 0.1) * s, 1)
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let k = 0; k < pos.count; k++) pos.setXYZ(k, pos.getX(k) * (0.85 + r() * 0.3), pos.getY(k) * (0.9 + r() * 0.3), pos.getZ(k) * (0.85 + r() * 0.3))
    geo.computeVertexNormals()
    const b = new THREE.Mesh(geo, M.leaf)
    b.position.set((r() - 0.5) * 0.25 * s, (0.5 + i * 0.13 + r() * 0.08) * s, (r() - 0.5) * 0.25 * s)
    b.castShadow = true
    g.add(b)
  }
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

/** Front-façade bay ranges (x), derived from the front elevation proportions. */
const BAYS: { x0: number; x1: number; outer: boolean }[] = [
  { x0: -11.6, x1: -8.3, outer: true },
  { x0: -7.7, x1: -3.0, outer: false },
  { x0: 3.0, x1: 7.7, outer: false },
  { x0: 8.3, x1: 11.6, outer: true },
]
const PILASTERS: [number, number][] = [
  [-13, -11.6], [-8.3, -7.7], [-3.0, -2.3], [2.3, 3.0], [7.7, 8.3], [11.6, 13],
]
const RECESS = FZ - 0.8 // glazing line inside the bays
const BALC = FZ + 1.4 // balcony front edge

export interface LevelGroup {
  level: number
  group: THREE.Group
  mass: THREE.Mesh // interior volume hidden when the floor is opened
  basePos: number
}

export interface BuildingModel {
  root: THREE.Group
  levels: LevelGroup[]
  roof: THREE.Group
  site: THREE.Group
  materials: BuildingMaterials
  ledMaterials: THREE.MeshBasicMaterial[]
}

function residentialLevel(level: number, M: BuildingMaterials): LevelGroup {
  const g = new THREE.Group()
  g.name = `level-${level}`
  const b = levelBase(level)
  const top = b + H
  const card = M.cards[level % M.cards.length]

  // interior mass (dark), hidden when the floor plan is revealed
  const mass = slab(g, M.charcoal, -W / 2 + 0.3, W / 2 - 0.3, b, top - 0.02, -FZ + 0.3, RECESS - 0.05, 1, false)

  // floor slab edge visible on sides/rear
  slab(g, M.charcoal, -W / 2, W / 2, b, b + 0.32, -FZ, RECESS, 1)

  // pilasters (cream stone fins)
  for (const [x0, x1] of PILASTERS) slab(g, M.stone, x0, x1, b, top, RECESS - 0.2, BALC, 1)

  // bays
  BAYS.forEach((bay, bi) => {
    const w = bay.x1 - bay.x0
    const cx = (bay.x0 + bay.x1) / 2
    // dark reveal frame
    slab(g, M.black, bay.x0, bay.x1, top - 0.28, top, RECESS, BALC - 0.02, 1)
    // interior seen through glass
    plane(g, card, w - 0.2, H - 0.55, cx, b + 0.32 + (H - 0.6) / 2, RECESS - 0.02)
    plane(g, M.glass, w, H - 0.6, cx, b + 0.32 + (H - 0.6) / 2, RECESS + 0.02)
    // mullions
    const n = Math.max(2, Math.round(w / 1.25))
    for (let i = 0; i <= n; i++) {
      const x = bay.x0 + (i * w) / n
      slab(g, M.black, x - 0.035, x + 0.035, b + 0.32, top - 0.28, RECESS, RECESS + 0.08, 1, false)
    }
    slab(g, M.black, bay.x0, bay.x1, b + 2.3, b + 2.36, RECESS, RECESS + 0.08, 1, false)
    // balcony slab (black) with gold LED on its front lower edge
    slab(g, M.black, bay.x0, bay.x1, b, b + 0.32, RECESS, BALC, 1)
    slab(g, M.led, bay.x0 + 0.02, bay.x1 - 0.02, b - 0.015, b + 0.02, BALC - 0.03, BALC + 0.005, 1, false)
    // glass railing with slim black cap
    plane(g, M.rail, w - 0.1, 1.02, cx, b + 0.32 + 0.51, BALC - 0.12)
    slab(g, M.black, bay.x0 + 0.05, bay.x1 - 0.05, b + 1.33, b + 1.37, BALC - 0.15, BALC - 0.09, 1, false)
    // downlights in the soffit above (under the next slab)
    const nd = bay.outer ? 2 : 3
    for (let i = 0; i < nd; i++) {
      const x = bay.x0 + ((i + 0.5) * w) / nd
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), M.downlight)
      d.rotation.x = Math.PI / 2
      d.position.set(x, top - 0.285, (RECESS + BALC) / 2 + 0.2)
      g.add(d)
    }
    // planters on the balcony
    plant(g, M, bay.x0 + 0.45, b + 0.32, BALC - 0.45, 1.15, level * 13 + bi)
    plant(g, M, bay.x1 - 0.45, b + 0.32, BALC - 0.45, 1.0, level * 7 + bi + 3)
  })

  // light wash on the pilaster faces (fake warm grazing light)
  for (const [x0, x1] of PILASTERS) {
    const cx = (x0 + x1) / 2
    const wsh = plane(g, M.wash, Math.min(1.1, (x1 - x0) * 0.9), H * 0.95, cx, b + H / 2, BALC + 0.012)
    wsh.renderOrder = 2
  }

  // central core — dark marble, three window columns, two gold LED lines
  slab(g, M.marble, -2.3, 2.3, b, top, RECESS - 0.2, FZ + 0.35, 1)
  const cols: [number, number][] = [
    [-2.05, -1.55], [-0.75, 0.75], [1.55, 2.05],
  ]
  for (const [x0, x1] of cols) {
    slab(g, M.black, x0 - 0.06, x1 + 0.06, b + 0.35, top - 0.3, FZ + 0.35, FZ + 0.39, 1, false)
    plane(g, card, x1 - x0, H - 0.8, (x0 + x1) / 2, b + 0.35 + (H - 0.8) / 2 + 0.05, FZ + 0.395)
    plane(g, M.glass, x1 - x0, H - 0.8, (x0 + x1) / 2, b + 0.35 + (H - 0.8) / 2 + 0.05, FZ + 0.41)
    if (x1 - x0 > 1) slab(g, M.black, -0.03, 0.03, b + 0.35, top - 0.3, FZ + 0.39, FZ + 0.43, 1, false)
  }
  for (const x of [-1.15, 1.15]) slab(g, M.led, x - 0.025, x + 0.025, b, top, FZ + 0.35, FZ + 0.38, 1, false)

  // side façades: stone with dark window columns + wall washers
  for (const sx of [-1, 1]) {
    const x = (sx * W) / 2
    slab(g, M.stone, sx < 0 ? x : x - 0.25, sx < 0 ? x + 0.25 : x, b, top, -FZ, RECESS - 0.2, 1)
    for (const z of [-5.5, -1.6, 2.3]) {
      slab(g, M.black, x - 0.06 * sx - (sx < 0 ? 0.04 : -0.04), x + 0.06 * sx, b + 0.1, top, z - 0.75, z + 0.75, 1, false)
      const p = plane(g, card, 1.25, H - 0.9, x + sx * 0.08, b + 0.35 + (H - 0.9) / 2, z, (sx * Math.PI) / 2)
      p.renderOrder = 1
      plane(g, M.glass, 1.25, H - 0.9, x + sx * 0.1, b + 0.35 + (H - 0.9) / 2, z, (sx * Math.PI) / 2)
    }
    for (const z of [-7.2, -3.6, 0.4, 4.6]) {
      if (level === 5) continue
      const wsh = plane(g, M.wash, 0.9, H * 0.98, x + sx * 0.02, b + H / 2, z, (sx * Math.PI) / 2)
      wsh.renderOrder = 2
      slab(g, M.black, -0.06, 0.06, b + H / 2 - 0.1, b + H / 2 + 0.1, -0.05, 0.05, 1, false).position.set(x + sx * 0.06, b + H / 2, z)
    }
  }

  // rear façade: stone, four balcony bays + dark core
  slab(g, M.stone, -W / 2, W / 2, b, top, -FZ, -FZ + 0.25, 1)
  for (const bay of BAYS) {
    const cx = (bay.x0 + bay.x1) / 2
    const w = bay.x1 - bay.x0 - 1.2
    slab(g, M.black, cx - w / 2 - 0.1, cx + w / 2 + 0.1, b + 0.25, top - 0.25, -FZ - 0.06, -FZ, 1, false)
    plane(g, card, w, H - 0.8, cx, b + 0.3 + (H - 0.8) / 2, -FZ - 0.07, Math.PI)
    plane(g, M.glass, w, H - 0.8, cx, b + 0.3 + (H - 0.8) / 2, -FZ - 0.09, Math.PI)
    slab(g, M.black, cx - w / 2 - 0.2, cx + w / 2 + 0.2, b, b + 0.3, -FZ - 1.2, -FZ, 1)
    plane(g, M.rail, w + 0.3, 1.0, cx, b + 0.8, -FZ - 1.15, Math.PI)
  }
  slab(g, M.marble, -2.3, 2.3, b, top, -FZ - 0.15, -FZ + 0.3, 1)

  g.children.forEach((c) => (c.userData.low = c.position.y < b + 0.25))
  return { level, group: g, mass, basePos: 0 }
}

function groundLevel(M: BuildingMaterials): LevelGroup {
  const g = new THREE.Group()
  g.name = 'level-0'
  const top = BUILDING.groundHeight
  const mass = slab(g, M.charcoal, -W / 2 + 0.3, W / 2 - 0.3, 0, top - 0.02, -FZ + 0.3, FZ - 0.7, 1, false)

  // stone corners & black fascia band
  slab(g, M.stone, -W / 2 - 0.2, -W / 2 + 0.55, 0, top, FZ - 1.2, FZ + 0.4, 1)
  slab(g, M.stone, W / 2 - 0.55, W / 2 + 0.2, 0, top, FZ - 1.2, FZ + 0.4, 1)
  slab(g, M.black, -W / 2 + 0.55, W / 2 - 0.55, top - 0.75, top, FZ - 0.2, FZ + 0.4, 1)
  slab(g, M.led, -W / 2 + 0.6, -2.7, top - 0.77, top - 0.74, FZ + 0.36, FZ + 0.4, 1, false)
  slab(g, M.led, 2.7, W / 2 - 0.6, top - 0.77, top - 0.74, FZ + 0.36, FZ + 0.4, 1, false)

  // storefronts
  const fronts: [number, number, THREE.Material][] = [
    [-12.45, -2.9, M.cafe],
    [2.9, 12.45, M.boutique],
  ]
  for (const [x0, x1, card] of fronts) {
    const w = x1 - x0
    const cx = (x0 + x1) / 2
    plane(g, card, w, top - 0.95, cx, 0.12 + (top - 0.95) / 2, FZ - 0.9)
    plane(g, M.glass, w, top - 0.95, cx, 0.12 + (top - 0.95) / 2, FZ - 0.25)
    const n = 6
    for (let i = 0; i <= n; i++) {
      const x = x0 + (i * w) / n
      slab(g, M.black, x - 0.05, x + 0.05, 0, top - 0.75, FZ - 0.3, FZ - 0.15, 1, false)
    }
    slab(g, M.black, x0, x1, 0, 0.15, FZ - 0.3, FZ - 0.1, 1)
    slab(g, M.black, x0, x1, 2.7, 2.78, FZ - 0.3, FZ - 0.18, 1, false)
    // gold vertical LED at each storefront edge
    for (const x of [x0 + 0.02, x1 - 0.02]) slab(g, M.led, x - 0.02, x + 0.02, 0.1, top - 0.78, FZ - 0.14, FZ - 0.1, 1, false)
    // shop door (double) with pull handles
    const dx = cx + (x0 < 0 ? 1.4 : -1.4)
    slab(g, M.ledSoft, dx - 0.02, dx + 0.02, 0.9, 1.9, FZ - 0.14, FZ - 0.1, 1, false)
  }

  // private residential entrance — black marble portal, gold-lit reveal
  slab(g, M.marble, -2.9, -2.3, 0, top - 0.75, FZ - 1.4, FZ + 0.5, 1)
  slab(g, M.marble, 2.3, 2.9, 0, top - 0.75, FZ - 1.4, FZ + 0.5, 1)
  plane(g, M.lobby, 4.6, 3.2, 0, 1.65, FZ - 1.6)
  plane(g, M.glass, 4.0, 3.0, 0, 1.55, FZ - 1.35)
  for (const x of [-2.0, 0, 2.0]) slab(g, M.black, x - 0.05, x + 0.05, 0, 3.05, FZ - 1.4, FZ - 1.3, 1, false)
  slab(g, M.black, -2.3, 2.3, 3.0, 3.1, FZ - 1.4, FZ - 1.3, 1, false)
  for (const x of [-2.27, 2.27]) slab(g, M.led, x - 0.02, x + 0.02, 0, 3.6, FZ - 1.3, FZ + 0.45, 1, false)
  // canopy
  slab(g, M.black, -3.1, 3.1, 3.6, 3.9, FZ - 1.4, FZ + 1.9, 1)
  slab(g, M.led, -3.05, 3.05, 3.585, 3.61, FZ + 1.84, FZ + 1.9, 1, false)
  for (const x of [-1.5, 0, 1.5])
    for (const z of [FZ, FZ + 1.1]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.08, 16), M.downlight)
      d.rotation.x = Math.PI / 2
      d.position.set(x, 3.585, z)
      g.add(d)
    }

  // sides & rear of podium
  for (const sx of [-1, 1]) {
    const x = (sx * W) / 2
    slab(g, M.stone, sx < 0 ? x - 0.2 : x - 0.05, sx < 0 ? x + 0.05 : x + 0.2, 0, top, -FZ, FZ - 1.2, 1)
    for (const z of [-6, -1.5]) {
      slab(g, M.black, x + sx * 0.2, x + sx * 0.26, 0.6, 3.6, z - 0.9, z + 0.9, 1, false)
      plane(g, sx < 0 ? M.cafe : M.boutique, 1.6, 2.8, x + sx * 0.27, 2.1, z, (sx * Math.PI) / 2)
    }
  }
  slab(g, M.stone, -W / 2, W / 2, 0, top, -FZ - 0.05, -FZ + 0.25, 1)
  for (const x of [-9, -5, 5, 9]) {
    slab(g, M.black, x - 0.8, x + 0.8, 0.8, 3.6, -FZ - 0.11, -FZ - 0.05, 1, false)
    plane(g, M.cards[0], 1.4, 2.6, x, 2.2, -FZ - 0.12, Math.PI)
  }

  g.children.forEach((c) => (c.userData.low = c.position.y < 0.12))
  return { level: 0, group: g, mass, basePos: 0 }
}

function roofGroup(M: BuildingMaterials): THREE.Group {
  const g = new THREE.Group()
  g.name = 'roof'
  const y = roofY
  // roof slab + overhanging black cornice with gold under-edge LED
  slab(g, M.charcoal, -W / 2, W / 2, y, y + 0.3, -FZ, FZ, 1)
  slab(g, M.black, -W / 2 - 0.35, -2.3, y, y + 0.7, -FZ - 0.35, BALC + 0.2, 1)
  slab(g, M.black, 2.3, W / 2 + 0.35, y, y + 0.7, -FZ - 0.35, BALC + 0.2, 1)
  slab(g, M.led, -W / 2 - 0.33, -2.35, y - 0.015, y + 0.015, BALC + 0.12, BALC + 0.2, 1, false)
  slab(g, M.led, 2.35, W / 2 + 0.33, y - 0.015, y + 0.015, BALC + 0.12, BALC + 0.2, 1, false)
  for (const sx of [-1, 1]) slab(g, M.led, (sx * W) / 2 + sx * 0.3 - 0.04, (sx * W) / 2 + sx * 0.3 + 0.04, y - 0.015, y + 0.015, -FZ, BALC + 0.15, 1, false)
  // raised fascia over the inner bays (stepped parapet)
  slab(g, M.black, -8.3, -2.3, y + 0.7, y + 1.4, FZ - 2, BALC + 0.2, 1)
  slab(g, M.black, 2.3, 8.3, y + 0.7, y + 1.4, FZ - 2, BALC + 0.2, 1)
  slab(g, M.charcoal, -W / 2 + 1, W / 2 - 1, y + 0.3, y + 1.2, -FZ + 1, FZ - 2, 1)
  // downlights in the cornice soffit
  for (const bay of BAYS) {
    const w = bay.x1 - bay.x0
    const nd = bay.outer ? 2 : 3
    for (let i = 0; i < nd; i++) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), M.downlight)
      d.rotation.x = Math.PI / 2
      d.position.set(bay.x0 + ((i + 0.5) * w) / nd, y - 0.005, (RECESS + BALC) / 2 + 0.2)
      g.add(d)
    }
  }
  // crown with signage
  slab(g, M.black, -4.2, 4.2, y, y + 3.4, FZ - 3, FZ + 0.6, 1)
  slab(g, M.marble, -2.3, 2.3, y, y + 0.05, FZ + 0.35, FZ + 0.6, 1, false)
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 3.2),
    new THREE.MeshBasicMaterial({ map: signage(), transparent: true, color: new THREE.Color(1.5, 1.25, 0.95), toneMapped: false }),
  )
  sign.position.set(0, y + 1.72, FZ + 0.61)
  g.add(sign)
  // sign halo
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 3.6),
    new THREE.MeshBasicMaterial({ map: radialGlow(), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  halo.position.set(0, y + 1.7, FZ + 0.62)
  g.add(halo)
  return g
}

async function siteGroup(M: BuildingMaterials): Promise<THREE.Group> {
  const g = new THREE.Group()
  g.name = 'site'
  const [granite, asphalt] = await Promise.all([loadPBR('granite_tile'), loadPBR('asphalt_02')])
  const sw = repeatSet(granite, 40 / 1.6, 14 / 1.6)
  const sidewalk = new THREE.MeshStandardMaterial({ ...sw, color: 0xd9d2c6, roughness: 0.55, envMapIntensity: 0.6 })
  const sidewalkMesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 9), sidewalk)
  sidewalkMesh.rotation.x = -Math.PI / 2
  sidewalkMesh.position.set(0, 0.0, FZ + 4)
  sidewalkMesh.receiveShadow = true
  g.add(sidewalkMesh)
  // curb
  slab(g, M.stone, -35, 35, -0.15, 0.02, FZ + 8.4, FZ + 8.6, 1)
  // wet road: asphalt with a glossy coat (reflections come from the environment)
  const as = repeatSet(asphalt, 120 / 4, 30 / 4)
  const road = new THREE.MeshPhysicalMaterial({
    ...as,
    color: 0x2b2b2e,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.1,
  })
  const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 30), road)
  roadMesh.rotation.x = -Math.PI / 2
  roadMesh.position.set(0, -0.15, FZ + 23.6)
  roadMesh.receiveShadow = true
  g.add(roadMesh)
  // lawn / plaza around
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: 0x1c2016, roughness: 0.95 }),
  )
  lawn.rotation.x = -Math.PI / 2
  lawn.position.set(0, -0.02, -150 + FZ + 8)
  lawn.receiveShadow = true
  g.add(lawn)
  // planters with shrubs and bollard lights
  for (const x of [-10.5, -6.2, 6.2, 10.5]) {
    slab(g, M.stone, x - 1.25, x + 1.25, 0, 0.7, FZ + 1.6, FZ + 2.3, 1)
    for (let i = 0; i < 4; i++) plant(g, M, x - 0.9 + i * 0.6, 0.3, FZ + 1.95, 1.1, Math.round(x * 10) + i)
  }
  for (const x of [-3.4, 3.4]) {
    slab(g, M.stone, x - 0.4, x + 0.4, 0, 0.6, FZ + 1.2, FZ + 2.0, 1)
    plant(g, M, x, 0.25, FZ + 1.6, 1.3, Math.round(x * 13))
  }
  const bollGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.9, 12)
  const bollTop = new THREE.CylinderGeometry(0.072, 0.072, 0.08, 12)
  for (let x = -24; x <= 24; x += 4) {
    add(g, bollGeo, M.black, x, 0.45, FZ + 7.6)
    add(g, bollTop, M.downlight, x, 0.78, FZ + 7.6, false)
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 1.6),
      new THREE.MeshBasicMaterial({ map: radialGlow(), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
    )
    glow.rotation.x = -Math.PI / 2
    glow.position.set(x, 0.01, FZ + 7.6)
    g.add(glow)
  }
  // trees framing the composition
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.9 })
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x24341c, roughness: 0.9, flatShading: true })
  const trees: [number, number, number][] = [
    [-19, FZ + 5, 1.1], [19.5, FZ + 4.5, 1.2], [-18, -4, 1.3], [18.5, -6, 1.15], [-26, FZ + 3, 1.4], [27, FZ + 2, 1.3], [-8, -16, 1.5], [9, -17, 1.4],
  ]
  trees.forEach(([x, z, s], i) => {
    const r = rng(100 + i)
    const t = new THREE.Group()
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 4.5 * s, 8), trunkMat)
    trunk.position.y = 2.25 * s
    trunk.castShadow = true
    t.add(trunk)
    for (let k = 0; k < 9; k++) {
      const geo = new THREE.IcosahedronGeometry((1.0 + r() * 0.7) * s, 1)
      const pos = geo.attributes.position as THREE.BufferAttribute
      for (let q = 0; q < pos.count; q++) pos.setXYZ(q, pos.getX(q) * (0.8 + r() * 0.4), pos.getY(q) * (0.8 + r() * 0.4), pos.getZ(q) * (0.8 + r() * 0.4))
      geo.computeVertexNormals()
      const c = new THREE.Mesh(geo, crownMat)
      c.position.set((r() - 0.5) * 2.4 * s, (4.6 + r() * 2.6) * s, (r() - 0.5) * 2.4 * s)
      c.castShadow = true
      t.add(c)
    }
    t.position.set(x, 0, z)
    g.add(t)
  })
  return g
}

export async function buildBuilding(): Promise<BuildingModel> {
  const M = createMaterials()
  const root = new THREE.Group()
  root.name = 'nova-lux'
  const levels: LevelGroup[] = [groundLevel(M)]
  for (let l = 1; l <= TOP_LEVEL; l++) levels.push(residentialLevel(l, M))
  levels.forEach((l) => root.add(l.group))
  const roof = roofGroup(M)
  root.add(roof)
  const site = await siteGroup(M)
  root.add(site)
  return { root, levels, roof, site, materials: M, ledMaterials: [M.led, M.ledSoft, M.downlight] }
}
