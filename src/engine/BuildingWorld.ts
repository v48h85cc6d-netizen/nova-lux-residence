import * as THREE from 'three'
import gsap from 'gsap'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { World } from './Engine'
import { buildBuilding, type BuildingModel } from './buildingModel'
import { isMobile, loadHDR, loadTexture } from './assets'
import {
  TOP_LEVEL,
  aptName,
  placementOf,
  BUILDING,
  COMMERCIAL_UNITS,
  FLOORS,
  LOBBY_POLY,
  UNIT_POLYS,
  levelBase,
  levelHeight,
  planToWorld,
  roofY,
  type Poly,
} from '../data/project'

export interface HoverInfo {
  id: string
  title: string
  subtitle?: string
  x: number
  y: number
  touch?: boolean
}

export interface BuildingCallbacks {
  onHover(h: HoverInfo | null): void
  onSelect(id: string): void
  onBusy(b: boolean): void
}

type Mode = 'intro' | 'facade' | 'level'

const FZ = BUILDING.depth / 2
const LIFT = 46

const hiVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
const hiFrag = /* glsl */ `
varying vec2 vUv;
uniform float uOpacity; uniform float uTime; uniform vec2 uSize; uniform vec3 uColor;
void main(){
  vec2 m = vUv * uSize;
  float e = min(min(m.x, uSize.x - m.x), min(m.y, uSize.y - m.y));
  float line = smoothstep(0.07, 0.0, e);
  float glow = smoothstep(0.9, 0.0, e) * 0.35;
  float sweep = smoothstep(0.35, 0.0, abs(fract(vUv.x * 0.6 - uTime * 0.18) - 0.5) * uSize.x * 0.2) * 0.12;
  float a = (0.07 + line * 0.95 + glow + sweep) * uOpacity;
  gl_FragColor = vec4(uColor * a, a);
}`

interface Hotspot {
  id: string
  title: string
  subtitle: string
  mesh: THREE.Mesh
  w: number
  h: number
}

interface PlanLayer {
  level: number
  group: THREE.Group
  regions: { id: string; title: string; subtitle: string; fill: THREE.Mesh; line: THREE.LineLoop; center: THREE.Vector3; selectable: boolean }[]
}

export class BuildingWorld implements World {
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(32, 1, 0.5, 2000)
  model!: BuildingModel
  composer!: EffectComposer
  bloom!: UnrealBloomPass
  mode: Mode = 'intro'
  level = -1
  focus: string | null = null
  private cb: BuildingCallbacks
  private rig = { px: -70, py: 3, pz: 170, tx: 0, ty: 13, tz: 0 }
  private sway = new THREE.Vector2()
  private swayTarget = new THREE.Vector2()
  private ray = new THREE.Raycaster()
  private hotspots: Hotspot[] = []
  private hi!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private hovered: string | null = null
  private plans = new Map<number, PlanLayer>()
  private time = 0
  private width = 1
  private height = 1
  private insets = { left: 0, bottom: 0, right: 0 }
  private introTl: gsap.core.Timeline | null = null
  private down: { x: number; y: number; t: number; type: string } | null = null
  private ledBase: THREE.Color[] = []
  private lightLevel = { v: 1 }
  private camTween: gsap.core.Tween | null = null

  constructor(cb: BuildingCallbacks) {
    this.cb = cb
  }

