import * as THREE from 'three'
import gsap from 'gsap'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { World } from './Engine'
import type { Layout, Room, Side, Spot } from '../data/layouts'
import { isMobile, loadHDR, loadPBR, repeatSet } from './assets'
import { buildItem, createKit, type Kit } from './furniture'
import { worldBox } from './buildingModel'
import { stoneCladding } from './canvasTextures'

export interface InteriorCallbacks {
  onSelectSpot(id: string): void
  onBusy(b: boolean): void
  onHoverRoom(name: string | null, x: number, y: number): void
}

const T = 0.14 // wall thickness
// architectural-photography height: low enough that tables do not dominate a wide lens, level so verticals stay straight
const EYE = 1.42

interface Opening {
  c: number
  w: number
  y0: number
  y1: number
  fill: 'none' | 'glass' | 'slider' | 'entry' | 'storefront' | 'door'
}

interface DoorPoint {
  a: string
  b: string
  p: THREE.Vector3
}

function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}
const smooth = (a: number, b: number, t: number) => {
  const x = THREE.MathUtils.clamp((t - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}

export class InteriorWorld implements World {
  exposure = 0.86
  // neutral curve: keeps warm lamp light from going orange the way ACES does
  toneMapping: THREE.ToneMapping = THREE.NeutralToneMapping
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(70, 1, 0.05, 900)
  private sky: THREE.Texture | null = null
  private skies: Partial<Record<'day' | 'evening', { bg: THREE.Texture; env: THREE.Texture }>> = {}
  private tod: 'day' | 'evening' = 'day'
  private hemi = new THREE.HemisphereLight(0xdfe8ff, 0x6b5a48, 0.18)
  private roomLights: { l: THREE.PointLight; base: number }[] = []
  private glowMats = new Set<THREE.MeshBasicMaterial>()
  private studio = new THREE.Color('#141416')
  private outside = new THREE.Group()
  layout: Layout | null = null
  mode: 'plan' | 'walk' = 'plan'
  spot: string | null = null
  private cb: InteriorCallbacks
  private canvas: HTMLCanvasElement
  private labelLayer: HTMLElement
  private composer!: EffectComposer
  private gtao: GTAOPass | null = null
  private controls: OrbitControls
  private root = new THREE.Group()
  private solved = new Map<string, { pos: THREE.Vector3; yaw: number }>()
  private walls = new THREE.Group()
  private ceilings = new THREE.Group()
  private mountedObjs: THREE.Object3D[] = []
  private floorMeshes: THREE.Mesh[] = []
  private roomHi = new Map<string, THREE.Mesh>()
  private doors: DoorPoint[] = []
  private sun = new THREE.DirectionalLight(0xfff3e4, 2.1)
  private labels: { el: HTMLButtonElement; pos: THREE.Vector3; spot: string }[] = []
  private width = 1
  private height = 1
  private insets = { left: 0, bottom: 0 }
  private yaw = 0
  private pitch = 0
  private vyaw = 0
  private vpitch = 0
  private dragging: { x: number; y: number; moved: number; type: string } | null = null
  private pointers = new Map<number, { x: number; y: number }>()
  private pinchDist = 0
  private busy = false
  private active = false
  private ray = new THREE.Raycaster()
  private hoverRoom: string | null = null
  private cut = { v: 0.42 }
  private envReady: Promise<void>
  private buildToken = 0
  private tmpV = new THREE.Vector3()

  private renderer: THREE.WebGLRenderer
  constructor(renderer: THREE.WebGLRenderer, labelLayer: HTMLElement, cb: InteriorCallbacks) {
    this.renderer = renderer
    this.cb = cb
    this.canvas = renderer.domElement
    this.labelLayer = labelLayer
    this.camera.rotation.order = 'YXZ'
    this.scene.add(this.root)
    this.controls = new OrbitControls(this.camera, this.canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.minPolarAngle = 0.12
    this.controls.maxPolarAngle = 1.12
    this.controls.minDistance = 5
    this.controls.maxDistance = 42
    this.controls.screenSpacePanning = false
    this.controls.enabled = false
    this.controls.zoomSpeed = 0.8
    this.controls.rotateSpeed = 0.6

    this.scene.add(this.hemi)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.03
    this.sun.shadow.radius = 4
    this.scene.add(this.sun, this.sun.target)

    this.envReady = (async () => {
      const hdr = await loadHDR('/assets/hdr/kloofendal_48d_partly_cloudy_puresky_1k.hdr')
      const pm = new THREE.PMREMGenerator(renderer)
      this.scene.environment = pm.fromEquirectangular(hdr).texture
      pm.dispose()
      this.skies.day = { bg: hdr, env: this.scene.environment }
      this.scene.environmentIntensity = 0.3
      this.sky = hdr
      this.scene.background = hdr
      this.scene.backgroundBlurriness = 0.05
      this.scene.backgroundIntensity = 0.72
    })()
    // aerial perspective: invisible inside a room (<0.5% at 10 m), a soft haze over the distant city
    this.scene.fog = new THREE.FogExp2(0xc4ccd3, 0.0058)

    this.composer = new EffectComposer(renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    if (!isMobile) {
      this.gtao = new GTAOPass(this.scene, this.camera, 512, 512)
      this.gtao.blendIntensity = 0.85
      this.gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1, thickness: 1, scale: 1 })
      this.composer.addPass(this.gtao)
    }
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.1, 0.3, 1.1))
    this.composer.addPass(new OutputPass())
    window.addEventListener('keydown', this.onKey)
  }

  /* ------------------------------------------------------------------ */
  /* Build                                                               */
  /* ------------------------------------------------------------------ */

  async load(layout: Layout, progress?: (p: number) => void) {
    const token = ++this.buildToken
    await this.envReady
    this.clear()
    this.layout = layout
    const kit = await createKit(layout.palette)
    if (token !== this.buildToken) return
    this.glowMats = new Set([kit.glow, kit.glowSoft])
    progress?.(0.3)
    const H = layout.height
    const rooms = layout.rooms

    // floors & ceilings & lights
    const finishSet: Record<string, [string, number, string, number]> = {
      wood: [layout.palette.floor, layout.palette.floorScale, layout.palette.floorTint, 0.75],
      marbleTile: ['marble_tiles', 1.6, '#f3efe9', 0.35],
      stone: ['granite_tile', 1.4, '#d8d1c6', 0.7],
      bathTile: ['large_grey_tiles', 1.2, '#e8e4de', 0.4],
      polished: ['marble_tiles', 2.4, '#f2ede6', 0.28],
    }
    for (const r of rooms) {
      const [tex, scale, tint, rough] = finishSet[r.floor]
      const set = kit.floors[tex] ?? (await loadPBR(tex))
      const rs = repeatSet(set, r.w / scale, r.d / scale)
      const mat = new THREE.MeshPhysicalMaterial({
        ...rs,
        color: tint,
        roughness: rough,
        clearcoat: r.floor === 'wood' ? 0.25 : r.floor === 'polished' ? 0.6 : 0.1,
        clearcoatRoughness: 0.2,
      })
      const f = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), mat)
      f.rotation.x = -Math.PI / 2
      f.position.set(r.x + r.w / 2, 0, r.z + r.d / 2)
      f.receiveShadow = true
      f.userData.room = r.id
      this.root.add(f)
      this.floorMeshes.push(f)
      // hover highlight (plan view)
      const hi = new THREE.Mesh(
        new THREE.PlaneGeometry(r.w - 0.1, r.d - 0.1),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.35), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      )
      hi.rotation.x = -Math.PI / 2
      hi.position.set(r.x + r.w / 2, 0.02, r.z + r.d / 2)
      this.root.add(hi)
      this.roomHi.set(r.id, hi)

      // ceiling
      const outdoor = r.kind === 'balcony'
      const ceil = new THREE.Mesh(
        worldBox(r.w, 0.12, r.d, 1),
        outdoor ? new THREE.MeshStandardMaterial({ color: '#1a1a1c', roughness: 0.5 }) : kit.ceiling,
      )
      ceil.position.set(r.x + r.w / 2, H + 0.06, r.z + r.d / 2)
      ceil.castShadow = true
      ceil.receiveShadow = true
      this.ceilings.add(ceil)
      // downlights
      const nx = Math.max(1, Math.round((r.w - 0.8) / 1.6))
      const nz = Math.max(1, Math.round((r.d - 0.8) / 1.6))
      const dl = new THREE.InstancedMesh(new THREE.CircleGeometry(0.045, 20), kit.glow, nx * nz)
      const m4 = new THREE.Matrix4()
      const rx = new THREE.Matrix4().makeRotationX(Math.PI / 2)
      let k = 0
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          m4.makeTranslation(r.x + 0.4 + ((i + 0.5) * (r.w - 0.8)) / nx, H - 0.005, r.z + 0.4 + ((j + 0.5) * (r.d - 0.8)) / nz)
          m4.multiply(rx)
          dl.setMatrixAt(k++, m4)
        }
      this.ceilings.add(dl)
      // cove lighting in living spaces
      if (r.kind === 'living' || r.kind === 'master' || r.kind === 'shop') {
        const band = 0.32
        const y = H - 0.13
        const coveMat = kit.ceiling
        const addBand = (w: number, d: number, x: number, z: number) => {
          const b = new THREE.Mesh(worldBox(w, 0.14, d, 1), coveMat)
          b.position.set(x, y + 0.07, z)
          b.castShadow = true
          this.ceilings.add(b)
        }
        addBand(r.w, band, r.x + r.w / 2, r.z + band / 2)
        addBand(r.w, band, r.x + r.w / 2, r.z + r.d - band / 2)
        addBand(band, r.d - 2 * band, r.x + band / 2, r.z + r.d / 2)
        addBand(band, r.d - 2 * band, r.x + r.w - band / 2, r.z + r.d / 2)
        const strip = (w: number, d: number, x: number, z: number) => {
          const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.015, d), kit.glow)
          s.position.set(x, y + 0.005, z)
          this.ceilings.add(s)
        }
        strip(r.w - 2 * band, 0.02, r.x + r.w / 2, r.z + band)
        strip(r.w - 2 * band, 0.02, r.x + r.w / 2, r.z + r.d - band)
        strip(0.02, r.d - 2 * band, r.x + band, r.z + r.d / 2)
        strip(0.02, r.d - 2 * band, r.x + r.w - band, r.z + r.d / 2)
      }
      // warm room light
      const area = r.w * r.d
      const pl = new THREE.PointLight(0xffe3c8, (outdoor ? 0.6 : 1.2) + area * (layout.kind === 'commercial' ? 0.04 : 0.065), Math.max(r.w, r.d) * 2.2, 1.8)
      pl.position.set(r.x + r.w / 2, H - 0.45, r.z + r.d / 2)
      this.root.add(pl)
      this.roomLights.push({ l: pl, base: pl.intensity })
    }
    progress?.(0.45)
    this.buildWalls(layout, kit)
    this.root.add(this.walls, this.ceilings)
    this.buildSurroundings(layout)
    progress?.(0.55)

    // furniture
    const byId = new Map(rooms.map((r) => [r.id, r]))
    let seed = 1
    const tasks = layout.items.map(async (it) => {
      const r = byId.get(it.room)
      if (!r) return
      const obj = await buildItem(it.type, kit, it.p ?? {}, { height: H, seed: seed++ })
      if (!obj || token !== this.buildToken) return
      this.placeItem(obj, it, r)
      this.root.add(obj)
      obj.traverse((o) => {
        if (o.userData.mounted) this.mountedObjs.push(o)
      })
    })
    let done = 0
    await Promise.all(tasks.map((t) => t.then(() => progress?.(0.55 + (0.4 * ++done) / tasks.length))))
    if (token !== this.buildToken) return

    // sun from the glazed side
    const b = this.bounds()
    const c = b.getCenter(new THREE.Vector3())
    const glazedWest = layout.openings.some((o) => o.side === 'w') || layout.rooms.some((r) => r.kind === 'balcony' && r.x < c.x)
    const sx = glazedWest ? -1 : 1
    this.sun.position.set(c.x + sx * 12, 10, c.z + 9)
    this.sun.target.position.copy(c)
    const sc = this.sun.shadow.camera
    const ext = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 0.85 + 2
    sc.left = -ext
    sc.right = ext
    sc.top = ext
    sc.bottom = -ext
    sc.near = 1
    sc.far = 60
    sc.updateProjectionMatrix()
    this.sun.shadow.needsUpdate = true

    this.root.updateMatrixWorld(true)
    const t0 = performance.now()
    this.solveSpots()
    console.info(`[nova] viewpoints solved in ${Math.round(performance.now() - t0)}ms`)
    this.buildLabels()
    this.setCut(this.mode === 'plan' ? 0.42 : 1)
    this.applyTod()
  }

  private bounds() {
    const b = new THREE.Box3()
    for (const r of this.layout?.rooms ?? []) {
      b.expandByPoint(new THREE.Vector3(r.x, 0, r.z))
      b.expandByPoint(new THREE.Vector3(r.x + r.w, this.layout!.height, r.z + r.d))
    }
    return b
  }

  private clear() {
    this.labels.forEach((l) => l.el.remove())
    this.labels = []
    this.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) m.geometry?.dispose()
    })
    this.root.clear()
    this.walls = new THREE.Group()
    this.ceilings = new THREE.Group()
    this.mountedObjs = []
    this.roomLights = []
    this.floorMeshes = []
    this.roomHi.clear()
    this.doors = []
  }

  private placeItem(obj: THREE.Group, it: Layout['items'][number], r: Room) {
    const d = (obj.userData.d as number) ?? 0.5
    if (it.wall) {
      const a = it.along ?? 0.5
      const off = T / 2 + 0.01 + d / 2
      const rotBy: Record<Side, number> = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 }
      obj.rotation.y = rotBy[it.wall]
      if (it.wall === 'n') obj.position.set(r.x + a * r.w, 0, r.z + off)
      if (it.wall === 's') obj.position.set(r.x + a * r.w, 0, r.z + r.d - off)
      if (it.wall === 'w') obj.position.set(r.x + off, 0, r.z + a * r.d)
      if (it.wall === 'e') obj.position.set(r.x + r.w - off, 0, r.z + a * r.d)
    } else {
      obj.position.set(r.x + (it.fx ?? 0.5) * r.w, 0, r.z + (it.fz ?? 0.5) * r.d)
      obj.rotation.y = THREE.MathUtils.degToRad(it.rot ?? 0)
    }
  }

  /** Walls with real openings, built once per unique edge. */
  private buildWalls(layout: Layout, kit: Kit) {
    const H = layout.height
    const rooms = layout.rooms
    const eps = 1e-3
    const stone = stoneCladding(3)
    stone.map.repeat.set(1 / 1.2, 1 / 1.2)
    const cladding = new THREE.MeshStandardMaterial({ map: stone.map, roughness: 0.8 })
    const faceMat = (r: Room | null) => {
      if (!r) return cladding
      if (r.kind === 'bath') return kit.marble
      if (r.kind === 'balcony') return cladding
      return kit.plaster
    }
    const frameMat = kit.black
    type SideInfo = { c: number; a0: number; a1: number; axis: 'x' | 'z' }
    const sideInfo = (r: Room, s: Side): SideInfo => {
      if (s === 'n') return { axis: 'x', c: r.z, a0: r.x, a1: r.x + r.w }
      if (s === 's') return { axis: 'x', c: r.z + r.d, a0: r.x, a1: r.x + r.w }
      if (s === 'w') return { axis: 'z', c: r.x, a0: r.z, a1: r.z + r.d }
      return { axis: 'z', c: r.x + r.w, a0: r.z, a1: r.z + r.d }
    }
    const opposite: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' }
    // positive side room: for axis x, room south of line (its 'n' side); for axis z, room east of line (its 'w' side)
    const isPositive = (s: Side) => s === 'n' || s === 'w'

    rooms.forEach((r, i) => {
      for (const s of ['n', 's', 'e', 'w'] as Side[]) {
        const si = sideInfo(r, s)
        const shared: { j: number; o0: number; o1: number }[] = []
        rooms.forEach((q, j) => {
          if (j === i) return
          const qi = sideInfo(q, opposite[s])
          if (Math.abs(qi.c - si.c) > eps) return
          const o0 = Math.max(si.a0, qi.a0)
          const o1 = Math.min(si.a1, qi.a1)
          if (o1 - o0 > 0.05) shared.push({ j, o0, o1 })
        })
        // shared walls (built once)
        for (const sh of shared) {
          if (sh.j < i) continue
          const q = rooms[sh.j]
          const link = layout.links.find((l) => (l.a === r.id && l.b === q.id) || (l.a === q.id && l.b === r.id))
          if (link?.kind === 'none') continue
          const ops: Opening[] = []
          if (link) {
            const len = sh.o1 - sh.o0
            let at = link.at ?? 0.5
            if (layout.mirror && si.axis === 'x') at = 1 - at
            const w = Math.min(link.width, len - 0.12)
            const c = THREE.MathUtils.clamp(sh.o0 + len * at, sh.o0 + w / 2 + 0.06, sh.o1 - w / 2 - 0.06)
            if (link.kind === 'door') ops.push({ c, w, y0: 0, y1: 2.2, fill: 'door' })
            if (link.kind === 'open') ops.push({ c, w, y0: 0, y1: w > len - 0.4 ? H : Math.min(H - 0.25, 2.5), fill: 'none' })
            if (link.kind === 'slider') ops.push({ c, w, y0: 0, y1: Math.min(H - 0.2, 2.5), fill: 'slider' })
            const p = si.axis === 'x' ? new THREE.Vector3(c, EYE, si.c) : new THREE.Vector3(si.c, EYE, c)
            this.doors.push({ a: r.id, b: q.id, p })
          }
          const pos = isPositive(s) ? r : q
          const neg = isPositive(s) ? q : r
          this.wallSegment(si.axis, si.c, sh.o0, sh.o1, H, ops, faceMat(pos), faceMat(neg), frameMat, kit)
        }
        // exterior parts
        const ivals: [number, number][] = [[si.a0, si.a1]]
        for (const sh of shared) {
          for (let k = ivals.length - 1; k >= 0; k--) {
            const [a, b] = ivals[k]
            if (sh.o1 <= a || sh.o0 >= b) continue
            ivals.splice(k, 1)
            if (sh.o0 - a > 0.05) ivals.push([a, sh.o0])
            if (b - sh.o1 > 0.05) ivals.push([sh.o1, b])
          }
        }
        if (!ivals.length) continue
        ivals.sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
        if (r.kind === 'balcony') {
          for (const [a, b] of ivals) this.railing(si.axis, si.c, a, b, kit)
          continue
        }
        const ops = layout.openings.filter((o) => o.room === r.id && o.side === s)
        ivals.forEach(([a, b], idx) => {
          const list: Opening[] = []
          if (idx === 0)
            for (const o of ops) {
              const len = b - a
              const w = Math.min(o.width, len - 0.3)
              const c = THREE.MathUtils.clamp(a + len * (o.at ?? 0.5), a + w / 2 + 0.15, b - w / 2 - 0.15)
              if (o.kind === 'window') list.push({ c, w, y0: 0.55, y1: Math.min(H - 0.3, 2.45), fill: 'glass' })
              if (o.kind === 'full') list.push({ c, w, y0: 0.04, y1: H - 0.12, fill: 'glass' })
              if (o.kind === 'storefront') list.push({ c, w, y0: 0.04, y1: H - 0.45, fill: 'storefront' })
              if (o.kind === 'entry') list.push({ c, w, y0: 0, y1: 2.3, fill: 'entry' })
            }
          const pos = isPositive(s) ? r : null
          const neg = isPositive(s) ? null : r
          this.wallSegment(si.axis, si.c, a, b, H, list, faceMat(pos), faceMat(neg), frameMat, kit)
        })
      }
    })
  }

  private wallSegment(
    axis: 'x' | 'z',
    c: number,
    a0: number,
    a1: number,
    H: number,
    ops: Opening[],
    matPos: THREE.Material,
    matNeg: THREE.Material,
    frame: THREE.Material,
    kit: Kit,
  ) {
    const edge = matPos === matNeg ? matPos : kit.plaster
    const mats = axis === 'x' ? [edge, edge, edge, edge, matPos, matNeg] : [matPos, matNeg, edge, edge, edge, edge]
    const piece = (s0: number, s1: number, y0: number, y1: number) => {
      const len = s1 - s0
      if (len < 0.01 || y1 - y0 < 0.01) return
      const geo = axis === 'x' ? worldBox(len, y1 - y0, T, 1) : worldBox(T, y1 - y0, len, 1)
      const m = new THREE.Mesh(geo, mats)
      const mid = (s0 + s1) / 2
      if (axis === 'x') m.position.set(mid, (y0 + y1) / 2, c)
      else m.position.set(c, (y0 + y1) / 2, mid)
      m.castShadow = true
      m.receiveShadow = true
      this.walls.add(m)
    }
    const at = (s: number, y: number, along = 0) =>
      axis === 'x' ? new THREE.Vector3(s, y, c + along) : new THREE.Vector3(c + along, y, s)
    const addBox = (s0: number, s1: number, y0: number, y1: number, thick: number, mat: THREE.Material, off = 0) => {
      const len = s1 - s0
      const geo = axis === 'x' ? worldBox(len, y1 - y0, thick, 1) : worldBox(thick, y1 - y0, len, 1)
      const m = new THREE.Mesh(geo, mat)
      m.position.copy(at((s0 + s1) / 2, (y0 + y1) / 2, off))
      m.castShadow = false
      m.receiveShadow = true
      this.walls.add(m)
      return m
    }
    const pane = (s0: number, s1: number, y0: number, y1: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(s1 - s0, y1 - y0), kit.glass)
      p.position.copy(at((s0 + s1) / 2, (y0 + y1) / 2))
      if (axis === 'z') p.rotation.y = Math.PI / 2
      this.walls.add(p)
    }
    const sorted = [...ops].sort((a, b) => a.c - b.c)
    let cur = a0
    for (const o of sorted) {
      const s0 = o.c - o.w / 2
      const s1 = o.c + o.w / 2
      piece(cur, s0, 0, H)
      piece(s0, s1, 0, o.y0)
      piece(s0, s1, o.y1, H)
      cur = s1
      const f = 0.05
      if (o.fill === 'glass' || o.fill === 'slider' || o.fill === 'storefront') {
        addBox(s0, s0 + f, o.y0, o.y1, T * 0.6, frame)
        addBox(s1 - f, s1, o.y0, o.y1, T * 0.6, frame)
        addBox(s0, s1, o.y1 - f, o.y1, T * 0.6, frame)
        addBox(s0, s1, o.y0, o.y0 + f, T * 0.6, frame)
        const mullStep = o.fill === 'storefront' ? 1.7 : o.fill === 'slider' ? o.w / 2 : 1.4
        const n = Math.max(1, Math.round(o.w / mullStep))
        for (let i = 1; i < n; i++) {
          const s = s0 + (i * o.w) / n
          addBox(s - 0.025, s + 0.025, o.y0, o.y1, T * 0.5, frame)
        }
        if (o.fill === 'storefront') addBox(s0, s1, 2.7, 2.76, T * 0.5, frame)
        if (o.fill !== 'slider') pane(s0 + f, s1 - f, o.y0 + f, o.y1 - f)
        else {
          // slider stands open on one half
          pane(s0 + f, (s0 + s1) / 2, o.y0 + f, o.y1 - f)
        }
      } else if (o.fill === 'entry') {
        const leaf = addBox(s0 + 0.04, s1 - 0.04, 0, o.y1 - 0.02, 0.06, kit.woodDark)
        leaf.castShadow = true
        addBox(s0, s0 + 0.04, 0, o.y1, T + 0.02, kit.black)
        addBox(s1 - 0.04, s1, 0, o.y1, T + 0.02, kit.black)
        addBox(s0, s1, o.y1 - 0.04, o.y1, T + 0.02, kit.black)
        for (const sgn of [-1, 1]) addBox(s1 - 0.18, s1 - 0.15, 0.85, 1.35, 0.02, kit.brass, sgn * 0.045)
      } else if (o.fill === 'door') {
        addBox(s0 - 0.04, s0, 0, o.y1 + 0.04, T + 0.03, kit.black)
        addBox(s1, s1 + 0.04, 0, o.y1 + 0.04, T + 0.03, kit.black)
        addBox(s0 - 0.04, s1 + 0.04, o.y1, o.y1 + 0.04, T + 0.03, kit.black)
      }
    }
    piece(cur, a1, 0, H)
  }

  private railing(axis: 'x' | 'z', c: number, a0: number, a1: number, kit: Kit) {
    const len = a1 - a0
    const g = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.02), kit.glass)
    const mid = (a0 + a1) / 2
    if (axis === 'x') g.position.set(mid, 0.55, c)
    else {
      g.position.set(c, 0.55, mid)
      g.rotation.y = Math.PI / 2
    }
    this.walls.add(g)
    const cap = new THREE.Mesh(axis === 'x' ? worldBox(len, 0.04, 0.06) : worldBox(0.06, 0.04, len), kit.black)
    cap.position.set(axis === 'x' ? mid : c, 1.07, axis === 'x' ? c : mid)
    this.walls.add(cap)
    const sill = new THREE.Mesh(axis === 'x' ? worldBox(len, 0.08, 0.1) : worldBox(0.1, 0.08, len), kit.black)
    sill.position.set(axis === 'x' ? mid : c, 0.04, axis === 'x' ? c : mid)
    this.walls.add(sill)
  }

  /** Ground plane far below + street for the commercial units. */
  private buildSurroundings(layout: Layout) {
    const b = this.bounds()
    const c = b.getCenter(new THREE.Vector3())
    const y = -layout.elevation
    this.outside = new THREE.Group()
    this.root.add(this.outside)
    const g = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: '#7d806f', roughness: 1 }))
    g.rotation.x = -Math.PI / 2
    g.position.set(c.x, y - 0.05, c.z)
    g.receiveShadow = true
    this.outside.add(g)
    const street = new THREE.Mesh(new THREE.PlaneGeometry(600, 16), new THREE.MeshStandardMaterial({ color: '#3a3a3d', roughness: 0.6 }))
    street.rotation.x = -Math.PI / 2
    street.position.set(c.x, y - 0.03, b.max.z + 14)
    this.outside.add(street)
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(600, 6), new THREE.MeshStandardMaterial({ color: '#cfc7ba', roughness: 0.7 }))
    walk.rotation.x = -Math.PI / 2
    walk.position.set(c.x, y - 0.02, b.max.z + 3)
    walk.receiveShadow = true
    this.outside.add(walk)
    // distant low-rise skyline so views out of the windows read as a city
    const n = 70
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 }), n)
    const m4 = new THREE.Matrix4()
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.05
      const r = 140 + rnd() * 120
      const w = 14 + rnd() * 26
      const h = 8 + rnd() * 30
      m4.compose(
        new THREE.Vector3(c.x + Math.cos(a) * r, y + h / 2, c.z + Math.sin(a) * r),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a),
        new THREE.Vector3(w, h, w * (0.6 + rnd() * 0.6)),
      )
      inst.setMatrixAt(i, m4)
      // varied stone, render and glass tones; distance haze does the rest
      const tone = [0xc9c2b6, 0xa9a59d, 0x8e949a, 0xd8d2c6, 0x7f868d, 0xb7aa98][Math.floor(rnd() * 6)]
      inst.setColorAt(i, new THREE.Color(tone))
    }
    this.outside.add(inst)
  }

  /* ------------------------------------------------------------------ */
  /* Labels                                                              */
  /* ------------------------------------------------------------------ */

  private spotPos(s: Spot) {
    const solved = this.solved.get(s.id)
    if (solved) return solved.pos.clone()
    return this.authoredPos(s)
  }

  private authoredPos(s: Spot) {
    const r = this.layout!.rooms.find((x) => x.id === s.room)!
    return new THREE.Vector3(r.x + s.fx * r.w, EYE, r.z + s.fz * r.d)
  }

  /**
   * Viewpoint solver. Hand-placed viewpoints are fragile once rooms are scaled to the exact plan areas, so
   * every spot is re-solved against the built geometry: candidate standpoints on a grid inside the room are
   * scored by a 360° raycast depth profile — open sight lines, furniture in frame, daylight through glass,
   * nothing too close — biased towards the authored intent (e.g. "from the living room, look at the kitchen").
   */
  private solveSpots() {
    const L = this.layout!
    this.solved.clear()
    const blockers: THREE.Object3D[] = []
    const floorSet = new Set<THREE.Object3D>(this.floorMeshes)
    const hiSet = new Set<THREE.Object3D>(this.roomHi.values())
    this.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || floorSet.has(m) || hiSet.has(m)) return
      let p: THREE.Object3D | null = m
      while (p) {
        if (p === this.ceilings) return
        p = p.parent
      }
      blockers.push(m)
    })
    const isWall = (o: THREE.Object3D) => {
      let p: THREE.Object3D | null = o
      while (p) {
        if (p === this.walls) return true
        p = p.parent
      }
      return false
    }
    const isGlass = (o: THREE.Object3D) => {
      const mat = (o as THREE.Mesh).material as THREE.Material
      return !!mat && !Array.isArray(mat) && mat.transparent && (mat as THREE.MeshBasicMaterial).opacity < 0.6
    }
    // Box proxies instead of per-triangle raycasts: ~100× faster, and precise enough to judge sight lines.
    type Proxy = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; furn: boolean; glass: boolean }
    const proxies: Proxy[] = []
    const box = new THREE.Box3()
    for (const m of blockers) {
      const mesh = m as THREE.Mesh
      if (!mesh.geometry) continue
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).computeBoundingBox()
      else if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      const bb = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).boundingBox! : mesh.geometry.boundingBox!
      box.copy(bb).applyMatrix4(mesh.matrixWorld)
      if (box.isEmpty()) continue
      // exterior scenery (backdrop, ground) is not an obstacle inside the apartment
      if (box.max.x - box.min.x > 40 || box.max.z - box.min.z > 40) continue
      proxies.push({ x0: box.min.x, x1: box.max.x, y0: box.min.y, y1: box.max.y, z0: box.min.z, z1: box.max.z, furn: !isWall(mesh), glass: isGlass(mesh) && isWall(mesh) })
    }
    const N = 48
    const MAXD = 9
    type Sample = { d: number; furn: boolean; glass: boolean }
    const layerAt = (y: number) => proxies.filter((q) => q.y0 <= y && q.y1 >= y)
    // the low layer spans 0.3–0.7 m so coffee tables, ottomans and bed ends count as obstacles too
    const lo07 = proxies.filter((q) => q.y0 <= 0.7 && q.y1 >= 0.3)
    const hi145 = layerAt(1.45)
    const probe = (o: THREE.Vector3, ang: number, y: number): Sample => {
      const list = y < 1 ? lo07 : hi145
      const dx = Math.sin(ang)
      const dz = Math.cos(ang)
      const ix = 1 / (Math.abs(dx) < 1e-9 ? 1e-9 : dx)
      const iz = 1 / (Math.abs(dz) < 1e-9 ? 1e-9 : dz)
      let best = MAXD + 2
      let bestFurn = false
      let glassNear = MAXD + 2
      for (const q of list) {
        let t1 = (q.x0 - o.x) * ix
        let t2 = (q.x1 - o.x) * ix
        let tmin = Math.min(t1, t2)
        let tmax = Math.max(t1, t2)
        t1 = (q.z0 - o.z) * iz
        t2 = (q.z1 - o.z) * iz
        tmin = Math.max(tmin, Math.min(t1, t2))
        tmax = Math.min(tmax, Math.max(t1, t2))
        if (tmax < Math.max(tmin, 0)) continue
        const t = Math.max(tmin, 0)
        if (q.glass) {
          glassNear = Math.min(glassNear, t)
          continue
        }
        if (t < best) {
          best = t
          bestFurn = q.furn
        }
      }
      // a view through a window only counts a little beyond the glass: rooms, not the skyline, are the subject
      return { d: glassNear < best ? Math.min(best, glassNear + 0.8) : best, furn: bestFurn, glass: glassNear < best }
    }
    const commercial = L.kind === 'commercial'
    const eye = commercial ? 1.65 : EYE
    for (const s of L.spots) {
      const r = L.rooms.find((x) => x.id === s.room)
      if (!r) continue
      // intent: authored look target
      const ap = this.authoredPos(s)
      const intent = this.authoredLookDir(s, ap)
      const crossRoom = Array.isArray(s.look) && !!s.look[2] && s.look[2] !== s.room
      const small = r.w * r.d < 8 && L.kind !== 'commercial'
      const roomDoors = this.doors.filter((d) => d.a === r.id || d.b === r.id).map((d) => d.p)
      const inset = small ? 0.3 : Math.min(0.55, Math.min(r.w, r.d) * 0.25)
      const step = Math.max(0.3, Math.sqrt(((r.w - 2 * inset) * (r.d - 2 * inset)) / 90))
      let best = { score: -1e9, pos: ap.clone(), yaw: Math.atan2(intent.x, intent.z) }
      const cands: { x: number; z: number; out: boolean }[] = []
      for (let x = r.x + inset; x <= r.x + r.w - inset + 1e-3; x += step)
        for (let z = r.z + inset; z <= r.z + r.d - inset + 1e-3; z += step) cands.push({ x, z, out: false })
      // small rooms may also be photographed from just outside the threshold, looking in
      if (small)
        for (const d of roomDoors) {
          const onX = Math.abs(d.x - r.x) < 0.15 || Math.abs(d.x - (r.x + r.w)) < 0.15
          const nx = onX ? (d.x < r.x + r.w / 2 ? -1 : 1) : 0
          const nz = onX ? 0 : d.z < r.z + r.d / 2 ? -1 : 1
          for (const o of [0.35, 0.65, 0.95, 1.25])
            for (const lat of [-0.25, 0, 0.25]) cands.push({ x: d.x + nx * o + nz * lat, z: d.z + nz * o + nx * lat, out: true })
        }
      const centre = new THREE.Vector3(r.x + r.w / 2, 0, r.z + r.d / 2)
      // the subject of a cross-room view (e.g. the kitchen seen from the living room)
      let subject: THREE.Vector3 | null = null
      if (crossRoom && Array.isArray(s.look)) {
        const lr = L.rooms.find((x) => x.id === s.look[2])
        if (lr) subject = new THREE.Vector3(lr.x + Number(s.look[0]) * lr.w, 0, lr.z + Number(s.look[1]) * lr.d)
      }
      for (const cand of cands) {
          const { x, z } = cand
          const o = new THREE.Vector3(x, eye, z)
          if (small && !cand.out && !roomDoors.some((d) => Math.hypot(d.x - x, d.z - z) < 1.0)) continue
          const toCentre = new THREE.Vector3(centre.x - x, 0, centre.z - z).normalize()
          const lo: Sample[] = []
          const hi: Sample[] = []
          let tooClose = false
          for (let i = 0; i < N; i++) {
            const a = (i / N) * Math.PI * 2
            const l = probe(o, a, 0.7)
            const h = probe(o, a, 1.45)
            if (l.d < (small ? 0.3 : 0.55) || h.d < (small ? 0.3 : 0.55)) {
              tooClose = true
              break
            }
            lo.push(l)
            hi.push(h)
          }
          if (tooClose) continue
          // distance from the authored standpoint — keep the composition the plan intends, loosely
          const drift = Math.hypot(x - ap.x, z - ap.z) / Math.max(r.w, r.d)
          const half = small ? 5 : 6 // ±45° ≈ 90° horizontal frame (ultra-wide, still rectilinear)
          for (let c = 0; c < N; c++) {
            let open = 0
            let wsum = 0
            let furn = 0
            let glass = 0
            let centreMin = 99
            let centreGlass = 0
            let nearBlob = 0
            for (let k = -half; k <= half; k++) {
              const i = (c + k + N) % N
              const w = 1 - (Math.abs(k) / (half + 1)) * 0.6
              open += Math.min(hi[i].d, small ? MAXD : 6.5) * w
              wsum += w
              if (lo[i].furn && lo[i].d > 0.9 && lo[i].d < 6.5) furn++
              if (hi[i].glass) glass++
              if (Math.abs(k) <= 2) centreMin = Math.min(centreMin, hi[i].d, lo[i].d + (small ? 0.6 : 0.35))
              // furniture right in front of the lens anywhere in the frame reads as a blurred foreground blob
              if (!small && lo[i].d < 0.95) nearBlob++
              if (Math.abs(k) <= 2 && hi[i].glass) centreGlass++
            }
            const n = 2 * half + 1
            const yaw = (c / N) * Math.PI * 2
            const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))
            const align = dir.dot(new THREE.Vector3(intent.x, 0, intent.z).normalize())
            // a cross-room view (e.g. "the kitchen, seen from the living room") must keep its subject in frame
            if (crossRoom && align < 0.8) continue
            // every view keeps its authored subject within ~60° of the frame centre
            if (!cand.out && align < (small ? 0.5 : 0.75)) continue
            // from outside, the frame must look through the doorway into the room
            if (cand.out && dir.dot(toCentre) < 0.9) continue
            let score = (open / wsum) * 1.0 + (furn / n) * 3.0 + (glass / n) * 0.5
            score += align * (crossRoom ? 4.5 : 4.0)
            score -= drift * 2.2
            // a frame centred on a window looks out, not at the room (balconies excepted)
            if (r.kind !== 'balcony') score -= (centreGlass / 5) * 2.5
            const minC = small ? 2.2 : 2.8
            if (centreMin < minC) score -= (minC - centreMin) * 4
            score -= nearBlob * 0.6
            // ultra-wide practice: stand back near a wall so the room unfolds in front of the lens
            if (!small) {
              const back = Math.min(hi[(c + N / 2) % N].d, lo[(c + N / 2) % N].d + 0.3)
              score -= Math.max(0, back - 1.6) * 0.25
            }
            // ...and is framed from a natural distance, not from across the whole apartment
            if (subject) score -= Math.max(0, Math.hypot(subject.x - x, subject.z - z) - 4) * 1.2
            // a small room reads best from its threshold, the way it would be photographed
            if (cand.out) score += 2.5
            if (score > best.score) best = { score, pos: o, yaw }
          }
        }
      this.solved.set(s.id, { pos: best.pos, yaw: best.yaw })
    }
  }

  private spotLookDir(s: Spot) {
    const solved = this.solved.get(s.id)
    if (solved) return new THREE.Vector3(Math.sin(solved.yaw), -0.035, Math.cos(solved.yaw)).normalize()
    return this.authoredLookDir(s, this.authoredPos(s))
  }

  private authoredLookDir(s: Spot, p: THREE.Vector3) {
    const r = this.layout!.rooms.find((x) => x.id === s.room)!
    let t: THREE.Vector3
    if (Array.isArray(s.look)) {
      const lr = (s.look[2] && this.layout!.rooms.find((x) => x.id === s.look[2])) || r
      t = new THREE.Vector3(lr.x + Number(s.look[0]) * lr.w, EYE - 0.3, lr.z + Number(s.look[1]) * lr.d)
    }
    else {
      const d = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[s.look]
      t = p.clone().add(new THREE.Vector3(d[0], -0.15, d[1]))
    }
    return t.sub(p).normalize()
  }

  private buildLabels() {
    const L = this.layout!
    for (const s of L.spots) {
      const el = document.createElement('button')
      el.className = 'room-label'
      el.innerHTML = `<span class="dot"></span><span class="txt">${s.name}</span>`
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        if (!this.busy) this.cb.onSelectSpot(s.id)
      })
      this.labelLayer.appendChild(el)
      this.labels.push({ el, pos: this.spotPos(s).setY(this.layout!.kind === 'commercial' ? 1.2 : 0.9), spot: s.id })
    }
  }

  private updateLabels() {
    if (!this.layout) return
    const w = this.width
    const h = this.height
    const curRoom = this.spot ? this.layout.spots.find((s) => s.id === this.spot)?.room : null
    const placed: [number, number][] = []
    for (const l of this.labels) {
      let show = this.active && !this.busy && l.spot !== this.spot
      const sp = this.layout.spots.find((s) => s.id === l.spot)!
      const p = this.tmpV
      if (this.mode === 'walk' && curRoom) {
        if (sp.room === curRoom) p.copy(l.pos).setY(1.15)
        else {
          // anchor at the doorway leading towards that room
          const path = this.findPath(curRoom, sp.room)
          const door = path[0]
          if (!door) show = false
          // a doorway right beside the camera (threshold views) would pile every label up in frame
          else if (Math.hypot(door.x - this.camera.position.x, door.z - this.camera.position.z) < 1.4) show = false
          else p.copy(door).setY(1.55)
        }
      } else p.copy(l.pos)
      if (show) {
        p.project(this.camera)
        if (p.z > 1 || p.z < -1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) show = false
        else {
          // declutter: rooms reached through the same doorway stack instead of overlapping
          const x = ((p.x + 1) / 2) * w
          let y = ((1 - p.y) / 2) * h
          for (let i = 0; i < placed.length; i++) {
            const q = placed[i]
            if (Math.abs(q[0] - x) < 150 && Math.abs(q[1] - y) < 40) {
              y = q[1] + 44
              i = -1
            }
          }
          placed.push([x, y])
          l.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
        }
      }
      l.el.classList.toggle('show', show)
      l.el.classList.toggle('walk', this.mode === 'walk')
    }
  }

  /* ------------------------------------------------------------------ */
  /* Camera modes                                                        */
  /* ------------------------------------------------------------------ */

  setInsets(left: number, bottom: number) {
    this.insets = { left, bottom }
    this.applyOffset()
  }

  private applyOffset() {
    const { left, bottom } = this.mode === 'plan' ? this.insets : { left: 0, bottom: 0 }
    if (left || bottom) this.camera.setViewOffset(this.width, this.height, -left / 2, bottom / 2, this.width, this.height)
    else this.camera.clearViewOffset()
    this.camera.updateProjectionMatrix()
  }

  private planPose() {
    const b = this.bounds()
    const c = b.getCenter(new THREE.Vector3())
    const size = b.getSize(new THREE.Vector3())
    const fov = THREE.MathUtils.degToRad(40)
    const effW = this.width - this.insets.left
    const effH = this.height - this.insets.bottom
    const aspect = Math.max(0.4, effW / Math.max(1, effH))
    const hFrac = effH / this.height
    const r = Math.max(size.x, size.z) / 2 + 0.8
    const dist = Math.max(r / Math.tan(fov / 2), r / (Math.tan(fov / 2) * aspect)) / hFrac * 1.05
    const target = c.clone().setY(0)
    const pos = target.clone().add(new THREE.Vector3(0, Math.cos(0.62) * dist, Math.sin(0.62) * dist))
    return { pos, target, fov: 40 }
  }

  private setCut(v: number) {
    this.cut.v = v
    this.walls.scale.y = v
    const showMounted = v > 0.9
    for (const o of this.mountedObjs) o.visible = showMounted
  }

  private setCeilings(on: boolean) {
    this.ceilings.visible = on
  }

  /** Plan view sits on a dark studio backdrop; walking shows sky and city. */
  private setBackdrop(walk: boolean) {
    this.outside.visible = walk
    this.scene.background = walk && this.sky ? this.sky : this.studio
  }

  /**
   * Time of day inside: a real lighting change, not a filter. Day = overcast-bright sky HDR, high sun, lamps low.
   * Evening = the sunset sky HDR (sky + reflections), low warm sun, lamps and coves carrying the room.
   */
  async setTimeOfDay(t: 'day' | 'evening') {
    this.tod = t
    if (t === 'evening' && !this.skies.evening) {
      const hdr = await loadHDR('/assets/hdr/belfast_sunset_puresky_1k.hdr')
      const pm = new THREE.PMREMGenerator(this.renderer)
      this.skies.evening = { bg: hdr, env: pm.fromEquirectangular(hdr).texture }
      pm.dispose()
    }
    if (this.tod === t) this.applyTod()
  }

  private applyTod() {
    const ev = this.tod === 'evening'
    const sky = this.skies[this.tod]
    if (sky) {
      this.sky = sky.bg
      this.scene.environment = sky.env
      if (this.scene.background !== this.studio) this.scene.background = sky.bg
    }
    this.scene.environmentIntensity = ev ? 0.16 : 0.42
    this.scene.backgroundIntensity = ev ? 0.55 : 0.72
    this.sun.color.set(ev ? 0xffb98a : 0xfff3e4)
    this.sun.intensity = ev ? 0.55 : 2.1
    const b = this.layout ? this.bounds().getCenter(new THREE.Vector3()) : new THREE.Vector3()
    const dx = Math.sign(this.sun.position.x - b.x) || 1
    this.sun.position.set(b.x + dx * 14, ev ? 3.2 : 10, b.z + 9)
    this.sun.shadow.needsUpdate = true
    this.hemi.intensity = ev ? 0.1 : 0.3
    this.hemi.color.set(ev ? 0xc9b6c8 : 0xdfe8ff)
    for (const { l, base } of this.roomLights) l.intensity = base * (ev ? 1.15 : 0.55)
    for (const m of this.glowMats) m.color.multiplyScalar(1 / (m.userData.k ?? 1)).multiplyScalar((m.userData.k = ev ? 1 : 0.7))
    ;(this.scene.fog as THREE.FogExp2).color.set(ev ? 0x8e8a92 : 0xc4ccd3)
  }

  /** Cut-away 3D floor plan (dollhouse) of the space. */
  async showPlan(animate: boolean) {
    if (!this.layout) return
    this.setBusy(true)
    const pose = this.planPose()
    this.spot = null
    const prevMode = this.mode
    this.mode = 'plan'
    this.applyOffset()
    this.setCeilings(false)
    if (!animate || prevMode !== 'walk') {
      this.setBackdrop(false)
      this.camera.fov = pose.fov
      this.camera.updateProjectionMatrix()
      if (animate) {
        // drift-in reveal
        const from = pose.pos.clone().add(new THREE.Vector3(0, 6, 6))
        this.camera.position.copy(from)
        this.camera.lookAt(pose.target)
        this.setCut(0.42)
        await new Promise<void>((res) =>
          gsap.to(this.camera.position, {
            x: pose.pos.x,
            y: pose.pos.y,
            z: pose.pos.z,
            duration: 1.6,
            ease: 'power3.out',
            onUpdate: () => this.camera.lookAt(pose.target),
            onComplete: () => res(),
          }),
        )
      } else {
        this.camera.position.copy(pose.pos)
        this.camera.lookAt(pose.target)
        this.setCut(0.42)
      }
    } else {
      // rise out of the room
      const start = this.camera.position.clone()
      const qs = this.camera.quaternion.clone()
      const dummy = new THREE.PerspectiveCamera() // cameras look down -z: use camera lookAt semantics
      dummy.position.copy(pose.pos)
      dummy.lookAt(pose.target)
      const qe = dummy.quaternion.clone()
      const mid = start.clone().lerp(pose.pos, 0.35).setY(this.layout.height + 3)
      const curve = new THREE.CatmullRomCurve3([start, mid, pose.pos])
      const st = { t: 0, fov: this.camera.fov }
      await new Promise<void>((res) =>
        gsap.to(st, {
          t: 1,
          fov: pose.fov,
          duration: 2.0,
          ease: 'none',
          onUpdate: () => {
            const e = easeInOut(st.t)
            curve.getPoint(e, this.camera.position)
            this.camera.quaternion.slerpQuaternions(qs, qe, smooth(0, 0.85, e))
            this.camera.fov = st.fov
            this.camera.updateProjectionMatrix()
            this.setCut(1 - 0.58 * smooth(0.1, 0.7, e))
          },
          onComplete: () => res(),
        }),
      )
      this.setBackdrop(false)
    }
    this.controls.target.copy(pose.target)
    this.controls.enabled = this.active
    this.controls.update()
    this.setBusy(false)
  }

  private findPath(from: string, to: string): THREE.Vector3[] {
    if (from === to) return []
    const prev = new Map<string, { room: string; door: THREE.Vector3 }>()
    const q = [from]
    const seen = new Set([from])
    while (q.length) {
      const cur = q.shift()!
      if (cur === to) break
      for (const d of this.doors) {
        const nxt = d.a === cur ? d.b : d.b === cur ? d.a : null
        if (!nxt || seen.has(nxt)) continue
        seen.add(nxt)
        prev.set(nxt, { room: cur, door: d.p })
        q.push(nxt)
      }
    }
    const path: THREE.Vector3[] = []
    let n = to
    while (n !== from) {
      const p = prev.get(n)
      if (!p) return []
      path.unshift(p.door.clone())
      n = p.room
    }
    return path
  }

  /** Walk to a viewpoint (from the plan or from another room). */
  async goSpot(id: string, animate: boolean) {
    const L = this.layout
    if (!L) return
    const s = L.spots.find((x) => x.id === id) ?? L.spots[0]
    this.setBusy(true)
    this.controls.enabled = false
    const target = this.spotPos(s)
    if (L.kind === 'commercial') target.y = 1.65
    const dir = this.spotLookDir(s)
    const dummy = new THREE.PerspectiveCamera() // cameras look down -z: use camera lookAt semantics
    dummy.position.copy(target)
    dummy.lookAt(target.clone().add(dir))
    const qe = dummy.quaternion.clone()
    const prevMode = this.mode
    const prevSpot = this.spot ? L.spots.find((x) => x.id === this.spot) : null
    this.mode = 'walk'
    this.spot = s.id
    this.applyOffset()
    const sr = L.rooms.find((x) => x.id === s.room)
    const smallRoom = !!sr && sr.w * sr.d < 8 && L.kind !== 'commercial'
    const fovEnd = this.walkFov(smallRoom)
    this.setBackdrop(true)
    if (!animate) {
      this.setCut(1)
      this.setCeilings(true)
      this.camera.position.copy(target)
      this.camera.quaternion.copy(qe)
      this.camera.fov = fovEnd
      this.camera.updateProjectionMatrix()
    } else {
      const start = this.camera.position.clone()
      const qs = this.camera.quaternion.clone()
      let pts: THREE.Vector3[]
      if (prevMode === 'plan' || !prevSpot) {
        pts = [start, target.clone().add(new THREE.Vector3(0, L.height + 2.5, 2.5)), target]
      } else {
        const via = this.findPath(prevSpot.room, s.room)
        pts = [start, ...via, target]
      }
      if (pts.length === 2) pts.splice(1, 0, start.clone().lerp(target, 0.5))
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
      const len = curve.getLength()
      const fromPlan = prevMode === 'plan'
      const duration = fromPlan ? 2.3 : THREE.MathUtils.clamp(0.9 + len * 0.22, 1.1, 2.6)
      const st = { t: 0, fov: this.camera.fov }
      const look = new THREE.PerspectiveCamera()
      if (fromPlan) this.setCeilings(false)
      await new Promise<void>((res) =>
        gsap.to(st, {
          t: 1,
          fov: fovEnd,
          duration,
          ease: 'none',
          onUpdate: () => {
            const e = easeInOut(st.t)
            curve.getPointAt(e, this.camera.position)
            if (fromPlan) {
              this.camera.quaternion.slerpQuaternions(qs, qe, smooth(0.15, 0.95, e))
              this.setCut(0.42 + 0.58 * smooth(0.35, 0.9, e))
              if (e > 0.82 && !this.ceilings.visible) this.setCeilings(true)
            } else {
              const tan = curve.getTangentAt(Math.min(0.999, e)).setY(0)
              if (tan.lengthSq() > 1e-6) {
                look.position.copy(this.camera.position)
                look.lookAt(this.camera.position.clone().add(tan))
              } else look.quaternion.copy(qe)
              const q = qs.clone().slerp(look.quaternion, smooth(0, 0.3, e))
              q.slerp(qe, smooth(0.6, 1, e))
              this.camera.quaternion.copy(q)
            }
            this.camera.fov = st.fov
            this.camera.updateProjectionMatrix()
          },
          onComplete: () => res(),
        }),
      )
      this.setCeilings(true)
      this.setCut(1)
    }
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ')
    this.yaw = e.y
    this.pitch = e.x
    this.vyaw = this.vpitch = 0
    this.setBusy(false)
  }

  zoom(delta: number) {
    if (this.mode === 'walk') {
      this.camera.fov = THREE.MathUtils.clamp(this.camera.fov + delta, 30, 95)
      this.camera.updateProjectionMatrix()
    } else {
      const d = this.camera.position.distanceTo(this.controls.target)
      const nd = THREE.MathUtils.clamp(d * (1 + delta / 40), this.controls.minDistance, this.controls.maxDistance)
      this.camera.position.sub(this.controls.target).setLength(nd).add(this.controls.target)
    }
  }

  private setBusy(b: boolean) {
    this.busy = b
    this.cb.onBusy(b)
  }

  /* ------------------------------------------------------------------ */
  /* Input                                                               */
  /* ------------------------------------------------------------------ */

  onPointerDown(e: PointerEvent) {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()]
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y)
    }
    this.dragging = { x: e.clientX, y: e.clientY, moved: 0, type: e.pointerType }
  }

  onPointerMove(e: PointerEvent, ndc: THREE.Vector2) {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.mode === 'walk' && !this.busy) {
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (this.pinchDist) this.zoom((this.pinchDist - d) * 0.12)
        this.pinchDist = d
        return
      }
      if (this.dragging) {
        const dx = e.clientX - this.dragging.x
        const dy = e.clientY - this.dragging.y
        this.dragging.x = e.clientX
        this.dragging.y = e.clientY
        this.dragging.moved += Math.abs(dx) + Math.abs(dy)
        const k = (0.0042 * this.camera.fov) / 70
        this.vyaw = dx * k
        this.vpitch = dy * k
        this.yaw += this.vyaw
        this.pitch = THREE.MathUtils.clamp(this.pitch + this.vpitch, -1.35, 1.35)
      }
    } else if (this.mode === 'plan' && !this.busy && e.pointerType === 'mouse' && !this.dragging) {
      const r = this.pickRoom(ndc)
      this.setHoverRoom(r, e.clientX, e.clientY)
    } else if (this.dragging) this.dragging.moved += Math.abs(e.movementX) + Math.abs(e.movementY)
  }

  onPointerUp(e: PointerEvent, ndc: THREE.Vector2) {
    this.pointers.delete(e.pointerId)
    if (this.pointers.size < 2) this.pinchDist = 0
    const d = this.dragging
    this.dragging = null
    if (!d || this.busy) return
    if (this.mode === 'plan' && d.moved < 8) {
      const room = this.pickRoom(ndc)
      if (room) {
        const sp = this.layout!.spots.find((s) => s.room === room && s.id === room) ?? this.layout!.spots.find((s) => s.room === room)
        if (sp) this.cb.onSelectSpot(sp.id)
      }
    }
  }

  onPointerLeave() {
    this.setHoverRoom(null, 0, 0)
  }

  onWheel(e: WheelEvent) {
    if (this.mode === 'walk' && !this.busy) this.zoom(e.deltaY * 0.03)
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.active || this.mode !== 'walk' || this.busy) return
    const tgt = e.target as HTMLElement
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return
    if (e.key === 'ArrowLeft') this.vyaw = 0.03
    if (e.key === 'ArrowRight') this.vyaw = -0.03
    if (e.key === 'ArrowUp') this.vpitch = 0.02
    if (e.key === 'ArrowDown') this.vpitch = -0.02
    if (e.key === '+' || e.key === '=') this.zoom(-5)
    if (e.key === '-') this.zoom(5)
  }

  private pickRoom(ndc: THREE.Vector2): string | null {
    this.ray.setFromCamera(ndc, this.camera)
    const hit = this.ray.intersectObjects(this.floorMeshes, false)[0]
    return (hit?.object.userData.room as string) ?? null
  }

  private setHoverRoom(id: string | null, x: number, y: number) {
    if (id !== this.hoverRoom) {
      if (this.hoverRoom) gsap.to(this.roomHi.get(this.hoverRoom)!.material as THREE.MeshBasicMaterial, { opacity: 0, duration: 0.25 })
      if (id) gsap.to(this.roomHi.get(id)!.material as THREE.MeshBasicMaterial, { opacity: 0.16, duration: 0.25 })
      this.hoverRoom = id
      this.canvas.style.cursor = id ? 'pointer' : 'grab'
    }
    const name = id ? this.layout?.rooms.find((r) => r.id === id)?.name ?? null : null
    this.cb.onHoverRoom(name, x, y)
  }

  /* ------------------------------------------------------------------ */

  /**
   * Compile this space's shaders before it is shown, using the GPU's parallel compile where available, so entering
   * a room does not stall the first frames. The program variants match what the composer renders (into a target).
   */
  async prewarm(renderer: THREE.WebGLRenderer) {
    const prev = renderer.getRenderTarget()
    const ceil = this.ceilings.visible
    const outside = this.outside.visible
    this.ceilings.visible = true
    this.outside.visible = true
    renderer.setRenderTarget(this.composer.readBuffer)
    let p: Promise<unknown>
    try {
      p = renderer.compileAsync(this.scene, this.camera)
    } finally {
      renderer.setRenderTarget(prev)
      this.ceilings.visible = ceil
      this.outside.visible = outside
    }
    await p
  }

  /** Ultra-wide ("0.5x") walk lens: a fixed horizontal angle (≈92°, ≈100° in small rooms) converted to the
   *  vertical fov three.js uses, clamped so wide monitors don't stretch the edges and phones stay usable. */
  private walkFov(small: boolean) {
    const aspect = this.width / Math.max(1, this.height)
    if (aspect < 0.8) return small ? 92 : 88
    const h = THREE.MathUtils.degToRad(small ? 100 : 92)
    const v = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(h / 2) / aspect))
    return THREE.MathUtils.clamp(v, 56, small ? 80 : 74)
  }

  resize(w: number, h: number) {
    this.width = w
    this.height = h
    this.camera.aspect = w / h
    this.applyOffset()
    this.composer.setSize(w, h)
    this.gtao?.setSize(w, h)
  }

  setActive(a: boolean) {
    this.active = a
    this.controls.enabled = a && this.mode === 'plan' && !this.busy
    if (!a) {
      this.labels.forEach((l) => l.el.classList.remove('show'))
      this.setHoverRoom(null, 0, 0)
    }
    this.canvas.style.cursor = a ? 'grab' : 'default'
  }

  render(_r: THREE.WebGLRenderer, dt: number) {
    if (this.mode === 'plan' && !this.busy) this.controls.update()
    if (this.mode === 'walk' && !this.busy) {
      if (!this.dragging) {
        this.yaw += this.vyaw
        this.pitch = THREE.MathUtils.clamp(this.pitch + this.vpitch, -1.35, 1.35)
        const damp = Math.exp(-dt * 5)
        this.vyaw *= damp
        this.vpitch *= damp
      }
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    }
    this.updateLabels()
    this.composer.render(dt)
  }

  dispose() {
    window.removeEventListener('keydown', this.onKey)
    this.clear()
    this.controls.dispose()
  }
}
