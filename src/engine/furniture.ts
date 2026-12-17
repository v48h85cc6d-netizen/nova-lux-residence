import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Palette } from '../data/layouts'
import { loadPBR, placeModel, repeatSet, type PBRSet } from './assets'
import { artTexture, rng, rugTexture, weaveTexture } from './canvasTextures'
import { worldBox } from './buildingModel'

/* ------------------------------------------------------------------ */
/* Material kit (per palette)                                          */
/* ------------------------------------------------------------------ */

export interface Kit {
  palette: Palette
  plaster: THREE.MeshStandardMaterial
  ceiling: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  woodDark: THREE.MeshStandardMaterial
  marble: THREE.MeshPhysicalMaterial
  tileWall: THREE.MeshStandardMaterial
  cladding: THREE.MeshStandardMaterial
  fabric: THREE.MeshPhysicalMaterial
  fabricLight: THREE.MeshPhysicalMaterial
  linen: THREE.MeshPhysicalMaterial
  accentFabric: THREE.MeshPhysicalMaterial
  lacquer: THREE.MeshStandardMaterial
  black: THREE.MeshStandardMaterial
  brass: THREE.MeshStandardMaterial
  metal: THREE.MeshStandardMaterial
  steel: THREE.MeshStandardMaterial
  glass: THREE.MeshPhysicalMaterial
  mirror: THREE.MeshStandardMaterial
  ceramic: THREE.MeshPhysicalMaterial
  glow: THREE.MeshBasicMaterial
  glowSoft: THREE.MeshBasicMaterial
  screen: THREE.MeshPhysicalMaterial
  teak: THREE.MeshStandardMaterial
  floors: Record<string, PBRSet>
}

export async function createKit(p: Palette): Promise<Kit> {
  const [plasterSet, woodSet, darkSet, marbleSet, tileSet, fabricSet] = await Promise.all([
    loadPBR('white_plaster_02', false),
    loadPBR(p.wood),
    loadPBR('dark_wood'),
    loadPBR(p.marble),
    loadPBR('large_grey_tiles'),
    loadPBR('fabric_pattern_07', false),
  ])
  const floors: Record<string, PBRSet> = {}
  await Promise.all(
    [p.floor, 'marble_tiles', 'granite_tile', 'large_grey_tiles', 'marble_01'].map(async (n) => {
      floors[n] = await loadPBR(n)
    }),
  )
  const pl = repeatSet(plasterSet, 0.5, 0.5)
  const plaster = new THREE.MeshStandardMaterial({ color: p.wall, normalMap: pl.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.92 })
  const ceiling = new THREE.MeshStandardMaterial({ color: '#f6f3ee', roughness: 0.95 })
  const w = repeatSet(woodSet, 0.7, 0.7)
  const wood = new THREE.MeshStandardMaterial({ ...w, color: p.woodTint, roughness: 0.55 })
  const dk = repeatSet(darkSet, 0.6, 0.6)
  const woodDark = new THREE.MeshStandardMaterial({ ...dk, color: '#b59b86', roughness: 0.5 })
  const mb = repeatSet(marbleSet, 0.45, 0.45)
  const marble = new THREE.MeshPhysicalMaterial({ map: mb.map, normalMap: mb.normalMap, color: '#f4f1ec', roughness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.08 })
  // large-format porcelain: calm, quiet joints (the busy marble mosaic read as cheap)
  const tl = repeatSet(tileSet, 0.33, 0.33)
  const tileWall = new THREE.MeshPhysicalMaterial({ ...tl, color: '#ece6dd', roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.18 })
  const cladding = new THREE.MeshStandardMaterial({ color: '#e4d8c6', roughness: 0.8 })
  const weave = weaveTexture()
  weave.repeat.set(3, 3)
  const fb = repeatSet(fabricSet, 3, 3)
  const mkFabric = (c: string) =>
    new THREE.MeshPhysicalMaterial({ color: c, map: weave, normalMap: fb.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.92, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.3) })
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a45c', metalness: 1, roughness: 0.28 })
  const black = new THREE.MeshStandardMaterial({ color: '#19191b', metalness: 0.6, roughness: 0.38 })
  return {
    palette: p,
    plaster,
    ceiling,
    wood,
    woodDark,
    marble,
    tileWall,
    cladding,
    fabric: mkFabric(p.fabric),
    fabricLight: mkFabric('#ece7df'),
    linen: mkFabric('#f7f4ef'),
    accentFabric: mkFabric(p.rug[1]),
    lacquer: new THREE.MeshStandardMaterial({ color: '#1d1d20', roughness: 0.4, metalness: 0.1 }),
    black,
    brass,
    metal: p.metal === 'brass' ? brass : black,
    steel: new THREE.MeshStandardMaterial({ color: '#b9bbbd', metalness: 1, roughness: 0.22 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#dfe9ec', roughness: 0.02, transparent: true, opacity: 0.14, envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide }),
    mirror: new THREE.MeshStandardMaterial({ color: '#e8e8e8', metalness: 1, roughness: 0.03 }),
    ceramic: new THREE.MeshPhysicalMaterial({ color: '#f7f6f3', roughness: 0.18, clearcoat: 0.8 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.32, 1.05), toneMapped: false }),
    glowSoft: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 0.93, 0.76) }),
    screen: new THREE.MeshPhysicalMaterial({ color: '#050506', roughness: 0.08, clearcoat: 1, metalness: 0.2 }),
    teak: new THREE.MeshStandardMaterial({ ...repeatSet(woodSet, 1, 1), color: '#c9a27a', roughness: 0.7 }),
    floors,
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

