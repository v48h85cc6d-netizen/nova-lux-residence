import * as THREE from 'three'
import gsap from 'gsap'
import type { World } from './Engine'
import type { Hover, LightKey } from '../store'
import { COMMERCIAL_UNITS, FLOORS } from '../data/project'

/**
 * The photographic exterior. The architect's render is the scene itself (no 3D re-creation), presented
 * through a virtual camera (crop/zoom/parallax) with:
 *  - lighting groups separated from the render (interiors per storey, balconies, façade LED, entrance,
 *    storefronts, garden & street) that switch smoothly;
 *  - subtle life: foliage sway, wet-road shimmer, occasional passing headlights;
 *  - hotspots traced on the render's orthographic front elevation.
 */

// Source plate (px). Corrected 6-storey front elevation.
export const PLATE_W = 1672
export const PLATE_H = 1047
/** Storey bands, top of 6th floor → top of ground floor (px). */
const BANDS = [127, 243, 347, 453, 559, 665, 761]
const GROUND_BOTTOM = 941
const RES_X: [number, number] = [150, 1525]

export type PlateRegion = { id: string; x0: number; x1: number; y0: number; y1: number; title: string; subtitle: string; navigable: boolean }

export const PLATE_REGIONS: PlateRegion[] = (() => {
  const r: PlateRegion[] = []
  for (let i = 0; i < 6; i++) {
    const level = 6 - i
    const f = FLOORS.find((x) => x.level === level)
    r.push({
      id: `floor-${level}`,
      x0: RES_X[0],
      x1: RES_X[1],
      y0: BANDS[i],
      y1: BANDS[i + 1],
      title: f ? f.name : 'Sixth Floor',
      subtitle: f ? `${f.apartments.length} residences · ${f.totalArea} m²` : 'Floor plan to be supplied',
      navigable: !!f,
    })
  }
  const u1 = COMMERCIAL_UNITS.find((u) => u.id === 1)!
  const u2 = COMMERCIAL_UNITS.find((u) => u.id === 2)!
  r.push({ id: 'unit-1', x0: 105, x1: 722, y0: BANDS[6], y1: GROUND_BOTTOM, title: `Commercial Unit 1`, subtitle: `${u1.area} m² · ${u1.concept}`, navigable: true })
  r.push({ id: 'lobby', x0: 724, x1: 958, y0: BANDS[6], y1: GROUND_BOTTOM, title: 'Private Residential Entrance', subtitle: 'Lobby & lifts — residents only', navigable: true })
  r.push({ id: 'unit-2', x0: 960, x1: 1566, y0: BANDS[6], y1: GROUND_BOTTOM, title: `Commercial Unit 2`, subtitle: `${u2.area} m² · ${u2.concept}`, navigable: true })
  return r
})()

/** Set when a genuine daylight render of this exact camera is supplied (e.g. '/assets/render/front-day.webp'). */
export const PLATE_DAY_URL: string | null = null

const LIGHT_ORDER: LightKey[] = ['interior', 'balcony', 'facade', 'entrance', 'store', 'garden', 'street']

const vert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tBase;
uniform sampler2D tA;   // r interior, g balcony, b façade
uniform sampler2D tB;   // r entrance, g storefront, b garden/street
uniform sampler2D tDay; // genuine daylight render of the same camera (optional)
uniform float uDay;     // 0 night … 1 day
uniform sampler2D tSky; // row 0.75: night top edge, row 0.25: day top edge (blurred)
uniform vec2 uScreen;   // px
uniform vec2 uPlate;    // px
uniform vec3 uView;     // cx, cy (plate px), scale (screen px per plate px)
uniform float uLights[7];
uniform float uFloors[6];        // interior light per storey (index 0 = 6th floor)
uniform float uBands[7];
uniform vec4 uHover;             // x0 y0 x1 y1 (plate px)
uniform float uHoverAmt;
uniform float uTime;
uniform float uCar;              // 0..1 progress of a passing car, <0 = none
uniform float uCarDir;
uniform vec3 uBg;
uniform float uEdgeFade;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// comfort grade: soft-knee highlight roll-off (no clipped window glare) and gentler warm saturation
vec3 grade(vec3 col) {
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float knee = 0.62;
  float lumC = lum < knee ? lum : knee + (1.0 - knee) * (1.0 - exp(-(lum - knee) / (1.0 - knee)));
  lumC = mix(lumC, lum, uDay * 0.6);
  col *= lumC / max(lum, 1e-4);
  float warm = clamp((col.r - col.b) * 1.6, 0.0, 1.0) * smoothstep(0.25, 0.8, lumC);
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), warm * 0.22 * (1.0 - uDay));
  return col * 0.96;
}

