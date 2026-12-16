/**
 * Interior layouts.
 *
 * The supplied plans share one template per apartment position: units 1 & 2
 * (rear corners, mirrored), units 3 & 4 (front corners, mirrored) and unit 5
 * (front centre, between the private entrance and the core). Each template
 * reproduces the room arrangement drawn on the plans — bedroom, bathroom,
 * entrance hall, kitchen, living/dining and (where drawn) a side balcony —
 * and is then scaled so the total equals the exact m² stated on the plan.
 *
 * Room dimensions are conceptual: the plans carry areas, not measurements.
 */
import { FLOORS, COMMERCIAL_UNITS, aptName, levelBase } from './project'

export type Side = 'n' | 's' | 'e' | 'w'
export type RoomKind = 'living' | 'kitchen' | 'master' | 'bath' | 'hall' | 'balcony' | 'shop'
export type FloorFinish = 'wood' | 'marbleTile' | 'stone' | 'bathTile' | 'polished'

export interface Room {
  id: string
  name: string
  kind: RoomKind
  x: number
  z: number
  w: number
  d: number
  floor: FloorFinish
}

export interface Link {
  a: string
  b: string
  kind: 'door' | 'open' | 'slider' | 'none'
  width: number
  at?: number // 0..1 along the shared edge
}

export interface Opening {
  room: string
  side: Side
  kind: 'window' | 'full' | 'entry' | 'storefront'
  width: number
  at?: number
}

export interface Item {
  type: string
  room: string
  wall?: Side // flush against this wall, facing into the room
  along?: number // 0..1 along that wall (from n→s or w→e)
  fx?: number // free placement inside the room (0..1)
  fz?: number
  rot?: number // degrees, 0 = facing +z (south)
  p?: Record<string, number | string>
}

export interface Spot {
  id: string
  name: string
  room: string
  fx: number
  fz: number
  look: Side | [number, number] | [number, number, string] // side, [fx, fz] in this room, or in another room
}

export interface Palette {
  name: string
  floor: string
  floorTint: string
  floorScale: number
  wall: string
  wood: string
  woodTint: string
  marble: string
  fabric: string
  accent: string
  metal: 'brass' | 'black'
  sofa: 'sofa_03' | 'sofa_02'
  chair: 'ArmChair_01' | 'mid_century_lounge_chair'
  rug: [string, string]
}

export interface Layout {
  key: string
  kind: 'apartment' | 'commercial'
  title: string
  subtitle: string
  area: number
  height: number
  elevation: number // floor level above street (m)
  rooms: Room[]
  links: Link[]
  openings: Opening[]
  items: Item[]
  spots: Spot[]
  palette: Palette
  concept?: string
  mirror?: boolean
}

