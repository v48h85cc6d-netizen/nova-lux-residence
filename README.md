# NOVA LUX RESIDENCE — interactive residence explorer

An interactive presentation of a six-storey luxury residence with two ground-floor
commercial units. The building itself is the navigation: hover or tap a storey or a
shop on the photographic façade, fly into its floor plan, pick an apartment, pick a
room and step inside.

Built with React 19, TypeScript, Vite, three.js (r187), GSAP and zustand.

## Run locally

```bash
npm install
npm run dev        # development server at http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build at http://localhost:4173
```

Node 20 or newer is required (developed with Node 22).

## Deploy to Netlify

The repository includes `netlify.toml` (build `npm run build`, publish `dist`, Node 22).

**From Git:** in Netlify choose *Add new site → Import an existing project*, pick this
repository and branch, and keep the detected settings. Every push redeploys.

**Manual:** run `npm run build`, then drag the `dist/` folder (or the
`NOVA-LUX-NETLIFY-DEPLOY.zip` release archive, which holds the same files with
`index.html` at its root) onto *Sites → Deploy manually* in the Netlify dashboard,
or use the CLI:

```bash
npx netlify-cli deploy --dir=dist           # draft URL
npx netlify-cli deploy --dir=dist --prod    # production
```

Routing is hash-based, so no redirect rules are needed.

## Navigation & deep links

| Route | Shows |
| --- | --- |
| `#/building` | Photographic night elevation with hotspots |
| `#/ground` | Ground floor: Unit 1, residential entrance, Unit 2 |
| `#/floor/N` | Residential floor plan, N = 1–6 |
| `#/floor/N/apartment/M` | Apartment (M = 1–5; 1–6 on floor 6) |
| `…/room/ID` | A room inside the apartment |
| `#/commercial/U[/zone/ID]` | Commercial unit 1 or 2 |

Breadcrumbs, the floor stepper, the façade legend and the browser back button all
navigate. *Plans & Elevations* opens the front, left, right and rear elevations and all
floor plans. The enlarged view steps through them with the arrows or the ← → keys.

## What is real and what is conceptual

* **Exterior.** The supplied architectural renders. The front elevation is corrected to
  six residential storeys, and the right and rear references are made consistent with it.
  Night lighting (apartment windows per floor, balconies, façade LEDs, entrance,
  storefronts, garden lights, street and pathway lights) is driven by per-pixel masks.
  It is switchable, not a brightness filter.
* **Day.** Disabled until a genuine daylight render of the same camera exists. The
  shader already supports it: set `PLATE_DAY_URL` in `src/engine/PlateWorld.ts`.
* **Floor plans.** Traced from the supplied plans. The sixth floor (6 apartments,
  470 m² total) is labelled *conceptual*. Lift and stair placement is not certified.
* **Interiors.** Rendered in real time from three apartment templates (mirrored as
  the plans require). Each room's viewpoint is computed from the built geometry
  (small rooms are framed from their doorway). They are **not** 360° photographs, and
  the UI says "3D Interior", not 360°. The sixth-floor apartments reuse the templates,
  so their room layouts are indicative only.
* **3D floor view.** The storey-by-storey view uses a simplified massing model of the
  building. The photographic renders are used for the exterior.

## Assets

* Building renders and floor plans: supplied by the client (`public/assets/render`,
  `public/assets/ref`).
* HDRIs, PBR textures and furniture models: [Poly Haven](https://polyhaven.com), CC0.