void main() {
  vec2 frag = vec2(vUv.x * uScreen.x, (1.0 - vUv.y) * uScreen.y);
  vec2 p = (frag - 0.5 * uScreen) / uView.z + uView.xy;   // plate px (y down)
  vec2 uv = p / uPlate;

  // outside the plate (portrait framing): fade into a sky / ground tone
  if (uv.y < 0.0) {
    // continue the photograph's own sky (pre-blurred top edge), easing into the page tone
    float d = clamp(-p.y / 420.0, 0.0, 1.0);
    vec3 skyN = texture2D(tSky, vec2(clamp(uv.x, 0.0, 1.0), 0.75)).rgb;
    vec3 skyD = texture2D(tSky, vec2(clamp(uv.x, 0.0, 1.0), 0.25)).rgb;
    gl_FragColor = vec4(mix(grade(mix(skyN, skyD, uDay)), uBg, smoothstep(0.0, 1.0, d)), 1.0);
    return;
  }
  if (uv.y > 1.0) {
    gl_FragColor = vec4(uBg, 1.0);
    return;
  }

  vec2 tuv = vec2(uv.x, 1.0 - uv.y);
  vec3 base = texture2D(tBase, tuv).rgb;

  // foliage sway: greenish, darker pixels outside the building envelope
  float outside = 1.0 - step(105.0, p.x) * step(p.x, 1570.0) * step(20.0, p.y) * step(p.y, 945.0);
  float leaf = outside * smoothstep(0.02, 0.10, base.g - base.b * 0.9) * (1.0 - smoothstep(0.35, 0.7, dot(base, vec3(0.333))));
  vec2 sway = vec2(sin(uTime * 1.1 + p.y * 0.045 + p.x * 0.01) * 1.4 + sin(uTime * 2.3 + p.x * 0.07) * 0.5,
                   cos(uTime * 1.4 + p.x * 0.04) * 0.6) * leaf;
  // wet road shimmer
  float road = smoothstep(944.0, 960.0, p.y);
  sway.x += road * sin(p.y * 1.7 + uTime * 2.4) * 0.9 * (0.6 + 0.4 * sin(uTime * 0.7 + p.x * 0.01));
  tuv += vec2(sway.x, -sway.y) / uPlate;
  base = texture2D(tBase, tuv).rgb;
  vec3 mA = texture2D(tA, tuv).rgb;
  vec3 mB = texture2D(tB, tuv).rgb;

  // per-storey interior factor
  float floorK = 1.0;
  for (int i = 0; i < 6; i++) {
    if (p.y >= uBands[i] && p.y < uBands[i + 1]) floorK = uFloors[i];
  }
  float off = 0.0;
  off += mA.r * (1.0 - uLights[0] * floorK);
  off += mA.g * (1.0 - uLights[1]);
  off += mA.b * (1.0 - uLights[2]);
  off += mB.r * (1.0 - uLights[3]);
  off += mB.g * (1.0 - uLights[4]);
  // garden (planter up-lights, hedges) vs street (sidewalk bollards and their wet-road reflections)
  float streetK = smoothstep(928.0, 940.0, p.y);
  off += mB.b * (1.0 - mix(uLights[5], uLights[6], streetK));
  off = clamp(off * 1.15, 0.0, 1.0);
  float l = dot(base, vec3(0.2126, 0.7152, 0.0722));
  // unlit: what remains is dusk skylight on the same surface — cool, low, slightly reflective glass
  vec3 unlit = vec3(l) * vec3(0.20, 0.215, 0.27) + vec3(0.030, 0.034, 0.048);
  vec3 col = mix(base, unlit, off);
  if (uDay > 0.0) {
    vec3 day = texture2D(tDay, tuv).rgb;
    // dissolve with a soft vertical bias so the change reads like light moving across the façade
    float w = smoothstep(0.0, 1.0, clamp(uDay * 1.35 - (1.0 - uv.y) * 0.35, 0.0, 1.0));
    col = mix(col, day, w);
  }

  // hover spotlight
  float inside = step(uHover.x, p.x) * step(p.x, uHover.z) * step(uHover.y, p.y) * step(p.y, uHover.w);
  col *= mix(1.0, mix(0.5, 1.0, inside), uHoverAmt);
  vec2 dEdge = min(abs(p - uHover.xy), abs(p - uHover.zw));
  float onX = step(uHover.y - 1.0, p.y) * step(p.y, uHover.w + 1.0);
  float onY = step(uHover.x - 1.0, p.x) * step(p.x, uHover.z + 1.0);
  float px = 1.0 / uView.z;
  float line = max(onX * (1.0 - smoothstep(0.0, 1.4 * px, dEdge.x)), onY * (1.0 - smoothstep(0.0, 1.4 * px, dEdge.y)));
  float glow = max(onX * exp(-dEdge.x / (9.0 * px)), onY * exp(-dEdge.y / (9.0 * px))) * 0.22;
  col += vec3(0.86, 0.80, 0.70) * (line * 0.6 + glow * 0.7) * uHoverAmt;

  // passing car: headlights / tail lights on the street, with streaked reflections on wet asphalt
  if (uCar >= 0.0) {
    float x = mix(-160.0, uPlate.x + 160.0, uCarDir > 0.0 ? uCar : 1.0 - uCar);
    float y = 985.0;
    vec3 head = vec3(1.0, 0.95, 0.85);
    vec3 tail = vec3(1.0, 0.12, 0.06);
    float fwd = uCarDir;
    vec3 add = vec3(0.0);
    for (int k = 0; k < 2; k++) {
      float lx = x + fwd * 46.0;                     // front
      float tx = x - fwd * 46.0;                     // rear
      float dy = (float(k) - 0.5) * 3.0;
      vec2 hp = vec2(lx, y + dy);
      vec2 tp = vec2(tx, y + dy - 1.0);
      add += head * (exp(-length(p - hp) / 2.2) * 1.6 + exp(-length(p - hp) / 14.0) * 0.25);
      add += tail * (exp(-length(p - tp) / 1.8) * 0.9 + exp(-length(p - tp) / 9.0) * 0.12);
      // vertical reflection streaks below
      float below = step(y, p.y);
      add += head * below * exp(-abs(p.x - lx) / 2.5) * exp(-(p.y - y) / 40.0) * 0.35;
      add += tail * below * exp(-abs(p.x - tx) / 2.0) * exp(-(p.y - y) / 26.0) * 0.18;
    }
    // light pool thrown ahead on the road
    vec2 ahead = vec2(x + fwd * 120.0, y + 6.0);
    add += head * exp(-length((p - ahead) * vec2(0.012, 0.09))) * 0.08;
    col += add;
  }

  // soft hand-off into the sky / ground tones where the plate ends on tall screens
  // feather the plate's top edge into the extended sky
  float topFade = 1.0 - smoothstep(0.0, 46.0, p.y);
  vec3 skyEdge = mix(texture2D(tSky, vec2(uv.x, 0.75)).rgb, texture2D(tSky, vec2(uv.x, 0.25)).rgb, uDay);
  col = mix(col, skyEdge, topFade * uEdgeFade);
  float botFade = smoothstep(uPlate.y - 70.0, uPlate.y, p.y);
  col = mix(col, uBg, botFade * uEdgeFade);

  col = grade(col);
  // subtle film grain to tie layers together
  col += (hash(frag + fract(uTime)) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.0);
}
`

export interface PlateCallbacks {
  onHover: (h: Hover | null) => void
  onSelect: (id: string) => void
}

export class PlateWorld implements World {
  exposure = 1
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera() // unused (full-screen pass)
  private mat: THREE.ShaderMaterial
  private width = 1
  private height = 1
  private insets = { left: 0, bottom: 0, right: 0 }
  /** camera: centre (plate px) and zoom relative to the framing fit */
  rig = { cx: PLATE_W / 2, cy: PLATE_H / 2, zoom: 1 }
  private parallax = new THREE.Vector2()
  private parallaxT = new THREE.Vector2()
  private time = 0
  private hoverId: string | null = null
  private uiHover: string | null = null
  private hoverAmt = { v: 0 }
  private busy = false
  private carT = -1
  private nextCar = 6
  private carDir = 1
  private lightState: number[] = [1, 1, 1, 1, 1, 1, 1]
  private floorState: number[] = [1, 1, 1, 1, 1, 1]
  private introTl: gsap.core.Timeline | null = null
  private tapped: string | null = null

  private cb: PlateCallbacks

  constructor(cb: PlateCallbacks) {
    this.cb = cb
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tBase: { value: null },
        tA: { value: null },
        tB: { value: null },
        tDay: { value: null },
        tSky: { value: null },
        uDay: { value: 0 },
        uScreen: { value: new THREE.Vector2(1, 1) },
        uPlate: { value: new THREE.Vector2(PLATE_W, PLATE_H) },
        uView: { value: new THREE.Vector3(PLATE_W / 2, PLATE_H / 2, 1) },
        uLights: { value: this.lightState },
        uFloors: { value: this.floorState },
        uBands: { value: BANDS },
        uHover: { value: new THREE.Vector4(-10, -10, -10, -10) },
        uHoverAmt: { value: 0 },
        uTime: { value: 0 },
        uCar: { value: -1 },
        uCarDir: { value: 1 },
        uBg: { value: new THREE.Color(0.06, 0.06, 0.075) },
        uEdgeFade: { value: 0 },
      },
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat)
    quad.frustumCulled = false
    this.scene.add(quad)
  }

  async init() {
    const load = (url: string) =>
      new Promise<THREE.Texture>((res, rej) =>
        new THREE.TextureLoader().load(
          url,
          (t) => {
            t.colorSpace = THREE.NoColorSpace // pass the photograph through untouched
            t.minFilter = THREE.LinearMipmapLinearFilter
            t.anisotropy = 4
            res(t)
          },
          undefined,
          rej,
        ),
      )
    const [b, a, c] = await Promise.all([
      load('/assets/render/front.webp'),
      load('/assets/render/lightsA.webp'),
      load('/assets/render/lightsB.webp'),
    ])
    this.mat.uniforms.tBase.value = b
    this.mat.uniforms.tA.value = a
    this.mat.uniforms.tB.value = c
    this.mat.uniforms.tDay.value = b // placeholder sampler until a daylight render exists
    this.mat.uniforms.tSky.value = this.skyStrip(b.image as CanvasImageSource, b.image as CanvasImageSource)
    // daylight render: optional asset. Day mode is only offered when this genuine render is present.
    if (PLATE_DAY_URL) {
      try {
        const d = await load(PLATE_DAY_URL)
        this.mat.uniforms.tDay.value = d
        this.mat.uniforms.tSky.value = this.skyStrip(b.image as CanvasImageSource, d.image as CanvasImageSource)
        this.dayAvailable = true
      } catch {
        this.dayAvailable = false
      }
    }
  }

  /** 64×2 strip: heavily blurred top edge of the night (row 1) and day (row 0) plates. */
  private skyStrip(night: CanvasImageSource, day: CanvasImageSource) {
    const N = 64
    const c = document.createElement('canvas')
    c.width = N
    c.height = 1
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    const row = (img: CanvasImageSource) => {
      ctx.clearRect(0, 0, N, 1)
      ctx.drawImage(img, 0, 0, PLATE_W, 10, 0, 0, N, 1)
      const px = ctx.getImageData(0, 0, N, 1).data
      const out = new Float32Array(N * 3)
      // wide gaussian along x so foliage in the corners melts into the sky
      for (let i = 0; i < N; i++) {
        let w = 0
        const acc = [0, 0, 0]
        for (let k = -10; k <= 10; k++) {
          const j = Math.min(N - 1, Math.max(0, i + k))
          const g = Math.exp(-(k * k) / 40)
          for (let ch = 0; ch < 3; ch++) acc[ch] += px[j * 4 + ch] * g
          w += g
        }
        for (let ch = 0; ch < 3; ch++) out[i * 3 + ch] = acc[ch] / w
      }
      return out
    }
    const a = row(day)
    const b = row(night)
    const data = new Uint8Array(N * 2 * 4)
    for (let i = 0; i < N; i++)
      for (let ch = 0; ch < 3; ch++) {
        data[i * 4 + ch] = a[i * 3 + ch]
        data[(N + i) * 4 + ch] = b[i * 3 + ch]
      }
    for (let i = 0; i < N * 2; i++) data[i * 4 + 3] = 255
    const t = new THREE.DataTexture(data, N, 2)
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearFilter
    t.needsUpdate = true
    return t
  }

  dayAvailable = false
  private dayState = { v: 0 }

  setTime(day: boolean, instant = false) {
    if (day && !this.dayAvailable) return
    if (instant) this.dayState.v = day ? 1 : 0
    else gsap.to(this.dayState, { v: day ? 1 : 0, duration: 2.4, ease: 'sine.inOut', overwrite: true })
  }

  /* -------------------------------- framing -------------------------------- */

  /** Screen px per plate px at zoom 1: cover on landscape, building-width fit on portrait. */
  private fitScale() {
    const w = this.width - this.insets.left - this.insets.right
    const h = this.height - this.insets.bottom
    const cover = Math.max(w / PLATE_W, h / PLATE_H)
    if (w / h >= 1.15) return cover
    // portrait: a closer, more immersive framing on the central bays; swipe pans sideways
    return Math.min(cover, w / 975)
  }

  private viewScale() {
    return this.fitScale() * this.rig.zoom
  }

  /** Plate px → screen px (CSS). */
  plateToScreen(x: number, y: number) {
    const s = this.viewScale()
    const cx = this.insets.left + (this.width - this.insets.left - this.insets.right) / 2
    const cy = (this.height - this.insets.bottom) / 2
    const vx = this.rig.cx + this.parallax.x
    const vy = this.rig.cy + this.parallax.y
    return { x: (x - vx) * s + cx, y: (y - vy) * s + cy }
  }

  private screenToPlate(x: number, y: number) {
    const s = this.viewScale()
    const cx = this.insets.left + (this.width - this.insets.left - this.insets.right) / 2
    const cy = (this.height - this.insets.bottom) / 2
    return { x: (x - cx) / s + this.rig.cx + this.parallax.x, y: (y - cy) / s + this.rig.cy + this.parallax.y }
  }

  /** Home framing: whole building, slightly favouring the storeys. */
  private home() {
    const portrait = this.width / Math.max(1, this.height - this.insets.bottom) < 1.15
    if (!portrait) return { cx: PLATE_W / 2, cy: PLATE_H / 2, zoom: 1 }
    // centre the building (≈ plate y 480) a little below screen centre, between top bar and hint
    const s = this.fitScale()
    return { cx: PLATE_W / 2, cy: 480 - (this.height * 0.53 - this.height / 2) / s, zoom: 1 }
  }

  /** Horizontal pan limits so the plate always covers the screen width. */
  private clampPan() {
    const half = this.width / 2 / this.viewScale()
    const lo = Math.min(PLATE_W / 2, half)
    const hi = Math.max(PLATE_W / 2, PLATE_W - half)
    this.rig.cx = THREE.MathUtils.clamp(this.rig.cx, lo, hi)
  }

  setInsets(left: number, bottom: number, right: number) {
    this.insets = { left, bottom, right }
  }

  /* ------------------------------ choreography ------------------------------ */

  playIntro(onDone: () => void) {
    this.busy = true
    // the whole elevation from the first frame; the page frames it and draws in (CSS), while the
    // building's lights come up — about 3.6 s in all
    Object.assign(this.rig, this.home())
    const lights = { v: 0.2 }
    this.setAllLights(lights.v)
    this.introTl = gsap.timeline({
      onComplete: () => {
        this.busy = false
        this.introTl = null
        onDone()
      },
    })
    this.introTl
      .to(lights, { v: 1, duration: 2.6, ease: 'power1.inOut', onUpdate: () => this.setAllLights(lights.v) }, 0.3)
      .to({}, { duration: 0.7 })
  }

  skipIntro() {
    if (this.introTl) {
      this.introTl.progress(1)
    }
  }

  private setAllLights(v: number) {
    for (let i = 0; i < 7; i++) this.lightState[i] = v * (this.targets[i] ?? 1)
  }

  private targets: number[] = [1, 1, 1, 1, 1, 1, 1]

  /** Smoothly bring a lighting group up or down. */
  setLight(key: LightKey, on: boolean, instant = false) {
    const i = LIGHT_ORDER.indexOf(key)
    this.targets[i] = on ? 1 : 0
    const o = { v: this.lightState[i] }
    if (instant) {
      this.lightState[i] = this.targets[i]
      return
    }
    // lights come on with a slight ramp; switching off is quicker
    gsap.to(o, {
      v: this.targets[i],
      duration: on ? 1.4 : 0.9,
      ease: on ? 'power2.out' : 'power2.in',
      onUpdate: () => (this.lightState[i] = o.v),
    })
  }

  /** Apartment lighting storey by storey (cascades for a natural feel). */
  setFloorLight(level: number, on: boolean, delay = 0) {
    const i = 6 - level
    const o = { v: this.floorState[i] }
    gsap.to(o, { v: on ? 1 : 0, duration: 1.1, delay, ease: 'power2.inOut', onUpdate: () => (this.floorState[i] = o.v) })
  }

  async goHome(animate: boolean, from?: string) {
    const h = this.home()
    if (!animate) {
      Object.assign(this.rig, h)
      return
    }
    this.busy = true
    if (from) {
      const r = PLATE_REGIONS.find((x) => x.id === from)
      if (r) Object.assign(this.rig, { cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2, zoom: 1.9 })
    }
    await new Promise<void>((res) => gsap.to(this.rig, { ...h, duration: 1.6, ease: 'power3.out', onComplete: () => res() }))
    this.busy = false
  }

  /** Push the camera into a storey / unit before handing over to the next scene. */
  async pushInto(id: string) {
    const r = PLATE_REGIONS.find((x) => x.id === id)
    if (!r) return
    this.busy = true
    this.setHover(id)
    const zoom = Math.min(3.2, (this.width * 0.9) / ((r.x1 - r.x0) * this.fitScale()))
    await new Promise<void>((res) =>
      gsap.to(this.rig, { cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2, zoom: Math.max(1.35, zoom), duration: 1.15, ease: 'power2.in', onComplete: () => res() }),
    )
    this.busy = false
  }

  setBusy(b: boolean) {
    this.busy = b
  }

  /* --------------------------------- hover ---------------------------------- */

  private setHover(id: string | null) {
    if (this.hoverId === id) return
    this.hoverId = id
    const r = id ? PLATE_REGIONS.find((x) => x.id === id) : null
    if (r) (this.mat.uniforms.uHover.value as THREE.Vector4).set(r.x0, r.y0, r.x1, r.y1)
    gsap.to(this.hoverAmt, { v: r ? 1 : 0, duration: r ? 0.45 : 0.6, ease: 'power2.out', overwrite: true })
  }

  hoverFromUI(id: string | null) {
    this.uiHover = id
    this.setHover(id)
  }

  private regionAt(x: number, y: number) {
    const p = this.screenToPlate(x, y)
    return PLATE_REGIONS.find((r) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1) ?? null
  }

  private emitHover(r: PlateRegion | null, touch = false) {
    if (!r) return this.cb.onHover(null)
    const s = this.plateToScreen(r.x1, (r.y0 + r.y1) / 2)
    const c = this.plateToScreen((r.x0 + r.x1) / 2, r.y0)
    const desk = this.width >= 900
    // phones: the card sits above the storey, or under it when the top controls leave no room
    const below = !desk && c.y - 10 < 310
    const b = this.plateToScreen((r.x0 + r.x1) / 2, r.y1)
    this.cb.onHover({
      id: r.navigable ? r.id : `${r.id}-info`,
      title: r.title,
      subtitle: r.subtitle,
      x: desk ? Math.min(s.x - 150, this.width - 330) : c.x,
      y: desk ? Math.max(s.y - 30, 215) : below ? b.y + 10 : c.y - 10,
      touch,
      below,
    })
  }

  onPointerMove(e: PointerEvent) {
    this.touchMove(e)
    if (e.pointerType === 'mouse') {
      this.parallaxT.set((e.clientX / this.width - 0.5) * 10, (e.clientY / this.height - 0.5) * 6)
    }
    if (this.busy || e.pointerType !== 'mouse') return
    const r = this.regionAt(e.clientX, e.clientY)
    this.setHover(r?.id ?? this.uiHover)
    this.emitHover(r)
    ;(e.target as HTMLElement).style.cursor = r && r.navigable ? 'pointer' : 'default'
  }

  private down: { x: number; y: number; cx: number; moved: boolean; type: string } | null = null
  private lastType = 'mouse'

  onPointerDown(e: PointerEvent) {
    this.lastType = e.pointerType
    this.down = { x: e.clientX, y: e.clientY, cx: this.rig.cx, moved: false, type: e.pointerType }
  }

  private touchMove(e: PointerEvent) {
    const d = this.down
    if (!d || d.type === 'mouse' || this.busy) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) > 8) d.moved = true
    if (d.moved) {
      this.rig.cx = d.cx - dx / this.viewScale()
      this.clampPan()
    }
  }

  onPointerUp(e: PointerEvent) {
    const d = this.down
    this.down = null
    if (this.busy) return
    if (d?.moved) return
    const r = this.regionAt(e.clientX, e.clientY)
    if (e.pointerType === 'mouse') {
      if (r?.navigable) this.cb.onSelect(r.id)
      return
    }
    // touch: first tap previews, second tap (or Explore) enters
    if (!r) {
      this.tapped = null
      this.setHover(null)
      this.cb.onHover(null)
      return
    }
    if (this.tapped === r.id && r.navigable) {
      this.cb.onSelect(r.id)
      return
    }
    this.tapped = r.id
    this.setHover(r.id)
    this.emitHover(r, true)
  }

  onPointerLeave() {
    // touch pointers "leave" right after lifting — keep the tap preview open
    if (this.busy || this.lastType !== 'mouse') return
    this.setHover(this.uiHover)
    this.cb.onHover(null)
  }

  setActive(active: boolean) {
    if (!active) {
      this.setHover(null)
      this.tapped = null
    }
  }

  resize(w: number, h: number) {
    this.width = w
    this.height = h
  }

  render(renderer: THREE.WebGLRenderer, dt: number) {
    this.time += dt
    this.parallax.lerp(this.parallaxT, 1 - Math.exp(-dt * 2.5))
    // slow "breathing" drift of the camera when idle
    const drift = this.busy ? 0 : 1
    const u = this.mat.uniforms
    const s = this.viewScale() * (1 + 0.012 * drift * Math.sin(this.time * 0.18))
    const pr = renderer.getPixelRatio()
    ;(u.uScreen.value as THREE.Vector2).set(this.width * pr, this.height * pr)
    // shader works in device px: centre offset for insets
    const ox = (this.insets.left - this.insets.right) / 2
    const oy = -this.insets.bottom / 2
    ;(u.uView.value as THREE.Vector3).set(
      this.rig.cx + this.parallax.x - ox / s,
      this.rig.cy + this.parallax.y - oy / s,
      s * pr,
    )
    u.uTime.value = this.time
    u.uEdgeFade.value = this.width / this.height < 1.15 ? 1 : 0
    u.uHoverAmt.value = this.hoverAmt.v
    u.uDay.value = this.dayState.v
    // traffic: a car every 9–20 s, alternating direction, only while street lights are on
    if (this.carT < 0) {
      this.nextCar -= dt
      if (this.nextCar <= 0) {
        this.carT = 0
        this.carDir = Math.random() > 0.5 ? 1 : -1
      }
    } else {
      this.carT += dt / 7.5
      if (this.carT > 1) {
        this.carT = -1
        this.nextCar = 9 + Math.random() * 11
      }
    }
    u.uCar.value = this.carT
    u.uCarDir.value = this.carDir
    renderer.render(this.scene, this.camera)
  }
}