export const PALETTES: Palette[] = [
  {
    name: 'Calacatta & Honey Oak',
    floor: 'herringbone_parquet',
    floorTint: '#ffffff',
    floorScale: 2.2,
    wall: '#f1ece4',
    wood: 'kitchen_wood',
    woodTint: '#ffffff',
    marble: 'marble_01',
    fabric: '#d9cfc1',
    accent: '#c9a45c',
    metal: 'brass',
    sofa: 'sofa_03',
    chair: 'ArmChair_01',
    rug: ['#d8cfc2', '#b99a66'],
  },
  {
    name: 'Nero Marquina & Smoked Oak',
    floor: 'wood_floor',
    floorTint: '#b9a593',
    floorScale: 2.6,
    wall: '#e8e3db',
    wood: 'dark_wood',
    woodTint: '#ffffff',
    marble: 'marble_01',
    fabric: '#8d857b',
    accent: '#bfa06a',
    metal: 'black',
    sofa: 'sofa_02',
    chair: 'mid_century_lounge_chair',
    rug: ['#4b4743', '#a88a5a'],
  },
  {
    name: 'Ivory & Natural Ash',
    floor: 'oak_wood_planks',
    floorTint: '#fff6ea',
    floorScale: 3,
    wall: '#f4f0e9',
    wood: 'kitchen_wood',
    woodTint: '#efe3d2',
    marble: 'marble_01',
    fabric: '#e9e2d7',
    accent: '#c7a466',
    metal: 'brass',
    sofa: 'sofa_03',
    chair: 'mid_century_lounge_chair',
    rug: ['#e7dfd2', '#c2a879'],
  },
  {
    name: 'Travertine & Walnut',
    floor: 'herringbone_parquet',
    floorTint: '#c9b39a',
    floorScale: 2.2,
    wall: '#ede5d9',
    wood: 'dark_wood',
    woodTint: '#d9c2a8',
    marble: 'marble_01',
    fabric: '#b8a58d',
    accent: '#b88d52',
    metal: 'brass',
    sofa: 'sofa_02',
    chair: 'ArmChair_01',
    rug: ['#cbbba5', '#7d6448'],
  },
  {
    name: 'Greige & Bronze',
    floor: 'wood_floor',
    floorTint: '#efe6da',
    floorScale: 2.6,
    wall: '#e9e5df',
    wood: 'kitchen_wood',
    woodTint: '#bfae9c',
    marble: 'marble_01',
    fabric: '#a59f96',
    accent: '#a8834d',
    metal: 'black',
    sofa: 'sofa_03',
    chair: 'ArmChair_01',
    rug: ['#bdb6ab', '#5c544b'],
  },
]

/* --------------------------------------------------------------------- */
/* Templates (metres before scaling). x → east, z → south (towards street) */
/* --------------------------------------------------------------------- */

interface Template {
  rooms: Room[]
  links: Link[]
  openings: Opening[]
  items: Item[]
  spots: Spot[]
}

const R = (id: string, name: string, kind: RoomKind, x: number, z: number, w: number, d: number, floor: FloorFinish): Room => ({
  id, name, kind, x, z, w, d, floor,
})

