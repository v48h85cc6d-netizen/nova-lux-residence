import { Engine } from './Engine'
import { BuildingWorld } from './BuildingWorld'
import type { InteriorWorld } from './InteriorWorld'
import { navigate, spaceKey, useStore, type View } from '../store'
import { apartmentLayout, commercialLayout } from '../data/layouts'
import { fontsReady, manager } from './assets'

/** Breakpoint shared with CSS (styles.css → --bp). */
export const isDesktopLayout = () => window.innerWidth >= 900

/**
 * Turns navigation state (View) into choreographed camera moves between the
 * exterior/floor world and the interior world. Requests made while a move is
 * running are queued (latest wins) so rapid clicks never break the scene.
 */
export class Director {
  engine: Engine
  building: BuildingWorld
  interior: InteriorWorld | null = null
  private current: View = { kind: 'intro' }
  private running = false
  private pending: View | null = null
  private loadedSpace: string | null = null
  private ready = false

  constructor(container: HTMLElement) {
    this.engine = new Engine(container)
    const st = useStore.getState()
    this.building = new BuildingWorld({
      onHover: (h) => useStore.getState().setHover(h),
      onSelect: (id) => this.select(id),
      onBusy: (b) => {
        this.building.setBusy(b)
        st.setBusy(b)
      },
    })
    window.addEventListener('resize', () => this.applyInsets(this.current))
  }

  async init(initial: View) {
    const st = useStore.getState()
    manager.onProgress = () => {}
    await fontsReady()
    await this.building.init(this.engine.renderer, (p, label) => st.setLoading({ progress: p, label }))
    this.engine.setWorld(this.building)
    st.setLoading({ progress: 1, label: 'Welcome' })
    this.ready = true
    if (initial.kind === 'intro') {
      this.current = initial
      setTimeout(() => st.setLoading({ active: false }), 250)
      // preload interior code while the intro plays
      void this.ensureInterior()
      this.building.playIntro(() => {
        if (useStore.getState().view.kind === 'intro') navigate({ kind: 'building' })
      })
    } else {
      this.current = { kind: 'building' }
      await this.building.goFacade(false)
      st.setLoading({ active: false })
      await this.go(initial)
    }
  }

  skipIntro() {
    this.building.skipIntro()
  }

  private async ensureInterior() {
    if (!this.interior) {
      const { InteriorWorld } = await import('./InteriorWorld')
      if (!this.interior) {
        this.interior = new InteriorWorld(this.engine.renderer, this.engine.labelLayer, {
          onSelectSpot: (id) => {
            const v = useStore.getState().view
            if (v.kind === 'space') navigate({ ...v, room: id })
          },
          onBusy: (b) => useStore.getState().setBusy(b),
          onHoverRoom: (name, x, y) =>
            useStore.getState().setHover(name ? { id: 'room', title: name, subtitle: 'Select to step inside', x, y } : null),
        })
      }
    }
    return this.interior
  }

  /** Map a picked 3D element to a destination. */
  select(id: string) {
    const v = useStore.getState().view
    if (id.startsWith('floor-')) navigate({ kind: 'level', level: Number(id.split('-')[1]) })
    else if (id === 'lobby') navigate({ kind: 'level', level: 0, focus: 'lobby' })
    else if (id.startsWith('unit-')) {
      const unit = Number(id.split('-')[1]) as 1 | 2
      if (v.kind === 'building') navigate({ kind: 'space', space: { type: 'commercial', unit }, room: 'entrance' })
      else navigate({ kind: 'space', space: { type: 'commercial', unit } })
    } else if (id.startsWith('apt-') && v.kind === 'level')
      navigate({ kind: 'space', space: { type: 'apartment', level: v.level, apt: Number(id.split('-')[1]) } })
  }

  hoverFromUI(id: string | null) {
    this.building.hoverFromUI(id)
  }

  zoom(d: number) {
    this.interior?.zoom(d)
  }