type V3 = [number, number, number]

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], pos: V3, parent: THREE.Object3D, shadow = true) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(...pos)
  m.castShadow = shadow
  m.receiveShadow = true
  parent.add(m)
  return m
}
const box = (w: number, h: number, d: number, mat: THREE.Material, pos: V3, parent: THREE.Object3D, shadow = true) =>
  mesh(worldBox(w, h, d, 1), mat, pos, parent, shadow)
const rbox = (w: number, h: number, d: number, r: number, mat: THREE.Material, pos: V3, parent: THREE.Object3D) =>
  mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), mat, pos, parent)
const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, pos: V3, parent: THREE.Object3D, seg = 24) =>
  mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, pos, parent)

function footprint(g: THREE.Group, w: number, d: number, wallMounted = false) {
  g.userData.w = w
  g.userData.d = d
  g.userData.wallMounted = wallMounted
  return g
}

/** Mark children that hang on walls/ceilings (hidden in the cut-away plan view). */
function mounted(o: THREE.Object3D) {
  o.userData.mounted = true
  return o
}

async function glb(name: string, size: { width?: number; height?: number; depth?: number }) {
  try {
    return await placeModel(name, size)
  } catch {
    return new THREE.Group()
  }
}

/* ------------------------------------------------------------------ */
/* Builders — every object faces +z, origin at floor centre            */
/* ------------------------------------------------------------------ */

type Builder = (k: Kit, p: Record<string, number | string>, ctx: { height: number; seed: number }) => Promise<THREE.Group> | THREE.Group