/** Units 1 & 2 — rear corners. Balcony along the side façade. */
const TEMPLATE_A: Template = {
  rooms: [
    R('master', 'Master Bedroom', 'master', 0, 0, 4.2, 4.8, 'wood'),
    R('bath', 'Bathroom', 'bath', 4.2, 0, 2.4, 2.6, 'bathTile'),
    R('hall', 'Hallway', 'hall', 6.6, 0, 2.4, 2.6, 'marbleTile'),
    R('kitchen', 'Kitchen', 'kitchen', 4.2, 2.6, 4.8, 2.2, 'wood'),
    R('living', 'Living Room', 'living', 0, 4.8, 9, 4.6, 'wood'),
    R('balcony', 'Balcony', 'balcony', -1.6, 0.8, 1.6, 8.4, 'stone'),
  ],
  links: [
    { a: 'hall', b: 'bath', kind: 'door', width: 0.85 },
    { a: 'hall', b: 'kitchen', kind: 'open', width: 1.6 },
    { a: 'kitchen', b: 'living', kind: 'open', width: 4.2 },
    { a: 'master', b: 'living', kind: 'door', width: 0.95, at: 0.78 },
    { a: 'master', b: 'balcony', kind: 'slider', width: 1.9, at: 0.5 },
    { a: 'living', b: 'balcony', kind: 'slider', width: 3.2, at: 0.5 },
  ],
  openings: [
    { room: 'master', side: 'n', kind: 'window', width: 1.9, at: 0.5 },
    { room: 'kitchen', side: 'e', kind: 'window', width: 1.2, at: 0.5 },
    { room: 'hall', side: 'e', kind: 'entry', width: 1.0, at: 0.5 },
    { room: 'living', side: 'e', kind: 'window', width: 1.6, at: 0.55 },
  ],
  items: [
    { type: 'bed', room: 'master', wall: 'e', along: 0.5 },
    { type: 'rug', room: 'master', fx: 0.55, fz: 0.5, p: { w: 2.4, d: 3.0 } },
    { type: 'wardrobe', room: 'master', wall: 's', along: 0.3, p: { len: 2.2 } },
    { type: 'armchair', room: 'master', fx: 0.2, fz: 0.18, rot: 135 },
    { type: 'art', room: 'master', wall: 'e', along: 0.5, p: { y: 1.75, w: 1.4, h: 0.6, seed: 4 } },
    { type: 'pendant', room: 'master', fx: 0.5, fz: 0.5, p: { kind: 'ring' } },
    { type: 'shower', room: 'bath', wall: 'n', along: 0.3, p: { w: 1.2, d: 1.0 } },
    { type: 'toilet', room: 'bath', wall: 'n', along: 0.8 },
    { type: 'vanity', room: 'bath', wall: 's', along: 0.5, p: { w: 1.2 } },
    { type: 'console', room: 'hall', wall: 'n', along: 0.45 },
    { type: 'plant', room: 'hall', fx: 0.15, fz: 0.82, p: { h: 1.3 } },
    { type: 'kitchenRun', room: 'kitchen', wall: 'n', along: 0.26, p: { len: 2.3 } },
    { type: 'island', room: 'kitchen', fx: 0.5, fz: 0.95, p: { len: 2.2 } },
    { type: 'tvWall', room: 'living', wall: 's', along: 0.32, p: { w: 3.4 } },
    { type: 'rug', room: 'living', fx: 0.3, fz: 0.52, p: { w: 3.4, d: 2.5 } },
    { type: 'sofa', room: 'living', fx: 0.3, fz: 0.25, rot: 0 },
    { type: 'coffeeTable', room: 'living', fx: 0.3, fz: 0.52 },
    { type: 'armchair', room: 'living', fx: 0.08, fz: 0.56, rot: 90 },
    { type: 'sideTable', room: 'living', fx: 0.47, fz: 0.18 },
    { type: 'dining', room: 'living', fx: 0.76, fz: 0.58, rot: 90, p: { seats: 6 } },
    { type: 'pendant', room: 'living', fx: 0.76, fz: 0.58, p: { kind: 'dining' } },
    { type: 'plant', room: 'living', fx: 0.05, fz: 0.1, p: { h: 1.6 } },
    { type: 'plant', room: 'living', fx: 0.96, fz: 0.92, p: { h: 1.4 } },
    { type: 'art', room: 'living', wall: 'n', along: 0.2, p: { y: 1.6, w: 1.0, h: 1.3, seed: 2 } },
    { type: 'outdoorSet', room: 'balcony', fx: 0.5, fz: 0.62 },
    { type: 'plant', room: 'balcony', fx: 0.5, fz: 0.06, p: { h: 1.3 } },
    { type: 'plant', room: 'balcony', fx: 0.5, fz: 0.95, p: { h: 1.2 } },
    { type: 'plant', room: 'balcony', fx: 0.5, fz: 0.36, p: { h: 0.9 } },
  ],
  spots: [
    { id: 'living', name: 'Living Room', room: 'living', fx: 0.9, fz: 0.22, look: [0.15, 0.75] },
    { id: 'kitchen', name: 'Kitchen', room: 'living', fx: 0.55, fz: 0.5, look: [0.35, 0.15, 'kitchen'] },
    { id: 'master', name: 'Master Bedroom', room: 'master', fx: 0.15, fz: 0.78, look: [0.95, 0.42] },
    { id: 'bath', name: 'Bathroom', room: 'bath', fx: 0.7, fz: 0.62, look: [0.25, 0.25] },
    { id: 'hall', name: 'Hallway', room: 'hall', fx: 0.55, fz: 0.5, look: [-0.6, 1.5] },
    { id: 'balcony', name: 'Balcony', room: 'balcony', fx: 0.55, fz: 0.18, look: [0.4, 0.9] },
  ],
}

