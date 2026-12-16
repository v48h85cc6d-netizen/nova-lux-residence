/**
 * NOVA LUX RESIDENCE — project data.
 *
 * All apartment and commercial areas are taken verbatim from the developer's
 * floor-plan references (public/assets/ref/plan-*.webp). Nothing here is
 * invented: counts, numbering and areas match the supplied plans exactly.
 */

export type LevelId = 0 | 1 | 2 | 3 | 4 | 5

export interface Apartment {
  id: number // 1..5 as numbered on the plans
  area: number // m², from the reference plan
}

export interface ResidentialFloor {
  level: Exclude<LevelId, 0>
  name: string
  ordinal: string
  totalArea: number // "Total Floor Area" from the plan
  apartments: Apartment[]
  planImage: string
  planCrop: string
}

export interface CommercialUnit {
  id: 1 | 2
  name: string
  area: number
  concept: string
}

export const PROJECT = {
  name: 'NOVA LUX',
  subtitle: 'RESIDENCE',
}

export const COMMERCIAL_UNITS: CommercialUnit[] = [
  { id: 1, name: 'Commercial Unit 1', area: 185, concept: 'Café & lounge fit-out concept' },
  { id: 2, name: 'Commercial Unit 2', area: 195, concept: 'Boutique retail fit-out concept' },
]

export const GROUND_FLOOR = {
  level: 0 as const,
  name: 'Ground Floor',
  totalArea: 380,
  planImage: '/assets/ref/plan-0.webp',
  planCrop: '/assets/ref/plancrop-0.webp',
}

const ORD = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth']

function floor(level: 1 | 2 | 3 | 4 | 5, totalArea: number, areas: number[]): ResidentialFloor {
  return {
    level,
    name: `${ORD[level]} Floor`,
    ordinal: ORD[level],
    totalArea,
    apartments: areas.map((area, i) => ({ id: i + 1, area })),
    planImage: `/assets/ref/plan-${level}.webp`,
    planCrop: `/assets/ref/plancrop-${level}.webp`,
  }
}

export const FLOORS: ResidentialFloor[] = [
  floor(1, 380, [85, 90, 70, 75, 60]),
  floor(2, 416, [92, 78, 68, 96, 82]),
  floor(3, 440, [95, 80, 72, 105, 88]),
  floor(4, 441, [88, 102, 65, 110, 76]),
  floor(5, 488, [120, 85, 70, 115, 98]),
]

export const getFloor = (level: number) => FLOORS.find((f) => f.level === level)

export const levelName = (level: number) => (level === 0 ? 'Ground Floor' : `${ORD[level]} Floor`)

/* ------------------------------------------------------------------------ */
/* Hotspot polygons on the cropped plan images, in normalised UV (0..1)     */
/* u → right, v → down. Measured from the supplied plan images.             */
/* ------------------------------------------------------------------------ */

export type Poly = [number, number][]

/** Residential template — identical structure on floors 1-5. */
export const APARTMENT_POLYS: Record<number, Poly> = {
  1: [
    [0.012, 0.075], [0.42, 0.075], [0.42, 0.46], [0.012, 0.46],
  ],
  2: [
    [0.555, 0.075], [0.985, 0.075], [0.985, 0.46], [0.555, 0.46],
  ],
  3: [
    [0.01, 0.462], [0.36, 0.462], [0.36, 0.835], [0.01, 0.835],
  ],
  5: [
    [0.365, 0.54], [0.618, 0.54], [0.618, 0.835], [0.365, 0.835],
  ],
  4: [
    [0.622, 0.462], [0.99, 0.462], [0.99, 0.835], [0.622, 0.835],
  ],
}

export const CORE_POLY_RES: Poly = [
  [0.42, 0.075], [0.555, 0.075], [0.555, 0.46], [0.62, 0.46], [0.62, 0.54], [0.36, 0.54], [0.36, 0.46], [0.42, 0.46],
]

export const UNIT_POLYS: Record<1 | 2, Poly> = {
  1: [
    [0.015, 0.07], [0.395, 0.07], [0.395, 0.825], [0.015, 0.825],
  ],
  2: [
    [0.552, 0.07], [0.982, 0.07], [0.982, 0.825], [0.552, 0.825],
  ],
}

export const LOBBY_POLY: Poly = [
  [0.397, 0.07], [0.55, 0.07], [0.55, 0.88], [0.397, 0.88],
]

/* ------------------------------------------------------------------------ */
/* Building massing (conceptual — elevations carry no dimensions).          */
/* ------------------------------------------------------------------------ */

export const BUILDING = {
  width: 26, // x
  depth: 18, // z — proportion derived from front vs side elevations (conceptual)
  groundHeight: 4.6,
  floorHeight: 3.3,
}

export const levelBase = (level: number) =>
  level === 0 ? 0 : BUILDING.groundHeight + (level - 1) * BUILDING.floorHeight

export const levelHeight = (level: number) => (level === 0 ? BUILDING.groundHeight : BUILDING.floorHeight)

export const roofY = levelBase(5) + BUILDING.floorHeight

/**
 * Where each cropped plan image sits on the 3D slab (metres, building
 * centred at the origin, façade line at z = +depth/2). The residential plan is
 * fitted so its outer walls meet the façade; the ground-floor plan keeps its
 * own proportions and is aligned to the storefront line.
 */
export const PLAN_PLACEMENT = {
  residential: { width: 26, depth: 23.2, cx: 0, cz: 1.23 },
  ground: { width: 26, depth: 17.9, cx: 0, cz: 3.63 },
}

export function planToWorld(level: number, u: number, v: number): [number, number] {
  const p = level === 0 ? PLAN_PLACEMENT.ground : PLAN_PLACEMENT.residential
  return [p.cx + (u - 0.5) * p.width, p.cz + (v - 0.5) * p.depth]
}
