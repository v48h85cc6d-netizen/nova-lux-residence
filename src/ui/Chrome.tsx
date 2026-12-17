import { useEffect, useRef, useState } from 'react'
import { LIGHT_GROUPS, navigate, useStore, type View } from '../store'
import { COMMERCIAL_UNITS, FLOORS, aptCode, aptName, levelName } from '../data/project'
import { apartmentLayout, commercialLayout } from '../data/layouts'
import { director } from './director'

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`logo ${compact ? 'compact' : ''}`}>
      <svg viewBox="0 0 64 40" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M18 34V20h6v14M24 34V8h12v26M36 34V14h7v20M43 34V24h5v10" />
          <path d="M28 13h4M28 18h4M28 23h4M28 28h4" />
          <path d="M8 37c16-4 32-4 48 0" />
        </g>
      </svg>
      <span className="logo-text">
        <b>NOVA LUX</b>
        <i>RESIDENCE</i>
      </span>
    </span>
  )
}

export function Loader() {
  const { active, progress, label } = useStore((s) => s.loading)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (active) setGone(false)
    else {
      const t = setTimeout(() => setGone(true), 900)
      return () => clearTimeout(t)
    }
  }, [active])
  if (gone) return null
  return (
    <div className={`loader ${active ? '' : 'out'}`} role="status" aria-live="polite">
      <div className="loader-inner">
        <Logo />
        <div className="loader-bar">
          <span style={{ transform: `scaleX(${Math.max(0.03, progress)})` }} />
        </div>
        <div className="loader-label">
          {label} <span>{Math.round(progress * 100)}%</span>
        </div>
      </div>
    </div>
  )
}

export function IntroOverlay() {
  const view = useStore((s) => s.view)
  const loading = useStore((s) => s.loading.active)
  const [phase, setPhase] = useState(0)
  const intro = view.kind === 'intro'
  useEffect(() => {
    if (!intro || loading) return
    // ~4 s in all: the identity settles over the approach, then hands over to the site
    const ts = [setTimeout(() => setPhase(1), 200), setTimeout(() => setPhase(2), 3000)]
    return () => ts.forEach(clearTimeout)
  }, [intro, loading])
  return (
    <div className={`intro ${intro ? 'on' : 'off'}`} aria-hidden={!intro}>
      <div className={`intro-title p${phase}`}>
        <span className="rule" />
        <h1>Nova Lux</h1>
        <span className="sub">Residence</span>
      </div>
      {intro && (
        <button className="skip" onClick={() => director()?.skipIntro()}>
          Skip intro
        </button>
      )}
    </div>
  )
}

function crumbs(v: View): { label: string; to?: View }[] {
  const out: { label: string; to?: View }[] = [{ label: 'Residence', to: { kind: 'building' } }]
  if (v.kind === 'level') out.push({ label: v.level === 0 ? 'Ground Floor' : `Floor ${String(v.level).padStart(2, '0')}` })
  if (v.kind === 'space') {
    if (v.space.type === 'apartment') {
      const sp = v.space
      const a = FLOORS[sp.level - 1].apartments.find((x) => x.id === sp.apt)
      out.push({ label: `Floor ${String(sp.level).padStart(2, '0')}`, to: { kind: 'level', level: sp.level } })
      out.push({ label: `${aptName(sp.level, sp.apt)}${a ? ` · ${a.area} m²` : ''}`, to: v.room ? { kind: 'space', space: sp } : undefined })
      if (v.room) out.push({ label: apartmentLayout(sp.level, sp.apt).spots.find((s) => s.id === v.room)?.name ?? v.room })
    } else {
      const sp = v.space
      const u = COMMERCIAL_UNITS.find((x) => x.id === sp.unit)
      out.push({ label: 'Ground Floor', to: { kind: 'level', level: 0 } })
      out.push({ label: `Commercial Unit ${sp.unit}${u ? ` · ${u.area} m²` : ''}`, to: v.room ? { kind: 'space', space: sp } : undefined })
      if (v.room) out.push({ label: commercialLayout(sp.unit).spots.find((s) => s.id === v.room)?.name ?? v.room })
    }
  }
  return out
}