/** Units 3 & 4 — front corners, glazed to the street, balcony to the side. */
const TEMPLATE_B: Template = {
  rooms: [
    R('master', 'Master Bedroom', 'master', 0, 0, 4.0, 4.2, 'wood'),
    R('bath', 'Bathroom', 'bath', 4.0, 0, 2.5, 2.4, 'bathTile'),
    R('hall', 'Hallway', 'hall', 6.5, 0, 2.3, 2.4, 'marbleTile'),
    R('kitchen', 'Kitchen', 'kitchen', 4.0, 2.4, 4.8, 1.8, 'wood'),
    R('living', 'Living Room', 'living', 0, 4.2, 8.8, 4.2, 'wood'),
    R('balcony', 'Balcony', 'balcony', -1.5, 0.6, 1.5, 7.6, 'stone'),
  ],
  links: [
    { a: 'hall', b: 'bath', kind: 'door', width: 0.85 },
    { a: 'hall', b: 'kitchen', kind: 'open', width: 1.5 },
    { a: 'kitchen', b: 'living', kind: 'open', width: 4.2 },
    { a: 'master', b: 'living', kind: 'door', width: 0.95, at: 0.8 },
    { a: 'master', b: 'balcony', kind: 'slider', width: 1.8 },
    { a: 'living', b: 'balcony', kind: 'slider', width: 2.6, at: 0.45 },
  ],
  openings: [
    { room: 'living', side: 's', kind: 'full', width: 6.0, at: 0.52 },
    { room: 'hall', side: 'n', kind: 'entry', width: 1.0, at: 0.55 },
    { room: 'kitchen', side: 'e', kind: 'window', width: 1.0 },
  ],
  items: [
    { type: 'bed', room: 'master', wall: 'n', along: 0.5 },
    { type: 'rug', room: 'master', fx: 0.5, fz: 0.55, p: { w: 3.0, d: 2.4 } },
    { type: 'wardrobe', room: 'master', wall: 'e', along: 0.5, p: { len: 2.2 } },
    { type: 'armchair', room: 'master', fx: 0.16, fz: 0.82, rot: 45 },
    { type: 'art', room: 'master', wall: 'n', along: 0.5, p: { y: 1.75, w: 1.5, h: 0.6, seed: 7 } },
    { type: 'pendant', room: 'master', fx: 0.5, fz: 0.5, p: { kind: 'ring' } },
    { type: 'shower', room: 'bath', wall: 'n', along: 0.28, p: { w: 1.2, d: 1.0 } },
    { type: 'toilet', room: 'bath', wall: 'n', along: 0.8 },
    { type: 'vanity', room: 'bath', wall: 's', along: 0.5, p: { w: 1.2 } },
    { type: 'console', room: 'hall', wall: 'e', along: 0.5 },
    { type: 'kitchenRun', room: 'kitchen', wall: 'n', along: 0.26, p: { len: 2.3 } },
    { type: 'island', room: 'kitchen', fx: 0.6, fz: 1.0, p: { len: 2.0 } },
    { type: 'tvWall', room: 'living', wall: 'e', along: 0.6, p: { w: 2.8 } },
    { type: 'rug', room: 'living', fx: 0.72, fz: 0.6, p: { w: 2.6, d: 3.2 } },
    { type: 'sofa', room: 'living', fx: 0.56, fz: 0.6, rot: 90 },
    { type: 'coffeeTable', room: 'living', fx: 0.74, fz: 0.6, rot: 90 },
    { type: 'armchair', room: 'living', fx: 0.76, fz: 0.9, rot: 180 },
    { type: 'dining', room: 'living', fx: 0.24, fz: 0.5, p: { seats: 4 } },
    { type: 'pendant', room: 'living', fx: 0.24, fz: 0.5, p: { kind: 'dining' } },
    { type: 'plant', room: 'living', fx: 0.04, fz: 0.92, p: { h: 1.6 } },
    { type: 'plant', room: 'living', fx: 0.96, fz: 0.14, p: { h: 1.3 } },
    { type: 'outdoorSet', room: 'balcony', fx: 0.5, fz: 0.7 },
    { type: 'plant', room: 'balcony', fx: 0.5, fz: 0.06, p: { h: 1.3 } },
    { type: 'plant', room: 'balcony', fx: 0.5, fz: 0.95, p: { h: 1.2 } },
  ],
  spots: [
    { id: 'living', name: 'Living Room', room: 'living', fx: 0.88, fz: 0.38, look: [0.18, 0.85] },
    { id: 'kitchen', name: 'Kitchen', room: 'living', fx: 0.45, fz: 0.55, look: [0.4, 0.2, 'kitchen'] },
    { id: 'master', name: 'Master Bedroom', room: 'master', fx: 0.72, fz: 0.88, look: [0.42, 0.15] },
    { id: 'bath', name: 'Bathroom', room: 'bath', fx: 0.72, fz: 0.62, look: [0.25, 0.25] },
    { id: 'hall', name: 'Hallway', room: 'hall', fx: 0.5, fz: 0.32, look: [-0.5, 1.6] },
    { id: 'balcony', name: 'Balcony', room: 'balcony', fx: 0.55, fz: 0.2, look: [0.4, 0.95] },
  ],
}