  async init(renderer: THREE.WebGLRenderer, progress: (p: number, label: string) => void) {
    progress(0.1, 'Lighting the evening sky')
    const hdr = await loadHDR(isMobile ? '/assets/hdr/belfast_sunset_puresky_1k.hdr' : '/assets/hdr/belfast_sunset_puresky_2k.hdr')
    const pmrem = new THREE.PMREMGenerator(renderer)
    const env = pmrem.fromEquirectangular(hdr).texture
    pmrem.dispose()
    this.scene.environment = env
    this.scene.environmentIntensity = 0.35
    this.scene.background = hdr
    this.scene.backgroundIntensity = 0.32
    this.scene.backgroundRotation.set(0, 0.35, 0)
    this.scene.environmentRotation.set(0, 0.35, 0)
    this.scene.fog = new THREE.Fog(0x4a4658, 70, 330)

    progress(0.35, 'Raising the façade')
    this.model = await buildBuilding()
    this.scene.add(this.model.root)
    this.ledBase = this.model.ledMaterials.map((m) => m.color.clone())

    // lighting: dusk sky + warm façade light
    this.scene.add(new THREE.HemisphereLight(0x8f97c9, 0x2c2219, 0.45))
    const key = new THREE.DirectionalLight(0xffc8a0, 0.35)
    key.position.set(-40, 50, 30)
    this.scene.add(key)
    const fill = new THREE.DirectionalLight(0x9db0ff, 0.15)
    fill.position.set(50, 30, 60)
    this.scene.add(fill)
    for (let l = 0; l <= TOP_LEVEL; l++) {
      const y = levelBase(l) + levelHeight(l) * 0.75
      for (const x of [-8, 0, 8]) {
        const p = new THREE.PointLight(0xffb873, 2.2, 9, 2)
        p.position.set(x, y, FZ + 2.2)
        this.model.levels[l].group.add(p)
      }
    }

    progress(0.6, 'Preparing floor plans')
    this.buildHotspots()
    await this.buildPlans()

    // highlight overlay
    this.hi = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        vertexShader: hiVert,
        fragmentShader: hiFrag,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uSize: { value: new THREE.Vector2(1, 1) },
          uColor: { value: new THREE.Color(1.0, 0.78, 0.42) },
        },
      }),
    )
    this.hi.renderOrder = 10
    this.hi.visible = false
    this.scene.add(this.hi)

    // post
    this.composer = new EffectComposer(renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), isMobile ? 0.45 : 0.55, 0.45, 1.0)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())

    // warm up GPU programs
    renderer.compile(this.scene, this.camera)
    progress(0.9, 'Final touches')
    this.applyRig()
  }

  /* ---------------------------------------------------------------- */
  /* Build interactive elements                                        */
  /* ---------------------------------------------------------------- */

  private buildHotspots() {
    const mk = (id: string, title: string, subtitle: string, x0: number, x1: number, y0: number, y1: number, z: number) => {
      const w = x1 - x0
      const h = y1 - y0
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ visible: false }))
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, z)
      mesh.userData.id = id
      this.scene.add(mesh)
      this.hotspots.push({ id, title, subtitle, mesh, w, h })
    }
    for (const f of FLOORS) {
      const b = levelBase(f.level)
      mk(`floor-${f.level}`, f.name, `${f.apartments.length} Apartments · ${f.totalArea} m²`, -13.3, 13.3, b, b + BUILDING.floorHeight, FZ + 1.6)
    }
    const g = BUILDING.groundHeight
    mk('unit-1', COMMERCIAL_UNITS[0].name, `${COMMERCIAL_UNITS[0].area} m² · Ground Floor`, -12.7, -2.95, 0, g, FZ + 0.6)
    mk('unit-2', COMMERCIAL_UNITS[1].name, `${COMMERCIAL_UNITS[1].area} m² · Ground Floor`, 2.95, 12.7, 0, g, FZ + 0.6)
    mk('lobby', 'Private Residential Entrance', 'Lobby · Elevator · Staircase', -2.9, 2.9, 0, 3.9, FZ + 1.95)
  }

  private async buildPlans() {
    const shapeFrom = (level: number, poly: Poly) => {
      const s = new THREE.Shape()
      poly.forEach(([u, v], i) => {
        const [x, z] = planToWorld(level, u, v)
        if (i === 0) s.moveTo(x, -z)
        else s.lineTo(x, -z)
      })
      return s
    }
    const center = (level: number, poly: Poly, y: number) => {
      let cu = 0
      let cv = 0
      poly.forEach(([u, v]) => {
        cu += u
        cv += v
      })
      const [x, z] = planToWorld(level, cu / poly.length, cv / poly.length)
      return new THREE.Vector3(x, y, z)
    }
    for (let level = 0; level <= TOP_LEVEL; level++) {
      const group = new THREE.Group()
      group.visible = false
      const base = levelBase(level) + (level === 0 ? 0.16 : 0.34)
      const tex = await loadTexture(level === 0 ? '/assets/ref/plancrop-0.webp' : `/assets/ref/plancrop-${level}.webp`, true)
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
      tex.anisotropy = 16
      const P = placementOf(level)
      const planeMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(0.92, 0.92, 0.92) })
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(P.width, P.depth), planeMat)
      plane.rotation.x = -Math.PI / 2
      plane.position.set(P.cx, base, P.cz)
      plane.renderOrder = 3
      group.add(plane)
      // dark slab beneath to frame the plan
      const under = new THREE.Mesh(
        new THREE.PlaneGeometry(BUILDING.width + 2, BUILDING.depth + 4),
        new THREE.MeshBasicMaterial({ color: 0x111113 }),
      )
      under.rotation.x = -Math.PI / 2
      under.position.set(0, base - 0.02, 0.5)
      group.add(under)

      const regions: PlanLayer['regions'] = []
      const addRegion = (id: string, title: string, subtitle: string, poly: Poly, selectable = true) => {
        const shape = shapeFrom(level, poly)
        const fill = new THREE.Mesh(
          new THREE.ShapeGeometry(shape),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(1.0, 0.75, 0.36),
            transparent: true,
            opacity: 0,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            toneMapped: false,
          }),
        )
        fill.rotation.x = -Math.PI / 2
        fill.position.y = base + 0.03
        fill.renderOrder = 4
        fill.userData.id = id
        const pts = poly.map(([u, v]) => {
          const [x, z] = planToWorld(level, u, v)
          return new THREE.Vector3(x, base + 0.05, z)
        })
        const line = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 1.15, 0.55), transparent: true, opacity: 0, toneMapped: false }),
        )
        line.renderOrder = 5
        group.add(fill, line)
        regions.push({ id, title, subtitle, fill, line, center: center(level, poly, base), selectable })
      }
      if (level === 0) {
        addRegion('unit-1', 'Commercial Unit 1', '185 m² · Select to explore', UNIT_POLYS[1])
        addRegion('unit-2', 'Commercial Unit 2', '195 m² · Select to explore', UNIT_POLYS[2])
        addRegion('lobby', 'Private Residential Lobby', 'Separate entrance · Elevator · Staircase', LOBBY_POLY, false)
      } else {
        const f = FLOORS[level - 1]
        for (const a of f.apartments)
          addRegion(`apt-${a.id}`, aptName(level, a.id), `${a.area} m² · ${f.name}${f.conceptual ? ' · conceptual' : ''}`, f.polys[a.id])
      }
      this.model.levels[level].group.add(group)
      // plan group lives inside its level so it travels with it
      this.plans.set(level, { level, group, regions })
    }
  }

  /* ---------------------------------------------------------------- */
  /* Camera                                                            */
  /* ---------------------------------------------------------------- */

  /** Compile every material once (plan layers included, though hidden) so the first transition is smooth. */
  async prewarm(renderer: THREE.WebGLRenderer) {
    const hidden: THREE.Object3D[] = []
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o)
        o.visible = true
      }
    })
    try {
      await renderer.compileAsync(this.scene, this.camera)
    } finally {
      hidden.forEach((o) => (o.visible = false))
    }
  }

  setInsets(left: number, bottom: number, right = 0) {
    this.insets = { left, bottom, right }
    this.applyViewOffset()
  }

  private applyViewOffset() {
    const { left, bottom, right } = this.insets
    if (left || bottom || right) this.camera.setViewOffset(this.width, this.height, -(left - right) / 2, bottom / 2, this.width, this.height)
    else this.camera.clearViewOffset()
    this.camera.updateProjectionMatrix()
  }

  private effAspect() {
    return Math.max(0.3, (this.width - this.insets.left - this.insets.right) / Math.max(1, this.height - this.insets.bottom))
  }

  private fitDistance(halfW: number, halfH: number) {
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    const hFrac = (this.height - this.insets.bottom) / this.height
    return Math.max(halfH / (t * hFrac), halfW / (t * hFrac * this.effAspect()))
  }

  facadeRig() {
    const d = this.fitDistance(17.5, 14)
    return { px: 0, py: 10.5, pz: FZ + d, tx: 0, ty: 11.4, tz: 0 }
  }

  private floorFrontRig(level: number) {
    const b = levelBase(level) + levelHeight(level) / 2
    const d = this.fitDistance(16, 6)
    return { px: 0, py: b + 1.2, pz: FZ + d, tx: 0, ty: b, tz: FZ }
  }

  private levelTopRig(level: number) {
    const b = levelBase(level)
    const d = this.fitDistance(14.2, 12.6)
    return { px: 0, py: b + d * 0.94, pz: 2 + d * 0.33, tx: 0, ty: b, tz: 1.6 }
  }

  private focusRig(level: number, id: string) {
    const r = this.plans.get(level)?.regions.find((x) => x.id === id)
    if (!r) return this.levelTopRig(level)
    const d = this.fitDistance(6.5, 6)
    return { px: r.center.x, py: r.center.y + d * 0.95, pz: r.center.z + d * 0.25, tx: r.center.x, ty: r.center.y, tz: r.center.z }
  }

  private storefrontRig(unit: 1 | 2) {
    const x = unit === 1 ? -7.7 : 7.7
    return { px: x, py: 1.7, pz: FZ + 1.4, tx: x, ty: 1.6, tz: FZ - 3 }
  }

  private applyRig() {
    const r = this.rig
    const s = this.mode === 'facade' && !isMobile ? 1 : 0
    this.camera.position.set(r.px + this.sway.x * 1.4 * s, r.py + this.sway.y * 0.7 * s, r.pz)
    this.camera.lookAt(r.tx, r.ty, r.tz)
  }

  private tweenRig(target: typeof this.rig, duration: number, ease = 'power3.inOut'): Promise<void> {
    this.camTween?.kill()
    return new Promise((res) => {
      this.camTween = gsap.to(this.rig, { ...target, duration, ease, onComplete: () => res() })
    })
  }

  /* ---------------------------------------------------------------- */
  /* Intro                                                             */
  /* ---------------------------------------------------------------- */

  playIntro(onDone: () => void) {
    this.mode = 'intro'
    this.setLights(0.08)
    const end = this.facadeRig()
    Object.assign(this.rig, { px: -62, py: 2.2, pz: FZ + 175, tx: 6, ty: 16, tz: 0 })
    this.camera.fov = 30
    this.camera.updateProjectionMatrix()
    const tl = gsap.timeline({
      onComplete: () => {
        this.introTl = null
        this.mode = 'facade'
        onDone()
      },
    })
    tl.to(this.rig, { px: -20, py: 4.5, pz: FZ + 80, tx: 2, ty: 12, tz: 0, duration: 3.6, ease: 'sine.inOut' })
    tl.to(this.rig, { ...end, duration: 3.4, ease: 'power2.inOut' })
    tl.to(this.lightLevel, { v: 1, duration: 3.2, ease: 'power1.inOut', onUpdate: () => this.setLights(this.lightLevel.v) }, 1.2)
    this.introTl = tl
  }

  skipIntro() {
    if (this.introTl) this.introTl.progress(1)
  }

  private setLights(v: number) {
    this.lightLevel.v = v
    this.model.ledMaterials.forEach((m, i) => m.color.copy(this.ledBase[i]).multiplyScalar(Math.max(0.05, v)))
    const cards = [...this.model.materials.cards, this.model.materials.cafe, this.model.materials.boutique, this.model.materials.lobby]
    cards.forEach((m, i) => {
      const k = THREE.MathUtils.clamp(v * 1.6 - (i % 6) * 0.08, 0.12, 1)
      m.color.setScalar(0.82 * k)
    })
  }

  /* ---------------------------------------------------------------- */
  /* Navigation                                                        */
  /* ---------------------------------------------------------------- */

  private setLevelOpen(level: number, animate: boolean): Promise<void> {
    const tweens: Promise<void>[] = []
    this.model.levels.forEach((lg) => {
      const lifted = level >= 0 && lg.level > level
      const y = lifted ? LIFT + (lg.level - level) * 3 : 0
      if (animate) {
        tweens.push(
          new Promise((res) =>
            gsap.to(lg.group.position, {
              y,
              duration: 1.3,
              ease: 'power3.inOut',
              delay: lifted ? (TOP_LEVEL - lg.level) * 0.05 : (lg.level - Math.max(0, level)) * 0.05,
              onComplete: () => res(),
            }),
          ),
        )
      } else lg.group.position.y = y
      lg.mass.visible = lg.level !== level
      const plan = this.plans.get(lg.level)
      if (plan) plan.group.visible = lg.level === level
      // the opened storey keeps only its slab so the plan reads cleanly from above
      for (const ch of lg.group.children) {
        if (ch === plan?.group || ch === lg.mass || (ch as THREE.Light).isLight) continue
        ch.visible = lg.level !== level || !!ch.userData.low
      }
    })
    const ry = level >= 0 ? LIFT + 6 : 0
    if (animate) tweens.push(new Promise((res) => gsap.to(this.model.roof.position, { y: ry, duration: 1.3, ease: 'power3.inOut', onComplete: () => res() })))
    else this.model.roof.position.y = ry
    return Promise.all(tweens).then(() => undefined)
  }

  /** Show the full façade (selection interface). */
  async goFacade(animate = true) {
    this.cb.onBusy(true)
    this.clearHover()
    this.focus = null
    this.setPlanFocus(null)
    const wasLevel = this.mode === 'level'
    this.mode = 'facade'
    this.level = -1
    if (wasLevel && animate) {
      const back = this.tweenRig(this.facadeRig(), 1.9)
      await this.setLevelOpen(-1, true)
      await back
    } else {
      this.setLevelOpen(-1, false)
      if (animate) await this.tweenRig(this.facadeRig(), 1.6)
      else Object.assign(this.rig, this.facadeRig())
    }
    this.cb.onBusy(false)
  }

  /** Open a storey: camera travels to it, upper storeys lift away, the plan is revealed. */
  async goLevel(level: number, focus: string | null, animate = true) {
    this.cb.onBusy(true)
    this.clearHover()
    const prevMode = this.mode
    const prevLevel = this.level
    this.mode = 'level'
    this.level = level
    if (!animate) {
      this.setLevelOpen(level, false)
      Object.assign(this.rig, focus ? this.focusRig(level, focus) : this.levelTopRig(level))
    } else if (prevMode === 'level' && prevLevel >= 0 && prevLevel !== level) {
      // vertical travel between storeys
      const lift = this.setLevelOpen(level, true)
      await this.tweenRig(this.levelTopRig(level), 1.5)
      await lift
    } else if (prevMode !== 'level' || prevLevel !== level) {
      this.showHighlightFor(level === 0 ? 'lobby' : `floor-${level}`)
      await this.tweenRig(this.floorFrontRig(level), 1.25)
      this.hideHighlight()
      const lift = this.setLevelOpen(level, true)
      await new Promise((r) => setTimeout(r, 350))
      await this.tweenRig(this.levelTopRig(level), 1.7)
      await lift
    }
    this.focus = focus
    this.setPlanFocus(focus)
    if (animate && focus) await this.tweenRig(this.focusRig(level, focus), 1.0)
    else if (animate && prevMode === 'level' && prevLevel === level) await this.tweenRig(this.levelTopRig(level), 1.0)
    this.cb.onBusy(false)
  }

  /** Camera move that precedes leaving for an interior. */
  async approachSpace(id: string, level: number) {
    this.cb.onBusy(true)
    this.clearHover()
    if (this.mode === 'facade' && id.startsWith('unit-')) {
      this.showHighlightFor(id)
      await this.tweenRig(this.storefrontRig(id === 'unit-1' ? 1 : 2), 2.0, 'power2.inOut')
      this.hideHighlight()
      return
    }
    if (this.mode !== 'level' || this.level !== level) await this.goLevel(level, null)
    this.setPlanFocus(id)
    const f = this.focusRig(level, id)
    await this.tweenRig({ ...f, py: f.ty + (f.py - f.ty) * 0.55, pz: f.tz + (f.pz - f.tz) * 0.55 }, 1.3)
  }

  /** Restore the plan view instantly when returning from an interior. */
  restoreLevel(level: number, focus: string | null) {
    this.camTween?.kill()
    this.mode = 'level'
    this.level = level
    this.setLevelOpen(level, false)
    this.focus = focus
    this.setPlanFocus(focus)
    Object.assign(this.rig, focus ? this.focusRig(level, focus) : this.levelTopRig(level))
  }

  private setPlanFocus(id: string | null) {
    for (const [lvl, p] of this.plans)
      for (const r of p.regions) {
        const on = lvl === this.level && r.id === id
        gsap.to(r.fill.material as THREE.MeshBasicMaterial, { opacity: on ? 0.22 : 0, duration: 0.4 })
        gsap.to(r.line.material as THREE.LineBasicMaterial, { opacity: on ? 1 : 0, duration: 0.4 })
      }
  }

  /* ---------------------------------------------------------------- */
  /* Hover / pick                                                      */
  /* ---------------------------------------------------------------- */

  private showHighlightFor(id: string) {
    const h = this.hotspots.find((x) => x.id === id)
    if (!h) return
    this.hi.visible = true
    this.hi.position.copy(h.mesh.position)
    this.hi.position.z += 0.02
    this.hi.scale.set(h.w, h.h, 1)
    this.hi.material.uniforms.uSize.value.set(h.w, h.h)
    gsap.to(this.hi.material.uniforms.uOpacity, { value: 1, duration: 0.35, ease: 'power2.out' })
  }

  private hideHighlight() {
    gsap.to(this.hi.material.uniforms.uOpacity, {
      value: 0,
      duration: 0.3,
      onComplete: () => {
        if (!this.hovered) this.hi.visible = false
      },
    })
  }

  private pick(ndc: THREE.Vector2): { id: string; title: string; subtitle: string; selectable: boolean } | null {
    this.ray.setFromCamera(ndc, this.camera)
    if (this.mode === 'facade') {
      const hits = this.ray.intersectObjects(
        this.hotspots.map((h) => h.mesh),
        false,
      )
      if (!hits.length) return null
      const h = this.hotspots.find((x) => x.mesh === hits[0].object)!
      return { id: h.id, title: h.title, subtitle: h.subtitle, selectable: true }
    }
    if (this.mode === 'level') {
      const p = this.plans.get(this.level)
      if (!p) return null
      const hits = this.ray.intersectObjects(
        p.regions.map((r) => r.fill),
        false,
      )
      if (!hits.length) return null
      const r = p.regions.find((x) => x.fill === hits[0].object)!
      return { id: r.id, title: r.title, subtitle: r.subtitle, selectable: r.selectable }
    }
    return null
  }

  private setHovered(id: string | null) {
    if (id === this.hovered) return
    const prev = this.hovered
    this.hovered = id
    if (this.mode === 'facade') {
      if (id) this.showHighlightFor(id)
      else this.hideHighlight()
    } else if (this.mode === 'level') {
      const p = this.plans.get(this.level)
      p?.regions.forEach((r) => {
        if (r.id === prev && r.id !== this.focus) {
          gsap.to(r.fill.material as THREE.MeshBasicMaterial, { opacity: 0, duration: 0.3 })
          gsap.to(r.line.material as THREE.LineBasicMaterial, { opacity: 0, duration: 0.3 })
        }
        if (r.id === id) {
          gsap.to(r.fill.material as THREE.MeshBasicMaterial, { opacity: r.selectable ? 0.26 : 0.12, duration: 0.3 })
          gsap.to(r.line.material as THREE.LineBasicMaterial, { opacity: 1, duration: 0.3 })
        }
      })
    }
    this.renderer?.domElement.style.setProperty('cursor', id ? 'pointer' : 'default')
  }

  /** Programmatic hover from UI lists (keeps 3D and panels in sync). */
  hoverFromUI(id: string | null) {
    if (this.mode === 'intro') return
    this.setHovered(id)
  }

  clearHover() {
    this.setHovered(null)
    this.cb.onHover(null)
  }

  private renderer: THREE.WebGLRenderer | null = null
  private busy = false
  setBusy(b: boolean) {
    this.busy = b
    if (b) this.clearHover()
  }

  onPointerMove(e: PointerEvent, ndc: THREE.Vector2) {
    this.swayTarget.set(ndc.x, ndc.y)
    if (e.pointerType !== 'mouse' || this.busy || this.mode === 'intro') return
    const hit = this.pick(ndc)
    this.setHovered(hit?.id ?? null)
    this.cb.onHover(hit ? { id: hit.id, title: hit.title, subtitle: hit.subtitle, x: e.clientX, y: e.clientY } : null)
  }

  onPointerDown(e: PointerEvent) {
    this.down = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType }
  }

  onPointerUp(e: PointerEvent, ndc: THREE.Vector2) {
    const d = this.down
    this.down = null
    if (!d || this.busy || this.mode === 'intro') return
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return
    const hit = this.pick(ndc)
    if (!hit) {
      this.clearHover()
      return
    }
    if (d.type !== 'mouse' && this.hovered !== hit.id) {
      // first tap on touch: preview + explicit "Explore" action
      this.setHovered(hit.id)
      this.cb.onHover({ id: hit.id, title: hit.title, subtitle: hit.subtitle, x: e.clientX, y: e.clientY, touch: true })
      return
    }
    if (hit.selectable || hit.id === 'lobby') this.cb.onSelect(hit.id)
  }

  onPointerLeave() {
    this.swayTarget.set(0, 0)
    if (this.hovered && this.mode !== 'intro') this.clearHover()
  }

  resize(w: number, h: number) {
    this.width = w
    this.height = h
    this.camera.aspect = w / h
    this.camera.fov = w / h < 0.8 ? 40 : 32
    this.applyViewOffset()
    this.composer?.setSize(w, h)
    this.bloom?.resolution.set(w / 2, h / 2)
    if (!this.camTween?.isActive() && !this.introTl) {
      if (this.mode === 'facade') Object.assign(this.rig, this.facadeRig())
      else if (this.mode === 'level') Object.assign(this.rig, this.focus ? this.focusRig(this.level, this.focus) : this.levelTopRig(this.level))
    }
  }

  setActive(active: boolean) {
    if (!active) this.clearHover()
  }

  render(renderer: THREE.WebGLRenderer, dt: number) {
    this.renderer = renderer
    this.time += dt
    this.sway.lerp(this.swayTarget, 1 - Math.exp(-dt * 1.5))
    this.applyRig()
    this.hi.material.uniforms.uTime.value = this.time
    // subtle breathing of the LED lines once lit
    if (this.mode !== 'intro') {
      const k = 1 + Math.sin(this.time * 0.8) * 0.04
      this.model.materials.led.color.copy(this.ledBase[0]).multiplyScalar(k)
    }
    this.composer.render(dt)
  }

  /** World-space top of the building (used by UI for label anchoring). */
  get roofTop() {
    return roofY
  }
}
