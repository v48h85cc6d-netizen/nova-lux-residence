import { Engine } from './Engine'
import { BuildingWorld } from './BuildingWorld'
import { PlateWorld } from './PlateWorld'
import type { InteriorWorld } from './InteriorWorld'
import { LIGHT_GROUPS, navigate, spaceKey, useStore, type View } from '../store'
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
  plate: PlateWorld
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
        // a director transition owns the busy flag until it has fully finished
        st.setBusy(b || this.running)
      },
    })
    this.plate = new PlateWorld({
      onHover: (h) => useStore.getState().setHover(h),
      onSelect: (id) => this.select(id),
    })
    window.addEventListener('resize', () => this.applyInsets(this.current))
    // lighting controls → photographic exterior
    useStore.subscribe((s, prev) => {
      if (s.time !== prev.time) this.plate.setTime(s.time === 'day')
      if (s.interiorTime !== prev.interiorTime) void this.interior?.setTimeOfDay(s.interiorTime)
      if (s.floorLights !== prev.floorLights)
        for (let l = 1; l <= 6; l++) if (s.floorLights[l] !== prev.floorLights[l]) this.plate.setFloorLight(l, s.floorLights[l])
      if (s.lights === prev.lights) return
      for (const g of LIGHT_GROUPS) if (s.lights[g.key] !== prev.lights[g.key]) this.plate.setLight(g.key, s.lights[g.key])
    })
  }

  /** The 3D floor-plan world loads in the background while the photographic exterior is already live. */
  private buildingReady: Promise<void> | null = null
  private buildingLoaded = false
  private buildingProgress: ((p: number, label: string) => void) | null = null

  private loadBuilding() {
    if (!this.buildingReady)
      this.buildingReady = this.building
        .init(this.engine.renderer, (p, label) => this.buildingProgress?.(p, label))
        .then(async () => {
          // compile the 3D world's shaders off the critical path so the first floor transition is instant
          try {
            await this.building.prewarm(this.engine.renderer)
          } catch {
            /* compileAsync unsupported: shaders compile on first draw */
          }
          this.buildingLoaded = true
        })
    return this.buildingReady
  }

  /** Await the 3D world, showing the loader only if the visitor actually has to wait. */
  private async needBuilding() {
    if (this.buildingLoaded) return
    const st = useStore.getState()
    st.setLoading({ active: true, progress: 0, label: 'Preparing floor plans' })
    this.buildingProgress = (p, label) => useStore.getState().setLoading({ progress: p, label })
    await this.loadBuilding()
    this.buildingProgress = null
    await this.building.goFacade(false)
    useStore.getState().setLoading({ active: false })
  }

  async init(initial: View) {
    const st = useStore.getState()
    manager.onProgress = () => {}
    await fontsReady()
    const deep = initial.kind !== 'intro' && initial.kind !== 'building'
    if (deep) this.buildingProgress = (p, label) => st.setLoading({ progress: p * 0.9, label })
    st.setLoading({ progress: 0.2, label: 'Preparing the residence' })
    await this.plate.init()
    for (const g of LIGHT_GROUPS) this.plate.setLight(g.key, st.lights[g.key], true)
    st.setDayAvailable(this.plate.dayAvailable)
    this.applyInsets(initial)
    this.engine.setWorld(this.plate)
    // heavy 3D assets stream in behind the exterior — after the intro, so its camera move stays smooth
    if (deep) {
      await this.loadBuilding()
      this.buildingProgress = null
      await this.building.goFacade(false)
    }
    st.setLoading({ progress: 1, label: 'Welcome' })
    this.ready = true
    if (initial.kind === 'intro') {
      this.current = initial
      setTimeout(() => st.setLoading({ active: false }), 250)
      this.plate.playIntro(() => {
        if (useStore.getState().view.kind === 'intro') navigate({ kind: 'building' })
        // idle-load the 3D floor-plan world and the interior code once the intro has finished
        setTimeout(() => void this.loadBuilding().then(() => this.ensureInterior()), 400)
      })
    } else {
      this.current = { kind: 'building' }
      if (!deep) setTimeout(() => void this.loadBuilding(), 1200)
      await this.plate.goHome(false)
      st.setLoading({ active: false })
      await this.go(initial)
    }
  }

  skipIntro() {
    this.plate.skipIntro()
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
          onBusy: (b) => useStore.getState().setBusy(b || this.running),
          onHoverRoom: (name, x, y) =>
            useStore.getState().setHover(name ? { id: 'room', title: name, subtitle: 'Select to step inside', x, y } : null),
        })
        void this.interior.setTimeOfDay(useStore.getState().interiorTime)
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
    if (this.engine.active === this.plate) this.plate.hoverFromUI(id)
    else this.building.hoverFromUI(id)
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
    this.plate.setInsets(0, 0, 0)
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
        useStore.getState().setBusy(true)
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
    const onPlate = this.engine.active === this.plate
    const inInterior = !onPlate && this.engine.active !== this.building
    if (to.kind === 'intro') return

    if (to.kind === 'building') {
      if (from.kind === 'intro') {
        this.plate.skipIntro()
        this.applyInsets(to)
        return
      }
      this.applyInsets(to)
      if (onPlate) return
      // back out to the photographic elevation, arriving from the storey/unit we were in
      const region =
        from.kind === 'level'
          ? from.level === 0
            ? from.focus === 'unit-1' || from.focus === 'unit-2' ? from.focus : 'lobby'
            : `floor-${from.level}`
          : from.kind === 'space'
            ? from.space.type === 'apartment' ? `floor-${from.space.level}` : `unit-${from.space.unit}`
            : undefined
      await this.engine.fade(1, 420)
      this.engine.setWorld(this.plate)
      void this.building.goFacade(false)
      const home = this.plate.goHome(true, region)
      await this.engine.fade(0, 520)
      await home
      return
    }

    // leaving the photographic elevation: push into the selected storey / unit, then dissolve
    const leavePlate = async (region: string) => {
      await this.needBuilding()
      const push = this.plate.pushInto(region)
      await new Promise((r) => setTimeout(r, 650))
      await this.engine.fade(1, 500)
      await push
    }

    if (to.kind === 'level') {
      if (from.kind === 'intro') this.plate.skipIntro()
      this.applyInsets(to)
      if (onPlate) {
        await leavePlate(to.level === 0 ? (to.focus === 'unit-1' || to.focus === 'unit-2' ? to.focus : 'lobby') : `floor-${to.level}`)
        await this.building.goFacade(false)
        this.engine.setWorld(this.building)
        const move = this.building.goLevel(to.level, to.focus ?? null, true)
        await this.engine.fade(0, 600)
        await move
        return
      }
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
    if (from.kind === 'intro') this.plate.skipIntro()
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
      if (onPlate) await leavePlate(to.space.type === 'apartment' ? `floor-${level}` : id)
      else if (from.kind === 'level') await this.building.approachSpace(id, level)
    }
    await this.engine.fade(1, 500)
    st.setLoading({ active: true, progress: 0, label: `Preparing ${layout.title}` })
    await interior.load(layout, (p) => useStore.getState().setLoading({ progress: p }))
    this.loadedSpace = key
    // parallel (non-blocking) shader compile while the loader is still up
    try {
      await interior.prewarm(this.engine.renderer)
    } catch {
      /* compileAsync unsupported: shaders compile on first draw */
    }
    this.engine.setWorld(interior)
    this.applyInsets(to)
    if (to.room) await interior.goSpot(to.room, false)
    else await interior.showPlan(false)
    st.setLoading({ active: false })
    await this.engine.fade(0, 650)
  }
}