/** Unit 5 — front centre: kitchen, hall and bathroom to the rear, living + bedroom glazed to the street. */
const TEMPLATE_C: Template = {
  rooms: [
    R('kitchen', 'Kitchen', 'kitchen', 0, 0, 2.6, 2.6, 'wood'),
    R('hall', 'Hallway', 'hall', 2.6, 0, 2.4, 2.6, 'marbleTile'),
    R('bath', 'Bathroom', 'bath', 5.0, 0, 2.6, 2.6, 'bathTile'),
    R('living', 'Living Room', 'living', 0, 2.6, 4.4, 4.6, 'wood'),
    R('master', 'Master Bedroom', 'master', 4.4, 2.6, 3.2, 4.6, 'wood'),
  ],
  links: [
    { a: 'hall', b: 'kitchen', kind: 'open', width: 1.4 },
    { a: 'kitchen', b: 'living', kind: 'open', width: 2.2 },
    { a: 'hall', b: 'living', kind: 'open', width: 1.1, at: 0.5 },
    { a: 'bath', b: 'master', kind: 'door', width: 0.85, at: 0.5 },
    { a: 'master', b: 'living', kind: 'door', width: 0.95, at: 0.25 },
  ],
  openings: [
    { room: 'living', side: 's', kind: 'full', width: 3.6, at: 0.5 },
    { room: 'master', side: 's', kind: 'full', width: 2.4, at: 0.5 },
    { room: 'hall', side: 'n', kind: 'entry', width: 1.0, at: 0.5 },
  ],
  items: [
    { type: 'kitchenRun', room: 'kitchen', wall: 'n', along: 0.5, p: { len: 2.4 } },
    { type: 'kitchenRun', room: 'kitchen', wall: 'w', along: 0.62, p: { len: 1.4, upper: 0 } },
    { type: 'console', room: 'hall', wall: 'e', along: 0.55 },
    { type: 'shower', room: 'bath', wall: 'n', along: 0.32, p: { w: 1.3, d: 1.0 } },
    { type: 'toilet', room: 'bath', wall: 'w', along: 0.72 },
    { type: 'vanity', room: 'bath', wall: 'e', along: 0.62, p: { w: 1.1 } },
    { type: 'tvWall', room: 'living', wall: 'w', along: 0.55, p: { w: 2.6 } },
    { type: 'rug', room: 'living', fx: 0.45, fz: 0.58, p: { w: 2.4, d: 2.6 } },
    { type: 'sofa', room: 'living', fx: 0.68, fz: 0.58, rot: -90 },
    { type: 'coffeeTable', room: 'living', fx: 0.4, fz: 0.58, rot: 90 },
    { type: 'dining', room: 'living', fx: 0.55, fz: 0.17, p: { seats: 4 } },
    { type: 'pendant', room: 'living', fx: 0.55, fz: 0.17, p: { kind: 'dining' } },
    { type: 'plant', room: 'living', fx: 0.08, fz: 0.93, p: { h: 1.5 } },
    { type: 'bed', room: 'master', wall: 'e', along: 0.5, p: { width: 1.6 } },
    { type: 'rug', room: 'master', fx: 0.6, fz: 0.5, p: { w: 2.2, d: 2.4 } },
    { type: 'art', room: 'master', wall: 'e', along: 0.5, p: { y: 1.75, w: 1.2, h: 0.5, seed: 9 } },
    { type: 'pendant', room: 'master', fx: 0.5, fz: 0.5, p: { kind: 'ring' } },
    { type: 'plant', room: 'master', fx: 0.12, fz: 0.92, p: { h: 1.2 } },
  ],
  spots: [
    { id: 'living', name: 'Living Room', room: 'living', fx: 0.16, fz: 0.86, look: [0.8, 0.35] },
    { id: 'kitchen', name: 'Kitchen', room: 'living', fx: 0.4, fz: 0.62, look: [0.5, 0.3, 'kitchen'] },
    { id: 'master', name: 'Master Bedroom', room: 'master', fx: 0.25, fz: 0.85, look: [0.85, 0.42] },
    { id: 'bath', name: 'Bathroom', room: 'bath', fx: 0.4, fz: 0.75, look: [0.7, 0.2] },
    { id: 'hall', name: 'Hallway', room: 'hall', fx: 0.5, fz: 0.3, look: [0.3, 1.8] },
  ],
}

