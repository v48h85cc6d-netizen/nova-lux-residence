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

The top bar holds a back button (one level up: room → apartment → floor → building)
and a breadcrumb trail (*Residence → Floor 06 → Apartment 6.4 · 68 m² → Living Room*).
**Menu** opens the full-screen navigation: Home, Explore Building (every level),
Commercial Spaces, Apartments (all 31 residences by floor), About the Residence and
Contact. The floor stepper, the façade legend and the browser back button also
navigate. **Plans** opens the front, left, right and rear elevations and all
floor plans. The enlarged view steps through them with the arrows or the ← → keys.

## Design system

Defined as CSS custom properties at the top of `src/styles.css`:

| Token | Value | Use |
| --- | --- | --- |
| `--charcoal` / `--ink` | `#1b1917` / `#131210` | Menu, intro, controls over imagery |
| `--ivory` / `--paper` | `#f3eee6` / `#f2ece2` | Panels, sheets, text on dark |
| `--champagne` | `#d9c8a9` | Fine accents, eyebrows on dark |
| `--bronze` | `#8a6d4f` | Accent and hover colour (used sparingly) |
| `--stone` / `--stone-ink` | `#a59d91` / `#6f675d` | Secondary text, hairlines |

Typography: Cormorant Garamond (display, light weights) and Manrope (interface,
wide tracking for labels). Controls over imagery use a soft charcoal veil. Panels are
warm paper. There are no gradients on controls and no bright gold.

## Intro

The intro runs for about 3.5 s after the (small) loader. It opens on the wide night
exterior, the façade lights rise, *NOVA LUX* settles in, and one slow approach hands
over to the site. **Skip intro** is available throughout. Deep links skip the intro.

## Contact form

The enquiry form posts to **Netlify Forms** (form name `enquiry`, with a honeypot
field). After the first deploy, open *Site configuration → Forms*, enable form
detection if asked, and add an email notification so enquiries reach the sales inbox.
On a local preview the form reports that it cannot send.

## What is real and what is conceptual

* **Exterior.** The supplied architectural renders. The front elevation is corrected to
  six residential storeys, and the right and rear references are made consistent with it.
  Night lighting (apartment windows per floor, balconies, façade LEDs, entrance,
  storefronts, garden lights, street and pathway lights) is driven by per-pixel masks.
  It is switchable, not a brightness filter.
* **Comfort grade.** The night render gets a soft highlight roll-off and slightly
  calmer warm tones in the shader, so windows and LEDs no longer clip.
* **Day.** Disabled until a genuine daylight render of the same camera exists. The
  shader already supports it: set `PLATE_DAY_URL` in `src/engine/PlateWorld.ts`.
* **Floor plans.** Traced from the supplied plans. The sixth floor (6 apartments,
  470 m² total) is labelled *conceptual*. Lift and stair placement is not certified.
* **Interiors.** Rendered in real time from three apartment templates (mirrored as
  the plans require). Each room's viewpoint is computed from the built geometry
  (small rooms are framed from their doorway). They are **not** 360° photographs, and
  the UI says "3D Interior", not 360°. The walk camera is an ultra-wide, level,
  rectilinear lens (≈92° horizontal, ≈100° in small rooms), set at 1.42 m like an
  architectural photograph, so verticals stay straight and nothing fisheyes.
  **Day / Evening** inside are two genuine lighting set-ups (different sky HDRIs,
  sun height and colour, lamp levels), not a filter. The sixth-floor apartments reuse the templates,
  so their room layouts are indicative only.
* **3D floor view.** The storey-by-storey view uses a simplified massing model of the
  building. The photographic renders are used for the exterior.

## Performance notes

* The exterior is one photographic plate plus masks (≈1 draw call). The 3D floor world
  loads in the background after the intro, and interiors are code-split and loaded on
  demand.
* Interior shaders compile with `compileAsync` behind the loader. In production,
  three.js shader error checks are off, so drivers that support parallel compile do
  not stall the main thread.
* Phones get a lower pixel ratio (≤ 1.6), no antialias, no ambient-occlusion pass and
  smaller shadow maps.
* Software-rendering profiles show JavaScript is a small share of the frame time. The
  remaining cost on weak GPUs is the GPU itself, so short hitches can still happen on
  low-end phones when a space is first entered.

## Assets

* Building renders and floor plans: supplied by the client (`public/assets/render`,
  `public/assets/ref`).
* HDRIs, PBR textures and furniture models: [Poly Haven](https://polyhaven.com), CC0.
