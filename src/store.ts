import { create } from 'zustand'

/** Every place a visitor can be. Serialised to the URL hash. */
export type View =
  | { kind: 'intro' }
  | { kind: 'building' }
  | { kind: 'level'; level: number; focus?: string } // focus: 'apt-3' | 'unit-1'
  | { kind: 'space'; space: SpaceRef; room?: string } // room undefined → 3D plan (dollhouse)

export type SpaceRef = { type: 'apartment'; level: number; apt: number } | { type: 'commercial'; unit: 1 | 2 }

export const spaceKey = (s: SpaceRef) => (s.type === 'apartment' ? `apt-${s.level}-${s.apt}` : `unit-${s.unit}`)

export function viewToHash(v: View): string {
  switch (v.kind) {
    case 'intro':
      return '#/'
    case 'building':
      return '#/building'
    case 'level':
      return v.level === 0 ? '#/ground' : `#/floor/${v.level}`
    case 'space': {
      const base =
        v.space.type === 'apartment'
          ? `#/floor/${v.space.level}/apartment/${v.space.apt}`
          : `#/commercial/${v.space.unit}`
      return v.room ? `${base}/${v.space.type === 'apartment' ? 'room' : 'zone'}/${v.room}` : base
    }
  }
}

export function hashToView(hash: string): View | null {
  const p = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (p.length === 0) return null
  if (p[0] === 'building') return { kind: 'building' }
  if (p[0] === 'ground') return { kind: 'level', level: 0 }
  if (p[0] === 'floor') {
    const level = Number(p[1])
    if (!(level >= 1 && level <= 6)) return { kind: 'building' }
    if (p[2] === 'apartment') {
      const apt = Number(p[3])
      if (!(apt >= 1 && apt <= (level === 6 ? 6 : 5))) return { kind: 'level', level }
      return { kind: 'space', space: { type: 'apartment', level, apt }, room: p[4] === 'room' ? p[5] : undefined }
    }
    return { kind: 'level', level }
  }
  if (p[0] === 'commercial') {
    const unit = Number(p[1])
    if (unit !== 1 && unit !== 2) return { kind: 'level', level: 0 }
    return { kind: 'space', space: { type: 'commercial', unit }, room: p[2] === 'zone' ? p[3] : undefined }
  }
  return { kind: 'building' }
}

export interface Hover {
  id: string
  title: string
  subtitle?: string
  x: number
  y: number
  touch?: boolean
  /** place the card under the anchor (no room above it) */
  below?: boolean
}

export const LIGHT_GROUPS = [
  { key: 'interior', label: 'Apartment interiors' },
  { key: 'balcony', label: 'Balconies' },
  { key: 'facade', label: 'Façade LED' },
  { key: 'entrance', label: 'Residential entrance' },
  { key: 'store', label: 'Commercial storefronts' },
  { key: 'garden', label: 'Garden lights' },
  { key: 'street', label: 'Street & pathway lights' },
] as const
export type LightKey = (typeof LIGHT_GROUPS)[number]['key']
export type TimeOfDay = 'day' | 'night'

interface State {
  time: TimeOfDay
  /** interior lighting state (both are genuine lighting set-ups in the real-time interiors) */
  interiorTime: 'day' | 'evening'
  setInteriorTime: (t: 'day' | 'evening') => void
  dayAvailable: boolean
  lights: Record<LightKey, boolean>
  floorLights: Record<number, boolean>
  toggleFloorLight: (level: number) => void
  setTime: (t: TimeOfDay) => void
  setDayAvailable: (b: boolean) => void
  toggleLight: (k: LightKey, on?: boolean) => void
  view: View
  busy: boolean // camera transition in progress
  loading: { active: boolean; progress: number; label: string }
  hover: Hover | null
  referencesOpen: boolean
  indexOpen: boolean
  /** editorial sheets opened from the menu */
  sheet: 'about' | 'contact' | null
  setSheet: (s: 'about' | 'contact' | null) => void
  setView: (v: View) => void
  setBusy: (b: boolean) => void
  setLoading: (l: Partial<State['loading']>) => void
  setHover: (h: Hover | null) => void
  setReferencesOpen: (b: boolean) => void
  setIndexOpen: (b: boolean) => void
}

export const useStore = create<State>((set) => ({
  view: { kind: 'intro' },
  time: 'night',
  interiorTime: 'evening',
  setInteriorTime: (interiorTime) => set({ interiorTime }),
  dayAvailable: false,
  lights: { interior: true, balcony: true, facade: true, entrance: true, store: true, garden: true, street: true },
  floorLights: { 1: true, 2: true, 3: true, 4: true, 5: true, 6: true },
  toggleFloorLight: (level) => set((s) => ({ floorLights: { ...s.floorLights, [level]: !s.floorLights[level] } })),
  setTime: (time) => set({ time }),
  setDayAvailable: (dayAvailable) => set({ dayAvailable }),
  toggleLight: (k, on) => set((s) => ({ lights: { ...s.lights, [k]: on ?? !s.lights[k] } })),
  busy: false,
  loading: { active: true, progress: 0, label: 'Preparing the residence' },
  hover: null,
  referencesOpen: false,
  indexOpen: false,
  sheet: null,
  setSheet: (sheet) => set({ sheet, indexOpen: false }),
  setView: (view) => set({ view, hover: null }),
  setBusy: (busy) => set({ busy }),
  setLoading: (l) => set((s) => ({ loading: { ...s.loading, ...l } })),
  setHover: (hover) => set({ hover }),
  setReferencesOpen: (referencesOpen) => set({ referencesOpen }),
  setIndexOpen: (indexOpen) => set({ indexOpen }),
}))

export const navigate = (v: View) => {
  const s = useStore.getState()
  s.setView(v)
  const h = viewToHash(v)
  if (location.hash !== h) history.pushState(null, '', h)
}