function areaOf(t: Template) {
  return t.rooms.reduce((s, r) => s + r.w * r.d, 0)
}

const FLIP: Record<Side, Side> = { n: 'n', s: 's', e: 'w', w: 'e' }

/** Scale a template to the exact plan area, optionally mirroring east↔west. */
function realise(t: Template, area: number, mirror: boolean): Template {
  const s = Math.sqrt(area / areaOf(t))
  const minX = Math.min(...t.rooms.map((r) => r.x))
  const maxX = Math.max(...t.rooms.map((r) => r.x + r.w))
  const rooms = t.rooms.map((r) => {
    const x = mirror ? maxX - (r.x + r.w) + minX : r.x
    return { ...r, x: x * s, z: r.z * s, w: r.w * s, d: r.d * s }
  })
  const flipFx = (f?: number) => (f === undefined ? f : mirror ? 1 - f : f)
  const flipAlong = (side: Side | undefined, a?: number) => {
    if (a === undefined || !mirror) return a
    return side === 'n' || side === 's' ? 1 - a : a
  }
  return {
    rooms,
    links: t.links.map((l) => ({ ...l })), // `at` on shared edges is resolved geometrically; symmetric enough
    openings: t.openings.map((o) => ({ ...o, side: mirror ? FLIP[o.side] : o.side, at: flipAlong(o.side, o.at) })),
    items: t.items.map((i) => ({
      ...i,
      wall: i.wall && (mirror ? FLIP[i.wall] : i.wall),
      along: flipAlong(i.wall, i.along),
      fx: flipFx(i.fx),
      rot: i.rot === undefined ? undefined : mirror ? -i.rot : i.rot,
    })),
    spots: t.spots.map((sp) => ({
      ...sp,
      fx: flipFx(sp.fx)!,
      look: Array.isArray(sp.look) ? ([mirror ? 1 - sp.look[0] : sp.look[0], ...sp.look.slice(1)] as Spot['look']) : mirror ? FLIP[sp.look] : sp.look,
    })),
  }
}