const builders: Record<string, Builder> = {
  async bed(k, p) {
    const g = new THREE.Group()
    const W = Number(p.width ?? 1.8)
    const L = 2.15
    // upholstered headboard with channel tufting
    const hb = new THREE.Group()
    const ch = 6
    for (let i = 0; i < ch; i++) rbox((W + 0.3) / ch - 0.01, 1.15, 0.12, 0.05, k.fabric, [-(W + 0.3) / 2 + ((i + 0.5) * (W + 0.3)) / ch, 0.62, 0], hb)
    hb.position.z = -L / 2 + 0.06
    g.add(hb)
    box(W + 0.1, 0.28, L - 0.1, k.wood, [0, 0.16, 0.04], g)
    rbox(W, 0.26, L - 0.2, 0.08, k.linen, [0, 0.42, 0.04], g)
    rbox(W + 0.06, 0.1, 1.35, 0.05, k.fabricLight, [0, 0.56, 0.38], g)
    rbox(W + 0.08, 0.04, 0.45, 0.02, k.accentFabric, [0, 0.62, 0.78], g)
    const n = W > 1.7 ? 2 : 2
    for (let i = 0; i < n; i++) {
      const x = -W / 4 + (i * W) / 2
      rbox(W / 2 - 0.12, 0.18, 0.42, 0.08, k.linen, [x, 0.62, -L / 2 + 0.38], g).rotation.x = -0.35
      rbox(W / 2 - 0.3, 0.14, 0.3, 0.06, k.fabric, [x, 0.6, -L / 2 + 0.62], g).rotation.x = -0.25
    }
    for (const s of [-1, 1]) {
      const x = s * (W / 2 + 0.38)
      box(0.5, 0.45, 0.42, k.wood, [x, 0.3, -L / 2 + 0.26], g)
      box(0.46, 0.015, 0.38, k.marble, [x, 0.53, -L / 2 + 0.26], g)
      cyl(0.05, 0.07, 0.28, k.metal, [x, 0.68, -L / 2 + 0.22], g)
      const shade = cyl(0.13, 0.15, 0.2, k.glowSoft, [x, 0.9, -L / 2 + 0.22], g)
      shade.castShadow = false
    }
    return footprint(g, W + 1.3, L)
  },

  wardrobe(k, p) {
    const g = new THREE.Group()
    const L = Number(p.len ?? 2)
    const D = 0.62
    const H = 2.45
    const doors = Math.max(2, Math.round(L / 0.55))
    for (let i = 0; i < doors; i++) {
      const x = -L / 2 + ((i + 0.5) * L) / doors
      box(L / doors - 0.008, H, D, k.wood, [x, H / 2, 0], g)
      box(0.02, 0.9, 0.025, k.metal, [x + (i % 2 ? -1 : 1) * (L / doors / 2 - 0.06), 1.15, D / 2 + 0.012], g, false)
    }
    return footprint(g, L, D)
  },

  async armchair(k) {
    const g = new THREE.Group()
    g.add(await glb(k.palette.chair, { width: 0.82 }))
    return footprint(g, 0.85, 0.85)
  },

  art(_k, p) {
    const g = new THREE.Group()
    const w = Number(p.w ?? 1)
    const h = Number(p.h ?? 1)
    const y = Number(p.y ?? 1.6)
    const frame = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.5 })
    box(w + 0.06, h + 0.06, 0.035, frame, [0, y, 0.02], g, false)
    const cv = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: artTexture(Number(p.seed ?? 1)), roughness: 0.85 }))
    cv.position.set(0, y, 0.04)
    g.add(cv)
    mounted(g)
    return footprint(g, w, 0.05, true)
  },

  async pendant(k, p, ctx) {
    const g = new THREE.Group()
    const H = ctx.height
    if (p.kind === 'dining') {
      const lamp = await glb('modern_ceiling_lamp_01', { width: 0.55 })
      const b = new THREE.Box3().setFromObject(lamp)
      lamp.position.y = H - (b.max.y - b.min.y)
      g.add(lamp)
      const bulb = cyl(0.12, 0.12, 0.02, k.glow, [0, H - (b.max.y - b.min.y) + 0.05, 0], g)
      bulb.castShadow = false
    } else {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 12, 64), k.glow)
      ring.rotation.x = Math.PI / 2
      ring.position.y = H - 0.55
      g.add(ring)
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2
        cyl(0.003, 0.003, 0.55, k.black, [Math.cos(a) * 0.42, H - 0.27, Math.sin(a) * 0.42], g)
      }
    }
    g.traverse((o) => (o.userData.mounted = true))
    g.userData.ceiling = true
    return footprint(g, 0.5, 0.5, true)
  },

  shower(k, p, ctx) {
    const g = new THREE.Group()
    const w = Number(p.w ?? 1.2)
    const d = Number(p.d ?? 1)
    box(w, 0.04, d, k.marble, [0, 0.02, 0], g)
    // glass screen with slim frame
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, 2.0), k.glass)
    gl.position.set(-w * 0.15, 1.04, d / 2)
    g.add(gl)
    box(w * 0.7, 0.02, 0.02, k.metal, [-w * 0.15, 2.04, d / 2], g, false)
    box(0.02, 2.0, 0.02, k.metal, [-w * 0.5 + 0.01, 1.04, d / 2], g, false)
    // rain head + mixer
    cyl(0.14, 0.14, 0.012, k.metal, [0, Math.min(2.25, ctx.height - 0.2), -d / 2 + 0.3], g).castShadow = false
    box(0.02, 0.02, 0.3, k.metal, [0, Math.min(2.25, ctx.height - 0.2) + 0.01, -d / 2 + 0.15], g, false)
    box(0.1, 0.16, 0.03, k.metal, [w * 0.25, 1.1, -d / 2 + 0.02], g, false)
    // niche glow
    box(0.5, 0.25, 0.02, k.glowSoft, [-w * 0.2, 1.25, -d / 2 + 0.01], g, false)
    return footprint(g, w, d)
  },

  toilet(k) {
    const g = new THREE.Group()
    box(0.5, 1.1, 0.14, k.lacquer, [0, 0.55, -0.27], g)
    box(0.22, 0.14, 0.01, k.metal, [0, 0.95, -0.195], g, false)
    rbox(0.38, 0.34, 0.54, 0.12, k.ceramic, [0, 0.42, 0.02], g)
    rbox(0.39, 0.03, 0.5, 0.015, k.ceramic, [0, 0.605, 0.02], g)
    return footprint(g, 0.5, 0.68)
  },

  vanity(k, p) {
    const g = new THREE.Group()
    const w = Number(p.w ?? 1.2)
    box(w, 0.42, 0.48, k.wood, [0, 0.62, 0], g)
    box(w + 0.02, 0.04, 0.5, k.marble, [0, 0.85, 0], g)
    box(w - 0.04, 0.01, 0.01, k.glowSoft, [0, 0.4, 0.2], g, false)
    const basin = mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.13, 32, 1, true), k.ceramic, [0, 0.935, 0.02], g)
    ;(basin.material as THREE.Material).side = THREE.DoubleSide
    cyl(0.17, 0.17, 0.01, k.ceramic, [0, 0.875, 0.02], g)
    box(0.03, 0.28, 0.03, k.metal, [0, 1.0, -0.2], g, false)
    box(0.03, 0.03, 0.16, k.metal, [0, 1.13, -0.13], g, false)
    // backlit mirror
    const m = new THREE.Group()
    rbox(w * 0.85 + 0.05, 0.95, 0.02, 0.03, k.glowSoft, [0, 1.6, -0.235], m)
    rbox(w * 0.85, 0.9, 0.03, 0.03, k.mirror, [0, 1.6, -0.22], m)
    mounted(m)
    g.add(m)
    return footprint(g, w, 0.5)
  },

  async console(k) {
    const g = new THREE.Group()
    box(1.3, 0.05, 0.38, k.marble, [0, 0.82, 0], g)
    for (const x of [-0.6, 0.6]) box(0.03, 0.8, 0.34, k.metal, [x, 0.4, 0], g)
    const v = await glb('ceramic_vase_01', { height: 0.38 })
    v.position.set(-0.35, 0.845, 0)
    g.add(v)
    const m = new THREE.Group()
    const round = mesh(new THREE.CircleGeometry(0.45, 48), k.mirror, [0, 1.65, -0.17], m, false)
    round.rotation.y = 0
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.015, 8, 64), k.metal)
    rim.position.set(0, 1.65, -0.165)
    m.add(rim)
    mounted(m)
    g.add(m)
    return footprint(g, 1.3, 0.4)
  },

  async plant(_k, p) {
    const g = new THREE.Group()
    g.add(await glb('potted_plant_02', { height: Number(p.h ?? 1.4) }))
    return footprint(g, 0.6, 0.6)
  },

  kitchenRun(k, p, ctx) {
    const g = new THREE.Group()
    const L = Number(p.len ?? 2.4)
    const upper = p.upper === undefined ? 1 : Number(p.upper)
    const D = 0.62
    // tall column (fridge/oven) at the left end
    const colW = L > 1.8 ? 0.64 : 0
    if (colW) {
      box(colW, 2.3, D, k.wood, [-L / 2 + colW / 2, 1.15, 0], g)
      box(0.48, 0.48, 0.01, k.screen, [-L / 2 + colW / 2, 1.2, D / 2 + 0.005], g, false)
      box(0.4, 0.015, 0.03, k.metal, [-L / 2 + colW / 2, 1.5, D / 2 + 0.02], g, false)
    }
    const bw = L - colW
    const bx = -L / 2 + colW + bw / 2
    box(bw, 0.1, D - 0.06, k.black, [bx, 0.05, -0.03], g)
    const fronts = Math.max(2, Math.round(bw / 0.6))
    for (let i = 0; i < fronts; i++) {
      const x = bx - bw / 2 + ((i + 0.5) * bw) / fronts
      box(bw / fronts - 0.006, 0.78, D, k.lacquer, [x, 0.49, 0], g)
    }
    box(bw + 0.02, 0.04, D + 0.03, k.marble, [bx, 0.9, 0.01], g)
    // backsplash slab
    box(bw, 0.62, 0.02, k.marble, [bx, 1.23, -D / 2 + 0.01], g, false)
    // cooktop + sink
    box(0.58, 0.008, 0.5, k.screen, [bx + bw * 0.22, 0.925, 0.02], g, false)
    box(0.5, 0.02, 0.38, k.steel, [bx - bw * 0.2, 0.915, 0.04], g, false)
    box(0.03, 0.3, 0.03, k.metal, [bx - bw * 0.2, 1.07, -0.18], g, false)
    box(0.03, 0.03, 0.2, k.metal, [bx - bw * 0.2, 1.21, -0.1], g, false)
    if (upper) {
      const u = new THREE.Group()
      const n = Math.max(2, Math.round(bw / 0.6))
      for (let i = 0; i < n; i++) {
        const x = bx - bw / 2 + ((i + 0.5) * bw) / n
        box(bw / n - 0.006, 0.72, 0.36, k.wood, [x, 1.95, -D / 2 + 0.18], u)
      }
      box(bw - 0.05, 0.012, 0.02, k.glow, [bx, 1.575, -D / 2 + 0.3], u, false)
      box(bw, Math.max(0.05, ctx.height - 2.31), 0.36, k.plaster, [bx, (ctx.height + 2.31) / 2, -D / 2 + 0.18], u, false)
      mounted(u)
      g.add(u)
    }
    return footprint(g, L, D)
  },

  async island(k, p) {
    const g = new THREE.Group()
    const L = Number(p.len ?? 2)
    box(L - 0.1, 0.86, 0.85, k.lacquer, [0, 0.45, -0.05], g)
    box(L + 0.05, 0.05, 1.0, k.marble, [0, 0.905, 0], g)
    box(0.05, 0.9, 1.0, k.marble, [-L / 2, 0.45, 0], g)
    box(0.05, 0.9, 1.0, k.marble, [L / 2, 0.45, 0], g)
    const n = Math.max(2, Math.floor(L / 0.65))
    for (let i = 0; i < n; i++) {
      const s = await glb('bar_chair_round_01', { height: 0.95 })
      s.position.set(-L / 2 + ((i + 0.5) * L) / n, 0, 0.78)
      s.rotation.y = Math.PI
      g.add(s)
    }
    return footprint(g, L, 1.0)
  },

  tvWall(k, p) {
    const g = new THREE.Group()
    const W = Number(p.w ?? 3)
    const H = 2.7
    // slatted walnut panel (instanced slats)
    const slatW = 0.045
    const gap = 0.022
    const n = Math.floor(W / (slatW + gap))
    box(W, H, 0.02, k.black, [0, H / 2, 0.01], g, false)
    const inst = new THREE.InstancedMesh(worldBox(slatW, H, 0.035, 1), k.woodDark, n)
    const m4 = new THREE.Matrix4()
    for (let i = 0; i < n; i++) {
      m4.makeTranslation(-W / 2 + slatW / 2 + i * (slatW + gap) + ((W - n * (slatW + gap)) / 2), H / 2, 0.035)
      inst.setMatrixAt(i, m4)
    }
    inst.castShadow = true
    inst.receiveShadow = true
    const panel = new THREE.Group()
    panel.add(inst)
    // TV
    box(1.62, 0.92, 0.04, k.screen, [0, 1.45, 0.08], panel, false)
    mounted(panel)
    g.add(panel)
    // floating console
    box(W * 0.72, 0.34, 0.42, k.lacquer, [0, 0.42, 0.25], g)
    box(W * 0.72 - 0.04, 0.012, 0.012, k.glow, [0, 0.24, 0.44], g, false)
    return footprint(g, W, 0.48)
  },

  rug(k, p, ctx) {
    const g = new THREE.Group()
    const w = Number(p.w ?? 2.4)
    const d = Number(p.d ?? 1.8)
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map: rugTexture(ctx.seed, k.palette.rug[0], k.palette.rug[1]), roughness: 1 }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.y = 0.008
    m.receiveShadow = true
    g.add(m)
    return footprint(g, w, d)
  },

  async sofa(k) {
    const g = new THREE.Group()
    g.add(await glb(k.palette.sofa, { width: 2.45 }))
    return footprint(g, 2.45, 1.0)
  },

  async coffeeTable() {
    const g = new THREE.Group()
    const t = await glb('modern_coffee_table_01', { width: 1.15 })
    g.add(t)
    const b = new THREE.Box3().setFromObject(t)
    const v = await glb('ceramic_vase_01', { height: 0.3 })
    v.position.set(0.2, b.max.y, 0)
    g.add(v)
    return footprint(g, 1.15, 0.7)
  },

  async sideTable(k) {
    const g = new THREE.Group()
    const t = await glb('side_table_01', { height: 0.55 })
    g.add(t)
    cyl(0.05, 0.06, 0.25, k.metal, [0, 0.68, 0], g)
    cyl(0.14, 0.17, 0.22, k.glowSoft, [0, 0.9, 0], g).castShadow = false
    return footprint(g, 0.5, 0.5)
  },

  async dining(k, p) {
    const g = new THREE.Group()
    const seats = Number(p.seats ?? 4)
    const L = seats > 4 ? 2.2 : 1.5
    const Wd = 0.95
    box(L, 0.04, Wd, k.marble, [0, 0.74, 0], g)
    for (const sx of [-1, 1]) {
      box(0.06, 0.72, Wd * 0.7, k.metal, [sx * (L / 2 - 0.25), 0.36, 0], g)
    }
    box(L - 0.5, 0.04, 0.06, k.metal, [0, 0.12, 0], g)
    const perSide = seats / 2
    for (let i = 0; i < perSide; i++) {
      for (const s of [-1, 1]) {
        const c = await glb('dining_chair_02', { height: 0.86 })
        c.position.set(-L / 2 + ((i + 0.5) * L) / perSide, 0, s * (Wd / 2 + 0.22))
        c.rotation.y = s > 0 ? Math.PI : 0
        g.add(c)
      }
    }
    return footprint(g, L, Wd + 0.9)
  },

  outdoorSet(k) {
    const g = new THREE.Group()
    for (const s of [-1, 1]) {
      const ch = new THREE.Group()
      box(0.7, 0.06, 0.72, k.teak, [0, 0.32, 0], ch)
      for (const x of [-0.32, 0.32]) for (const z of [-0.32, 0.32]) box(0.05, 0.3, 0.05, k.teak, [x, 0.15, z], ch)
      rbox(0.66, 0.12, 0.66, 0.05, k.linen, [0, 0.41, 0.02], ch)
      rbox(0.66, 0.42, 0.12, 0.05, k.linen, [0, 0.64, -0.3], ch).rotation.x = -0.18
      ch.position.set(0, 0, s * 0.6)
      ch.rotation.y = s > 0 ? Math.PI : 0
      g.add(ch)
    }
    cyl(0.28, 0.28, 0.04, k.teak, [0, 0.42, 0], g)
    cyl(0.04, 0.12, 0.4, k.black, [0, 0.2, 0], g)
    g.rotation.y = Math.PI / 2
    const w = new THREE.Group()
    w.add(g)
    return footprint(w, 0.8, 2.0)
  },

  /* ---------------- commercial ---------------- */

  wcBlock(k, p, ctx) {
    const g = new THREE.Group()
    const w = Number(p.w ?? 3.6)
    const d = Number(p.d ?? 2.8)
    const H = Math.min(ctx.height, 3.0)
    box(w, H, 0.12, k.plaster, [0, H / 2, d / 2 - 0.06], g)
    for (const s of [-1, 1]) box(0.12, H, d, k.plaster, [(s * w) / 2 - s * 0.06, H / 2, 0], g)
    box(w, 0.08, d, k.plaster, [0, H, 0], g)
    for (const s of [-1, 1]) {
      const x = (s * w) / 4
      box(0.9, 2.15, 0.05, k.woodDark, [x, 1.075, d / 2 + 0.01], g)
      box(0.02, 0.35, 0.03, k.brass, [x - s * 0.33, 1.05, d / 2 + 0.05], g, false)
      box(0.18, 0.18, 0.01, k.brass, [x, 1.6, d / 2 + 0.04], g, false)
    }
    box(w - 0.4, 0.015, 0.02, k.glow, [0, H - 0.08, d / 2 + 0.02], g, false)
    return footprint(g, w, d)
  },

  async loungeSet(k) {
    const g = new THREE.Group()
    const sofa = await glb('sofa_03', { width: 2.4 })
    sofa.position.set(0, 0, -0.9)
    g.add(sofa)
    for (const s of [-1, 1]) {
      const c = await glb('ArmChair_01', { width: 0.82 })
      c.position.set(s * 1.5, 0, 0.3)
      c.rotation.y = -s * Math.PI * 0.4
      g.add(c)
    }
    const t = await glb('modern_coffee_table_01', { width: 1.0 })
    g.add(t)
    const rug = await builders.rug(k, { w: 3.6, d: 2.8 }, { height: 4, seed: 3 })
    rug.position.z = -0.3
    g.add(rug)
    return footprint(g, 3.8, 2.8)
  },

  barCounter(k, p) {
    const g = new THREE.Group()
    const L = Number(p.len ?? 3)
    const D = 0.7
    // fluted front
    const n = Math.floor(L / 0.06)
    const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.028, 0.028, 1.02, 10, 1, false, 0, Math.PI), k.woodDark, n)
    const m4 = new THREE.Matrix4()
    const rot = new THREE.Matrix4().makeRotationY(-Math.PI / 2)
    for (let i = 0; i < n; i++) {
      m4.makeTranslation(-L / 2 + 0.03 + i * 0.06, 0.53, D / 2)
      m4.multiply(rot)
      inst.setMatrixAt(i, m4)
    }
    inst.castShadow = true
    g.add(inst)
    box(L, 1.04, D - 0.05, k.lacquer, [0, 0.52, -0.02], g)
    box(L + 0.06, 0.05, D + 0.1, k.marble, [0, 1.065, 0.03], g)
    box(L + 0.06, 0.015, 0.015, k.brass, [0, 1.04, D / 2 + 0.08], g, false)
    // espresso machine and pastry display
    box(0.75, 0.45, 0.5, k.steel, [-L / 2 + 0.6, 1.32, -0.05], g)
    box(0.7, 0.08, 0.48, k.brass, [-L / 2 + 0.6, 1.58, -0.05], g)
    const vit = new THREE.Mesh(worldBox(1.0, 0.42, 0.55), k.glass)
    vit.position.set(L / 2 - 0.7, 1.31, 0)
    g.add(vit)
    box(0.96, 0.02, 0.5, k.glowSoft, [L / 2 - 0.7, 1.11, 0], g, false)
    const r = rng(5)
    for (let i = 0; i < 8; i++) cyl(0.05, 0.05, 0.05, new THREE.MeshStandardMaterial({ color: r() > 0.5 ? '#b0773f' : '#e2c48c', roughness: 0.7 }), [L / 2 - 1.1 + (i % 4) * 0.25, 1.14, -0.1 + Math.floor(i / 4) * 0.22], g)
    return footprint(g, L, D)
  },

  backBar(k, p) {
    const g = new THREE.Group()
    const L = Number(p.len ?? 3)
    box(L, 0.9, 0.55, k.lacquer, [0, 0.45, 0], g)
    box(L, 0.04, 0.58, k.marble, [0, 0.92, 0], g)
    const sh = new THREE.Group()
    box(L, 1.6, 0.04, k.woodDark, [0, 1.95, -0.26], sh)
    for (const y of [1.45, 1.9, 2.35]) {
      box(L - 0.2, 0.03, 0.28, k.brass, [0, y, -0.12], sh)
      box(L - 0.3, 0.01, 0.01, k.glow, [0, y - 0.025, -0.02], sh, false)
      const r = rng(Math.round(y * 10))
      for (let i = 0; i < Math.floor(L / 0.2); i++) {
        const h = 0.12 + r() * 0.12
        cyl(0.035, 0.035, h, new THREE.MeshPhysicalMaterial({ color: r() > 0.5 ? '#f4efe6' : '#3c2c1f', roughness: 0.25, clearcoat: 1 }), [-L / 2 + 0.2 + i * 0.2, y + 0.015 + h / 2, -0.12], sh)
      }
    }
    mounted(sh)
    g.add(sh)
    return footprint(g, L, 0.58)
  },

  async cafeTable(k) {
    const g = new THREE.Group()
    cyl(0.42, 0.42, 0.035, k.marble, [0, 0.74, 0], g, 40)
    cyl(0.035, 0.035, 0.72, k.brass, [0, 0.37, 0], g)
    cyl(0.22, 0.25, 0.03, k.brass, [0, 0.015, 0], g)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4
      const c = await glb('dining_chair_02', { height: 0.84 })
      c.position.set(Math.sin(a) * 0.72, 0, Math.cos(a) * 0.72)
      c.rotation.y = a + Math.PI
      g.add(c)
    }
    return footprint(g, 1.8, 1.8)
  },

  pendantRow(k, p, ctx) {
    const g = new THREE.Group()
    const n = Number(p.n ?? 3)
    const span = Number(p.span ?? 4)
    const H = ctx.height
    for (let i = 0; i < n; i++) {
      const x = -span / 2 + (n === 1 ? span / 2 : (i * span) / (n - 1))
      if (p.kind === 'track') {
        box(0.08, 0.1, 0.16, k.black, [x, H - 0.4, 0], g, false)
        box(0.02, 0.4, 0.02, k.black, [x, H - 0.2, 0], g, false)
      } else {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.014, 10, 48), k.glow)
        ring.rotation.x = Math.PI / 2
        ring.position.set(x, H - 1.25, 0)
        g.add(ring)
        cyl(0.003, 0.003, 1.25, k.black, [x, H - 0.62, 0], g)
      }
    }
    if (p.kind === 'track') box(span + 0.6, 0.04, 0.06, k.black, [0, H - 0.02, 0], g, false)
    g.traverse((o) => (o.userData.mounted = true))
    g.userData.ceiling = true
    return footprint(g, span, 0.3, true)
  },

  reception(k) {
    const g = new THREE.Group()
    box(2.0, 1.0, 0.7, k.woodDark, [0, 0.5, 0], g)
    box(2.06, 0.04, 0.76, k.marble, [0, 1.02, 0], g)
    box(2.0, 0.015, 0.015, k.brass, [0, 0.08, 0.36], g, false)
    box(0.5, 0.32, 0.02, k.screen, [0.3, 1.25, -0.15], g)
    box(0.04, 0.2, 0.04, k.black, [0.3, 1.1, -0.17], g)
    return footprint(g, 2.0, 0.7)
  },

  rack(k, p) {
    const g = new THREE.Group()
    const L = Number(p.len ?? 2.2)
    const free = Number(p.free ?? 0)
    const H = 1.75
    for (const s of [-1, 1]) box(0.03, H, 0.03, k.brass, [(s * L) / 2, H / 2, 0], g)
    box(L, 0.025, 0.025, k.brass, [0, H - 0.05, 0], g)
    if (free) box(L, 0.04, 0.5, k.marble, [0, 0.02, 0], g)
    const r = rng(Math.round(L * 100 + (free ? 7 : 1)))
    const n = Math.floor(L / 0.075)
    const tones = ['#1b1a19', '#efe8dc', '#9b7a55', '#55504a', '#d9c4a5', '#2c3036']
    for (let i = 0; i < n; i++) {
      const t = tones[Math.floor(r() * tones.length)]
      const h = 0.75 + r() * 0.45
      const garment = new THREE.Mesh(
        new RoundedBoxGeometry(0.035, h, 0.46, 2, 0.015),
        new THREE.MeshPhysicalMaterial({ color: t, roughness: 0.9, sheen: 0.5, sheenColor: new THREE.Color('#ffffff') }),
      )
      garment.position.set(-L / 2 + 0.08 + i * 0.075, H - 0.08 - h / 2, 0)
      garment.rotation.y = (r() - 0.5) * 0.15
      garment.castShadow = true
      g.add(garment)
    }
    return footprint(g, L, 0.55)
  },

  displayTable(k) {
    const g = new THREE.Group()
    box(1.6, 0.06, 0.9, k.marble, [0, 0.82, 0], g)
    box(1.4, 0.78, 0.7, k.woodDark, [0, 0.4, 0], g)
    const r = rng(17)
    for (let i = 0; i < 5; i++) {
      const stack = 3 + Math.floor(r() * 3)
      const c = ['#e9e1d4', '#1c1c1c', '#a48565', '#6d6a66'][i % 4]
      for (let s = 0; s < stack; s++) box(0.26, 0.035, 0.3, new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }), [-0.6 + i * 0.3, 0.87 + s * 0.037, (r() - 0.5) * 0.3], g)
    }
    return footprint(g, 1.6, 0.9)
  },

  mirrorStand(k) {
    const g = new THREE.Group()
    rbox(0.8, 2.0, 0.03, 0.05, k.brass, [0, 1.05, 0.02], g)
    rbox(0.74, 1.94, 0.03, 0.04, k.mirror, [0, 1.05, 0.035], g)
    return footprint(g, 0.8, 0.06)
  },

  async bench() {
    const g = new THREE.Group()
    g.add(await glb('Ottoman_01', { width: 0.9 }))
    return footprint(g, 0.9, 0.9)
  },
}

export async function buildItem(type: string, kit: Kit, p: Record<string, number | string>, ctx: { height: number; seed: number }) {
  const b = builders[type]
  if (!b) return null
  return b(kit, p, ctx)
}