  /** Space reserved by UI panels so the 3D subject stays centred in the free area. */
  private applyInsets(v: View) {
    const desk = isDesktopLayout()
    const h = window.innerHeight
    let left = 0
    let bottom = 0
    let right = 0
    if (v.kind === 'level' || (v.kind === 'space' && !v.room)) {
      if (desk) left = 400
      else bottom = Math.min(300, h * 0.36)
    }
    if (v.kind === 'level') right = desk ? 90 : 52
    this.building.setInsets(left, bottom, right)
    this.interior?.setInsets(left, bottom)
  }

  go(v: View): Promise<void> {
    if (!this.ready) return Promise.resolve()
    this.pending = v
    if (this.running) return Promise.resolve()
    return this.drain()
  }

  private async drain() {
    this.running = true
    try {
      while (this.pending) {
        const next = this.pending
        this.pending = null
        await this.transition(this.current, next)
        this.current = next
      }
    } catch (err) {
      console.error(err)
      await this.engine.fade(0, 300)
    } finally {
      this.running = false
      useStore.getState().setBusy(false)
    }
  }

  private async transition(from: View, to: View) {
    const st = useStore.getState()
    st.setHover(null)
    const inInterior = this.engine.active !== this.building
    if (to.kind === 'intro') return

    if (to.kind === 'building') {
      if (from.kind === 'intro') {
        this.building.skipIntro()
        this.applyInsets(to)
        return
      }
      this.applyInsets(to)
      if (inInterior) {
        await this.engine.fade(1, 450)
        const lvl = from.kind === 'space' && from.space.type === 'apartment' ? from.space.level : 0
        const focus = from.kind === 'space' ? (from.space.type === 'apartment' ? `apt-${from.space.apt}` : `unit-${from.space.unit}`) : null
        this.building.restoreLevel(lvl, focus)
        this.engine.setWorld(this.building)
        await this.engine.fade(0, 450)
      }
      await this.building.goFacade(true)
      return
    }

    if (to.kind === 'level') {
      if (from.kind === 'intro') this.building.skipIntro()
      this.applyInsets(to)
      if (inInterior) {
        await this.engine.fade(1, 450)
        const focus =
          from.kind === 'space'
            ? from.space.type === 'apartment'
              ? `apt-${from.space.apt}`
              : `unit-${from.space.unit}`
            : null
        const sameLevel = from.kind === 'space' && (from.space.type === 'apartment' ? from.space.level : 0) === to.level
        this.building.restoreLevel(to.level, sameLevel ? focus : null)
        this.engine.setWorld(this.building)
        await this.engine.fade(0, 450)
        if (sameLevel && focus && !to.focus) await this.building.goLevel(to.level, null, true)
        else if (to.focus) await this.building.goLevel(to.level, to.focus, true)
        return
      }
      await this.building.goLevel(to.level, to.focus ?? null, true)
      return
    }

    // to.kind === 'space'
    if (from.kind === 'intro') this.building.skipIntro()
    const key = spaceKey(to.space)
    const layout = to.space.type === 'apartment' ? apartmentLayout(to.space.level, to.space.apt) : commercialLayout(to.space.unit)
    const interior = await this.ensureInterior()
    this.applyInsets(to)

    if (inInterior && this.loadedSpace === key) {
      if (to.room) await interior.goSpot(to.room, true)
      else await interior.showPlan(true)
      return
    }

    // leaving the building (or another interior)
    if (!inInterior) {
      const level = to.space.type === 'apartment' ? to.space.level : 0
      const id = to.space.type === 'apartment' ? `apt-${to.space.apt}` : `unit-${to.space.unit}`
      if (from.kind === 'building' || from.kind === 'level' || from.kind === 'intro') await this.building.approachSpace(id, level)
    }
    await this.engine.fade(1, 500)
    st.setLoading({ active: true, progress: 0, label: `Preparing ${layout.title}` })
    await interior.load(layout, (p) => useStore.getState().setLoading({ progress: p }))
    this.loadedSpace = key
    this.engine.setWorld(interior)
    this.applyInsets(to)
    if (to.room) await interior.goSpot(to.room, false)
    else await interior.showPlan(false)
    // let the GPU compile before revealing
    this.engine.renderer.compile(interior.scene, interior.camera)
    st.setLoading({ active: false })
    await this.engine.fade(0, 650)
    if (!to.room) {
      // gentle settle after reveal
      useStore.getState().setBusy(false)
    }
  }
}