export function apartmentLayout(level: number, apt: number): Layout {
  const f = FLOORS.find((x) => x.level === level)!
  const a = f.apartments.find((x) => x.id === apt)!
  // Floors 1–5: 1/2 corner (A), 3/4 lower corner (B), 5 centre (C).
  // Floor 6 (conceptual plan): 6.1/6.2 upper corners (A), 6.6/6.3 lower corners (B), 6.5/6.4 lower centre (C).
  const kind6: Record<number, [Template, boolean]> = { 1: [TEMPLATE_A, false], 2: [TEMPLATE_A, true], 3: [TEMPLATE_B, true], 4: [TEMPLATE_C, true], 5: [TEMPLATE_C, false], 6: [TEMPLATE_B, false] }
  const [tpl, mirror] =
    level === 6
      ? kind6[apt]
      : ([apt === 1 || apt === 2 ? TEMPLATE_A : apt === 3 || apt === 4 ? TEMPLATE_B : TEMPLATE_C, apt === 2 || apt === 4] as [Template, boolean])
  const r = realise(tpl, a.area, mirror)
  const palette = PALETTES[(level * 2 + apt) % PALETTES.length]
  return {
    key: `apt-${level}-${apt}`,
    kind: 'apartment',
    title: aptName(level, apt),
    subtitle: `${f.name} · ${a.area} m²`,
    area: a.area,
    height: 2.9,
    elevation: levelBase(level) + 0.32,
    ...r,
    palette,
    mirror,
  }
}

/* --------------------------- Commercial units --------------------------- */

const SHOP_PALETTE: Palette = {
  ...PALETTES[0],
  name: 'Shell & core — conceptual fit-out',
  floor: 'marble_tiles',
  floorTint: '#efe8dd',
  floorScale: 1.2,
  wall: '#ece6dd',
}

function cafe(): Template {
  const w = 10.6
  const d = 185 / w
  return {
    rooms: [R('shop', 'Commercial Unit 1', 'shop', 0, 0, w, d, 'polished')],
    links: [],
    openings: [
      { room: 'shop', side: 's', kind: 'storefront', width: w - 0.6, at: 0.5 },
      { room: 'shop', side: 'e', kind: 'entry', width: 1.0, at: 0.2 },
    ],
    items: [
      { type: 'wcBlock', room: 'shop', wall: 'n', along: 0.5, p: { w: 3.6, d: 2.8 } },
      { type: 'loungeSet', room: 'shop', fx: 0.2, fz: 0.25 },
      { type: 'barCounter', room: 'shop', fx: 0.6, fz: 0.45, rot: -90, p: { len: 3.2 } },
      { type: 'backBar', room: 'shop', wall: 'e', along: 0.45, p: { len: 3.4 } },
      { type: 'cafeTable', room: 'shop', fx: 0.2, fz: 0.62 },
      { type: 'cafeTable', room: 'shop', fx: 0.46, fz: 0.66 },
      { type: 'cafeTable', room: 'shop', fx: 0.25, fz: 0.84 },
      { type: 'cafeTable', room: 'shop', fx: 0.55, fz: 0.86 },
      { type: 'plant', room: 'shop', fx: 0.05, fz: 0.06, p: { h: 1.6 } },
      { type: 'plant', room: 'shop', fx: 0.05, fz: 0.48, p: { h: 1.5 } },
      { type: 'plant', room: 'shop', fx: 0.94, fz: 0.94, p: { h: 1.5 } },
      { type: 'plant', room: 'shop', fx: 0.8, fz: 0.72, p: { h: 1.5 } },
      { type: 'pendantRow', room: 'shop', fx: 0.4, fz: 0.75, p: { n: 4, span: 5 } },
      { type: 'pendantRow', room: 'shop', fx: 0.6, fz: 0.45, rot: 90, p: { n: 3, span: 2.8 } },
    ],
    spots: [
      { id: 'entrance', name: 'Storefront Entrance', room: 'shop', fx: 0.5, fz: 0.95, look: [0.45, 0.2] },
      { id: 'seating', name: 'Café Seating', room: 'shop', fx: 0.75, fz: 0.78, look: [0.15, 0.7] },
      { id: 'counter', name: 'Service Counter', room: 'shop', fx: 0.38, fz: 0.42, look: [0.8, 0.45] },
      { id: 'lounge', name: 'Lounge', room: 'shop', fx: 0.45, fz: 0.3, look: [0.1, 0.2] },
      { id: 'restrooms', name: 'Restrooms', room: 'shop', fx: 0.6, fz: 0.32, look: [0.5, 0.0] },
    ],
  }
}