/** One step up the hierarchy: room → apartment → floor → building. */
function parentOf(v: View): View | null {
  if (v.kind === 'level') return { kind: 'building' }
  if (v.kind === 'space') {
    if (v.room) return { kind: 'space', space: v.space }
    return { kind: 'level', level: v.space.type === 'apartment' ? v.space.level : 0 }
  }
  return null
}

export function TopBar() {
  const view = useStore((s) => s.view)
  const busy = useStore((s) => s.busy)
  const setRefs = useStore((s) => s.setReferencesOpen)
  const setIndex = useStore((s) => s.setIndexOpen)
  if (view.kind === 'intro') return null
  const list = crumbs(view)
  const up = parentOf(view)
  return (
    <header className="topbar">
      <button className="brand" onClick={() => navigate({ kind: 'building' })} aria-label="NOVA LUX RESIDENCE — home">
        <Logo compact />
      </button>
      <nav className="context" aria-label="You are here">
        {up && (
          <button className="back" onClick={() => navigate(up)} disabled={busy} aria-label="Back one level">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
        )}
        <ol className="crumbs">
          {list.map((c, i) => (
            <li key={i} className="crumb">
              {c.to && i < list.length - 1 ? (
                <button onClick={() => navigate(c.to!)}>{c.label}</button>
              ) : (
                <span aria-current={i === list.length - 1 ? 'page' : undefined}>{c.label}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <div className="top-actions">
        <button className="txt-btn plans-btn" onClick={() => setRefs(true)}>
          Plans
        </button>
        <button className="menu-btn" onClick={() => setIndex(true)} aria-label="Open menu" aria-haspopup="dialog">
          <span className="menu-word">Menu</span>
          <span className="lines" aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}

export function HoverCard() {
  const hover = useStore((s) => s.hover)
  const busy = useStore((s) => s.busy)
  // ghost-click guard: the tap that opens a touch card must not also press the button that appears under it
  const shown = useRef({ id: '', t: 0 })
  if (hover && shown.current.id !== hover.id) shown.current = { id: hover.id, t: performance.now() }
  const fresh = () => performance.now() - shown.current.t < 450
  if (!hover || busy) return null
  const w = window.innerWidth
  const x = Math.min(Math.max(hover.x, 140), w - 140)
  const y = Math.max(hover.y, 120)
  const selectable = hover.id !== 'room' && !hover.id.endsWith('-info')
  return (
    <div className={`hovercard ${hover.touch ? 'touch' : ''} ${hover.below ? 'below' : ''}`} style={{ left: x, top: y }} role="tooltip">
      <div className="hc-title">{hover.title}</div>
      {hover.subtitle && <div className="hc-sub">{hover.subtitle}</div>}
      {hover.touch && selectable ? (
        <div className="hc-actions">
          <button className="primary sm" onClick={() => !fresh() && director()?.select(hover.id)}>
            Explore <span aria-hidden>→</span>
          </button>
          <button className="ghost sm" onClick={() => !fresh() && useStore.getState().setHover(null)} aria-label="Close">
            ✕
          </button>
        </div>
      ) : (
        selectable && <div className="hc-hint">Click to explore</div>
      )}
    </div>
  )
}

/** DAY | NIGHT and the lighting groups. Day appears only when a genuine daylight render is installed. */
export function EnvControls() {
  const view = useStore((s) => s.view)
  const time = useStore((s) => s.time)
  const dayAvailable = useStore((s) => s.dayAvailable)
  const lights = useStore((s) => s.lights)
  const floorLights = useStore((s) => s.floorLights)
  const busy = useStore((s) => s.busy)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState(false)
  if (view.kind !== 'building') return null
  const allOn = LIGHT_GROUPS.every((g) => lights[g.key])
  return (
    <div className={`env ${busy ? 'hide' : ''}`}>
      <div className="seg" role="radiogroup" aria-label="Time of day">
        <button
          role="radio"
          aria-checked={time === 'day'}
          className={time === 'day' ? 'on' : ''}
          onClick={() => {
            if (dayAvailable) useStore.getState().setTime('day')
            else {
              setNote(true)
              setTimeout(() => setNote(false), 3200)
            }
          }}
        >
          Day
        </button>
        <button role="radio" aria-checked={time === 'night'} className={time === 'night' ? 'on' : ''} onClick={() => useStore.getState().setTime('night')}>
          Night
        </button>
        <span className="sep" />
        <button className={`lights-btn ${open ? 'on' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          Lighting
        </button>
      </div>
      {note && <div className="env-note">The daylight render of this exact view is in production.</div>}
      {open && (
        <div className="env-panel" role="group" aria-label="Lighting">
          {LIGHT_GROUPS.map((g) => (
            <label key={g.key} className="sw">
              <span>{g.label}</span>
              <input type="checkbox" checked={lights[g.key]} onChange={() => useStore.getState().toggleLight(g.key)} />
              <i aria-hidden />
            </label>
          ))}
          <div className="floor-lights" role="group" aria-label="Apartment lights by floor">
            <span>Apartments by floor</span>
            {[6, 5, 4, 3, 2, 1].map((l) => (
              <button
                key={l}
                className={floorLights[l] && lights.interior ? 'on' : ''}
                aria-pressed={floorLights[l]}
                disabled={!lights.interior}
                onClick={() => useStore.getState().toggleFloorLight(l)}
                title={`${levelName(l)} apartment lights`}
              >
                {l}
              </button>
            ))}
          </div>
          <button className="ghost sm all" onClick={() => LIGHT_GROUPS.forEach((g) => useStore.getState().toggleLight(g.key, !allOn))}>
            {allOn ? 'All lights off' : 'All lights on'}
          </button>
        </div>
      )}
    </div>
  )
}

/** Discreet level index beside the façade; hovering lights the storey on the building. */
export function FacadeLegend() {
  const view = useStore((s) => s.view)
  const busy = useStore((s) => s.busy)
  if (view.kind !== 'building') return null
  const items = [
    ...[...FLOORS].reverse().map((f) => ({ id: `floor-${f.level}`, n: String(f.level).padStart(2, '0'), label: f.name, pending: false })),
  ]
  return (
    <>
      <div className={`facade-hint ${busy ? 'hide' : ''}`}>
        <span className="pulse" />
        Select a floor or a commercial unit directly on the building
      </div>
      <aside className={`legend ${busy ? 'hide' : ''}`} aria-label="Levels">
        {items.map((it) => (
          <button
            key={it.id}
            onMouseEnter={() => director()?.hoverFromUI(it.id)}
            onMouseLeave={() => director()?.hoverFromUI(null)}
            onFocus={() => director()?.hoverFromUI(it.id)}
            onBlur={() => director()?.hoverFromUI(null)}
            onClick={() => !it.pending && director()?.select(it.id)}
            className={it.pending ? 'pending' : ''}
            title={it.pending ? 'Floor plan to be supplied' : undefined}
          >
            <span className="n">{it.n}</span>
            <span className="l">{it.label}</span>
            {it.pending && <span className="tag">plan pending</span>}
          </button>
        ))}
        <div className="legend-sep" />
        {COMMERCIAL_UNITS.map((u) => (
          <button
            key={u.id}
            onMouseEnter={() => director()?.hoverFromUI(`unit-${u.id}`)}
            onMouseLeave={() => director()?.hoverFromUI(null)}
            onClick={() => director()?.select(`unit-${u.id}`)}
          >
            <span className="n">C{u.id}</span>
            <span className="l">{u.name}</span>
          </button>
        ))}
      </aside>
    </>
  )
}

const REFS = [
  { src: '/assets/ref/front.webp', label: 'Front Elevation' },
  { src: '/assets/ref/left.webp', label: 'Left Side Elevation' },
  { src: '/assets/ref/right.webp', label: 'Right Side Elevation' },
  { src: '/assets/ref/rear.webp', label: 'Rear Elevation' },
  { src: '/assets/ref/plan-0.webp', label: 'Ground Floor — Commercial' },
  ...FLOORS.map((f) => ({ src: f.planImage, label: `${f.name} — ${f.apartments.length} Apartments${f.conceptual ? ' (conceptual)' : ''}` })),
]

export function References() {
  const open = useStore((s) => s.referencesOpen)
  const set = useStore((s) => s.setReferencesOpen)
  const [big, setBig] = useState<number | null>(null)
  useEffect(() => {
    if (!open) setBig(null)
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') big !== null ? setBig(null) : set(false)
      else if (big !== null && e.key === 'ArrowRight') setBig((big + 1) % REFS.length)
      else if (big !== null && e.key === 'ArrowLeft') setBig((big - 1 + REFS.length) % REFS.length)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, big, set])
  if (!open) return null
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Plans and elevations">
      <div className="modal-head">
        <div>
          <div className="eyebrow">Architectural references</div>
          <h2>Plans &amp; Elevations</h2>
        </div>
        <button className="ghost" onClick={() => set(false)}>
          Close ✕
        </button>
      </div>
      <div className="ref-grid">
        {REFS.map((r, i) => (
          <button key={r.src} className="ref" onClick={() => setBig(i)}>
            <img src={r.src} alt={r.label} loading="lazy" />
            <span>{r.label}</span>
          </button>
        ))}
      </div>
      {big !== null && (
        <div className="lightbox" onClick={() => setBig(null)}>
          <img src={REFS[big].src} alt={REFS[big].label} />
          <div className="lb-cap">
            {REFS[big].label} · {big + 1} / {REFS.length}
          </div>
          <button
            className="ghost icon lb-nav prev"
            aria-label="Previous view"
            onClick={(e) => {
              e.stopPropagation()
              setBig((big - 1 + REFS.length) % REFS.length)
            }}
          >
            ‹
          </button>
          <button
            className="ghost icon lb-nav next"
            aria-label="Next view"
            onClick={(e) => {
              e.stopPropagation()
              setBig((big + 1) % REFS.length)
            }}
          >
            ›
          </button>
        </div>
      )}
    </div>
  )
}

type MenuSection = 'explore' | 'commercial' | 'apartments'

const GROUND_TOTAL = COMMERCIAL_UNITS.reduce((n, u) => n + u.area, 0)

export function IndexMenu() {
  const open = useStore((s) => s.indexOpen)
  const set = useStore((s) => s.setIndexOpen)
  const setSheet = useStore((s) => s.setSheet)
  const setRefs = useStore((s) => s.setReferencesOpen)
  const [sec, setSec] = useState<MenuSection>('apartments')
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (open) {
      setShown(true)
      const k = (e: KeyboardEvent) => e.key === 'Escape' && set(false)
      window.addEventListener('keydown', k)
      return () => window.removeEventListener('keydown', k)
    }
    const t = setTimeout(() => setShown(false), 450)
    return () => clearTimeout(t)
  }, [open, set])
  if (!open && !shown) return null
  const go = (v: View) => {
    set(false)
    navigate(v)
  }
  const residential = FLOORS.reduce((n, f) => n + f.apartments.length, 0)
  const items: { n: string; label: string; act: () => void; sec?: MenuSection }[] = [
    { n: '01', label: 'Home', act: () => go({ kind: 'building' }) },
    { n: '02', label: 'Explore Building', act: () => setSec('explore'), sec: 'explore' },
    { n: '03', label: 'Commercial Spaces', act: () => setSec('commercial'), sec: 'commercial' },
    { n: '04', label: 'Apartments', act: () => setSec('apartments'), sec: 'apartments' },
    { n: '05', label: 'About the Residence', act: () => setSheet('about') },
    { n: '06', label: 'Contact', act: () => setSheet('contact') },
  ]
  const pane = (which: MenuSection) => {
    if (which === 'explore')
      return (
        <div className="pane">
          <div className="pane-h">Ground floor and six residential floors</div>
          {[...FLOORS].reverse().map((f) => (
            <button key={f.level} className="row" onClick={() => go({ kind: 'level', level: f.level })}>
              <span className="r-n">{String(f.level).padStart(2, '0')}</span>
              <span className="r-l">{f.name}</span>
              <span className="r-m">
                {f.apartments.length} apartments · {f.totalArea} m²{f.conceptual ? ' · conceptual' : ''}
              </span>
            </button>
          ))}
          <button className="row" onClick={() => go({ kind: 'level', level: 0 })}>
            <span className="r-n">G</span>
            <span className="r-l">Ground Floor</span>
            <span className="r-m">2 commercial units · private entrance</span>
          </button>
          <button
            className="pane-link"
            onClick={() => {
              set(false)
              setRefs(true)
            }}
          >
            Front, left, right &amp; rear elevations · all floor plans <span aria-hidden>→</span>
          </button>
        </div>
      )
    if (which === 'commercial')
      return (
        <div className="pane">
          <div className="pane-h">Ground floor · {GROUND_TOTAL} m² across two units</div>
          {COMMERCIAL_UNITS.map((u) => (
            <button key={u.id} className="row" onClick={() => go({ kind: 'space', space: { type: 'commercial', unit: u.id } })}>
              <span className="r-n">C{u.id}</span>
              <span className="r-l">{u.name}</span>
              <span className="r-m">
                {u.area} m² · {u.concept}
              </span>
            </button>
          ))}
          <p className="pane-note">Each unit has its own street frontage. Residents use a separate private entrance set between them.</p>
        </div>
      )
    return (
      <div className="pane">
        <div className="pane-h">{residential} residences across six floors</div>
        {[...FLOORS].reverse().map((f) => (
          <div key={f.level} className="apt-floor">
            <button className="apt-floor-h" onClick={() => go({ kind: 'level', level: f.level })}>
              {f.name}
            </button>
            <div className="apt-chips">
              {f.apartments.map((a) => (
                <button key={a.id} onClick={() => go({ kind: 'space', space: { type: 'apartment', level: f.level, apt: a.id } })}>
                  <b>{aptCode(f.level, a.id).replace(/^0/, '')}</b>
                  <span>{a.area} m²</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className={`menu ${open ? 'open' : 'closing'}`} role="dialog" aria-modal="true" aria-label="Menu">
      <div className="menu-top">
        <Logo />
        <button className="menu-close" onClick={() => set(false)}>
          Close
          <span className="x" aria-hidden="true" />
        </button>
      </div>
      <div className="menu-body">
        <nav className="menu-nav" aria-label="Main">
          {items.map((it, i) => (
            <div key={it.n} className={`mi ${it.sec && it.sec === sec ? 'on' : ''}`} style={{ animationDelay: `${80 + i * 45}ms` }}>
              <button onMouseEnter={() => it.sec && setSec(it.sec)} onClick={it.act} aria-expanded={it.sec ? it.sec === sec : undefined}>
                <span className="mi-n">{it.n}</span>
                <span className="mi-l">{it.label}</span>
              </button>
              {it.sec && it.sec === sec && <div className="mi-pane">{pane(it.sec)}</div>}
            </div>
          ))}
        </nav>
        <div className="menu-pane" key={sec}>
          {pane(sec)}
        </div>
      </div>
      <div className="menu-foot">
        <span>Areas from the developer floor plans · sixth floor conceptual</span>
        <span>Interiors are interactive 3D visualisations, not photographs</span>
      </div>
    </div>
  )
}

/** Editorial sheets opened from the menu: About the Residence, Contact. */
export function Sheets() {
  const sheet = useStore((s) => s.sheet)
  const setSheet = useStore((s) => s.setSheet)
  useEffect(() => {
    if (!sheet) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setSheet(null)
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [sheet, setSheet])
  if (!sheet) return null
  return (
    <div className="sheet-wrap" onClick={() => setSheet(null)}>
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={sheet === 'about' ? 'About the residence' : 'Contact'}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="sheet-close" onClick={() => setSheet(null)}>
          Close <span className="x" aria-hidden="true" />
        </button>
        {sheet === 'about' ? <About /> : <Contact />}
      </section>
    </div>
  )
}

function About() {
  const setSheet = useStore((s) => s.setSheet)
  const residential = FLOORS.reduce((n, f) => n + f.apartments.length, 0)
  const resArea = FLOORS.reduce((n, f) => n + f.totalArea, 0)
  const sizes = FLOORS.flatMap((f) => f.apartments.map((a) => a.area))
  return (
    <div className="about">
      <div className="eyebrow">About the residence</div>
      <h2>
        Six floors of private residences, <em>above a street of its own.</em>
      </h2>
      <p className="lede">
        NOVA LUX RESIDENCE rises six residential floors above a ground floor of two commercial units. Residents arrive through a separate private
        entrance, set between the two storefronts, with its own lift and staircase.
      </p>
      <dl className="facts">
        <div>
          <dt>Residences</dt>
          <dd>{residential}</dd>
        </div>
        <div>
          <dt>Residential floors</dt>
          <dd>6</dd>
        </div>
        <div>
          <dt>Apartment sizes</dt>
          <dd>
            {Math.min(...sizes)}–{Math.max(...sizes)} m²
          </dd>
        </div>
        <div>
          <dt>Residential floor area</dt>
          <dd>{resArea.toLocaleString('en')} m²</dd>
        </div>
        <div>
          <dt>Commercial units</dt>
          <dd>2 · {GROUND_TOTAL} m²</dd>
        </div>
        <div>
          <dt>Residents' entrance</dt>
          <dd>Private</dd>
        </div>
      </dl>
      <div className="about-cols">
        <div>
          <h3>The residences</h3>
          <p>
            Floors one to five hold five apartments each; the sixth floor is planned with six. The plans pair an open living, dining and kitchen
            space with a bedroom suite, and most apartments open onto a balcony.
          </p>
        </div>
        <div>
          <h3>Street level</h3>
          <p>
            Two glazed commercial units of {COMMERCIAL_UNITS.map((u) => `${u.area} m²`).join(' and ')} frame the residents' entrance. The café and
            boutique fit-outs shown here are concepts that illustrate the space.
          </p>
        </div>
      </div>
      <p className="fine">
        Areas are taken from the developer floor plans; the sixth floor is a conceptual plan with indicative areas. Interior views are interactive 3D
        visualisations of a possible finish, not photographs. No figure here is a certified measurement.
      </p>
      <button className="btn dark" onClick={() => setSheet('contact')}>
        Enquire about a residence
      </button>
    </div>
  )
}

function Contact() {
  const view = useStore((s) => s.view)
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const interest =
    view.kind === 'space'
      ? view.space.type === 'apartment'
        ? `${aptName(view.space.level, view.space.apt)}, ${levelName(view.space.level)}`
        : `Commercial Unit ${view.space.unit}`
      : view.kind === 'level'
        ? levelName(view.level)
        : ''
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const body = new URLSearchParams()
    new FormData(e.currentTarget).forEach((v, k) => body.append(k, String(v)))
    setState('sending')
    try {
      // Netlify Forms: a static twin of this form in index.html lets the build register it
      const r = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() })
      setState(r.ok ? 'sent' : 'error')
    } catch {
      setState('error')
    }
  }
  if (state === 'sent')
    return (
      <div className="contact done">
        <div className="eyebrow">Thank you</div>
        <h2>Your enquiry has been received.</h2>
        <p className="lede">The sales team will reply by email.</p>
      </div>
    )
  return (
    <form className="contact" name="enquiry" method="POST" onSubmit={submit}>
      <div className="eyebrow">Contact</div>
      <h2>Arrange a private presentation</h2>
      <p className="lede">Leave your details and the residence you are interested in. The sales team will reply by email.</p>
      <input type="hidden" name="form-name" value="enquiry" />
      <p className="hp" aria-hidden="true">
        <label>
          Leave empty <input name="bot-field" tabIndex={-1} autoComplete="off" />
        </label>
      </p>
      <div className="fields">
        <label>
          <span>Name</span>
          <input name="name" required autoComplete="name" />
        </label>
        <label>
          <span>Email</span>
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          <span>Phone (optional)</span>
          <input name="phone" type="tel" autoComplete="tel" />
        </label>
        <label>
          <span>Interested in</span>
          <input name="interest" defaultValue={interest} placeholder="e.g. Apartment 3.2" />
        </label>
        <label className="full">
          <span>Message</span>
          <textarea name="message" rows={3} />
        </label>
      </div>
      {state === 'error' && <p className="form-error">The enquiry could not be sent from this preview. On the published Netlify site it is delivered to the sales inbox.</p>}
      <button className="btn dark" type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send enquiry'}
      </button>
    </form>
  )
}
