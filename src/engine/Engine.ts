import * as THREE from 'three'
import { isMobile } from './assets'

export interface World {
  exposure?: number
  toneMapping?: THREE.ToneMapping
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  render(renderer: THREE.WebGLRenderer, dt: number): void
  resize(w: number, h: number): void
  onPointerMove?(e: PointerEvent, ndc: THREE.Vector2): void
  onPointerDown?(e: PointerEvent, ndc: THREE.Vector2): void
  onPointerUp?(e: PointerEvent, ndc: THREE.Vector2): void
  onPointerLeave?(): void
  onWheel?(e: WheelEvent): void
  setActive?(active: boolean): void
}

/** Owns the single WebGL canvas, the render loop and pointer routing. */
export class Engine {
  renderer: THREE.WebGLRenderer
  container: HTMLElement
  labelLayer: HTMLDivElement
  fader: HTMLDivElement
  active: World | null = null
  width = 1
  height = 1
  private clock = new THREE.Clock()
  private ndc = new THREE.Vector2()
  private raf = 0
  private onCtxLost = (e: Event) => e.preventDefault()

  constructor(container: HTMLElement) {
    this.container = container
    this.renderer = new THREE.WebGLRenderer({
      antialias: !isMobile,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    })
    // shader error checks force a synchronous wait on every program link (measured ≈1.2 s on entering an apartment);
    // keep them for development only so the GPU's parallel compile can do its work in production
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.6 : 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.9
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    const c = this.renderer.domElement
    c.className = 'webgl'
    c.addEventListener('webglcontextlost', this.onCtxLost)
    container.appendChild(c)

    this.labelLayer = document.createElement('div')
    this.labelLayer.className = 'label-layer'
    container.appendChild(this.labelLayer)

    this.fader = document.createElement('div')
    this.fader.className = 'fader'
    container.appendChild(this.fader)

    c.addEventListener('pointermove', (e) => this.active?.onPointerMove?.(e, this.toNdc(e)))
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture?.(e.pointerId)
      this.active?.onPointerDown?.(e, this.toNdc(e))
    })
    c.addEventListener('pointerup', (e) => this.active?.onPointerUp?.(e, this.toNdc(e)))
    c.addEventListener('pointercancel', (e) => this.active?.onPointerUp?.(e, this.toNdc(e)))
    c.addEventListener('pointerleave', () => this.active?.onPointerLeave?.())
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.active?.onWheel?.(e)
      },
      { passive: false },
    )
    window.addEventListener('resize', this.resize)
    this.resize()
    this.loop()
  }

  private toNdc(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    return this.ndc
  }

  resize = () => {
    this.width = this.container.clientWidth || window.innerWidth
    this.height = this.container.clientHeight || window.innerHeight
    this.renderer.setSize(this.width, this.height)
    this.active?.resize(this.width, this.height)
  }

  setWorld(w: World) {
    if (this.active === w) return
    this.active?.setActive?.(false)
    this.active = w
    this.renderer.toneMappingExposure = w.exposure ?? 0.9
    this.renderer.toneMapping = w.toneMapping ?? THREE.ACESFilmicToneMapping
    w.setActive?.(true)
    w.resize(this.width, this.height)
  }

  /** Fade the whole stage to black (1) or back (0). */
  fade(to: 0 | 1, ms = 600): Promise<void> {
    return new Promise((res) => {
      this.fader.style.transitionDuration = `${ms}ms`
      requestAnimationFrame(() => {
        this.fader.style.opacity = String(to)
        setTimeout(res, ms + 20)
      })
    })
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(this.clock.getDelta(), 0.1)
    if (this.active) this.active.render(this.renderer, dt)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
    this.renderer.dispose()
  }
}