function boutique(): Template {
  const w = 11
  const d = 195 / w
  return {
    rooms: [R('shop', 'Commercial Unit 2', 'shop', 0, 0, w, d, 'polished')],
    links: [],
    openings: [
      { room: 'shop', side: 's', kind: 'storefront', width: w - 0.6, at: 0.5 },
      { room: 'shop', side: 'w', kind: 'entry', width: 1.0, at: 0.2 },
    ],
    items: [
      { type: 'wcBlock', room: 'shop', wall: 'n', along: 0.38, p: { w: 3.6, d: 2.8 } },
      { type: 'reception', room: 'shop', fx: 0.78, fz: 0.18 },
      { type: 'rack', room: 'shop', wall: 'w', along: 0.42, p: { len: 2.4 } },
      { type: 'rack', room: 'shop', wall: 'w', along: 0.7, p: { len: 2.4 } },
      { type: 'rack', room: 'shop', wall: 'e', along: 0.5, p: { len: 2.4 } },
      { type: 'rack', room: 'shop', fx: 0.36, fz: 0.68, rot: 0, p: { len: 2.0, free: 1 } },
      { type: 'rack', room: 'shop', fx: 0.68, fz: 0.68, rot: 0, p: { len: 2.0, free: 1 } },
      { type: 'displayTable', room: 'shop', fx: 0.4, fz: 0.36 },
      { type: 'displayTable', room: 'shop', fx: 0.66, fz: 0.4 },
      { type: 'mirrorStand', room: 'shop', wall: 'e', along: 0.78 },
      { type: 'bench', room: 'shop', fx: 0.52, fz: 0.52 },
      { type: 'plant', room: 'shop', fx: 0.95, fz: 0.06, p: { h: 1.6 } },
      { type: 'plant', room: 'shop', fx: 0.05, fz: 0.94, p: { h: 1.5 } },
      { type: 'plant', room: 'shop', fx: 0.95, fz: 0.94, p: { h: 1.5 } },
      { type: 'pendantRow', room: 'shop', fx: 0.52, fz: 0.52, p: { n: 3, span: 4.5, kind: 'track' } },
    ],
    spots: [
      { id: 'entrance', name: 'Storefront Entrance', room: 'shop', fx: 0.5, fz: 0.95, look: [0.5, 0.2] },
      { id: 'display', name: 'Display Tables', room: 'shop', fx: 0.52, fz: 0.62, look: [0.5, 0.25] },
      { id: 'racks', name: 'Clothing Racks', room: 'shop', fx: 0.6, fz: 0.5, look: [0.0, 0.6] },
      { id: 'reception', name: 'Reception Desk', room: 'shop', fx: 0.45, fz: 0.4, look: [0.85, 0.15] },
      { id: 'restrooms', name: 'Restrooms', room: 'shop', fx: 0.5, fz: 0.36, look: [0.38, 0.0] },
    ],
  }
}

export function commercialLayout(unit: 1 | 2): Layout {
  const u = COMMERCIAL_UNITS.find((x) => x.id === unit)!
  const t = unit === 1 ? cafe() : boutique()
  return {
    key: `unit-${unit}`,
    kind: 'commercial',
    title: u.name,
    subtitle: `Ground Floor · ${u.area} m²`,
    area: u.area,
    height: 4.0,
    elevation: 0,
    concept: u.concept,
    ...t,
    palette: SHOP_PALETTE,
  }
}

export const ROOM_ORDER = ['living', 'kitchen', 'master', 'bath', 'hall', 'balcony']
