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
    const ts = [setTimeout(() => setPhase(1), 600), setTimeout(() => setPhase(2), 2400), setTimeout(() => setPhase(3), 5600)]
    return () => ts.forEach(clearTimeout)
  }, [intro, loading])
  return (
    <div className={`intro ${intro ? 'on' : 'off'}`} aria-hidden={!intro}>
      <div className="letterbox top" />
      <div className="letterbox bottom" />
      <div className={`intro-title p${phase}`}>
        <small>An address of quiet distinction</small>
        <h1>NOVA LUX</h1>
        <span>RESIDENCE</span>
      </div>
      {intro && !loading && (
        <button className="skip" onClick={() => director()?.skipIntro()}>
          Skip Intro <span aria-hidden>→</span>
        </button>
      )}
    </div>
  )
}

function crumbs(v: View): { label: string; to?: View }[] {
  const out: { label: string; to?: View }[] = [{ label: 'Building', to: { kind: 'building' } }]
  if (v.kind === 'level') out.push({ label: levelName(v.level) })
  if (v.kind === 'space') {
    if (v.space.type === 'apartment') {
      out.push({ label: levelName(v.space.level), to: { kind: 'level', level: v.space.level } })
      out.push({ label: aptName(v.space.level, v.space.apt), to: v.room ? { kind: 'space', space: v.space } : undefined })
      if (v.room) out.push({ label: apartmentLayout(v.space.level, v.space.apt).spots.find((s) => s.id === v.room)?.name ?? v.room })
    } else {
      out.push({ label: 'Ground Floor', to: { kind: 'level', level: 0 } })
      out.push({ label: `Commercial Unit ${v.space.unit}`, to: v.room ? { kind: 'space', space: v.space } : undefined })
      if (v.room) out.push({ label: commercialLayout(v.space.unit).spots.find((s) => s.id === v.room)?.name ?? v.room })
    }
  }
  return out
}

export function TopBar() {
  const view = useStore((s) => s.view)
  const setRefs = useStore((s) => s.setReferencesOpen)
  const setIndex = useStore((s) => s.setIndexOpen)
  if (view.kind === 'intro') return null
  const list = crumbs(view)
  return (
    <header className="topbar">
      <button className="brand" onClick={() => navigate({ kind: 'building' })} aria-label="NOVA LUX RESIDENCE — back to building">
        <Logo compact />
      </button>
      <nav className="crumbs" aria-label="Breadcrumb">
        {list.map((c, i) => (
          <span key={i} className="crumb">
            {i > 0 && <span className="sep">/</span>}
            {c.to && i < list.length - 1 ? (
              <button onClick={() => navigate(c.to!)}>{c.label}</button>
            ) : (
              <span aria-current={i === list.length - 1 ? 'page' : undefined}>{c.label}</span>
            )}
          </span>
        ))}
      </nav>
      <div className="top-actions">
        <button className="ghost" onClick={() => setRefs(true)}>
          Plans &amp; Elevations
        </button>
        <button className="ghost icon" onClick={() => setIndex(true)} aria-label="Open residence index">
          <span className="burger" />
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

export function IndexMenu() {
  const open = useStore((s) => s.indexOpen)
  const set = useStore((s) => s.setIndexOpen)
  if (!open) return null
  const go = (v: View) => {
    set(false)
    navigate(v)
  }
  return (
    <div className="drawer-wrap" onClick={() => set(false)}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Residence index">
        <div className="drawer-head">
          <Logo />
          <button className="ghost icon" onClick={() => set(false)} aria-label="Close">
            ✕
          </button>
        </div>
        <button className="drawer-link strong" onClick={() => go({ kind: 'building' })}>
          The Building
        </button>
        {[...FLOORS].reverse().map((f) => (
          <div key={f.level} className="drawer-group">
            <button className="drawer-link strong" onClick={() => go({ kind: 'level', level: f.level })}>
              {f.name} <span>{f.totalArea} m²</span>
            </button>
            <div className="drawer-apts">
              {f.apartments.map((a) => (
                <button key={a.id} onClick={() => go({ kind: 'space', space: { type: 'apartment', level: f.level, apt: a.id } })}>
                  Apt {aptCode(f.level, a.id).replace(/^0/, '')} · {a.area} m²
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="drawer-group">
          <button className="drawer-link strong" onClick={() => go({ kind: 'level', level: 0 })}>
            Ground Floor <span>380 m²</span>
          </button>
          <div className="drawer-apts">
            {COMMERCIAL_UNITS.map((u) => (
              <button key={u.id} onClick={() => go({ kind: 'space', space: { type: 'commercial', unit: u.id } })}>
                Unit {u.id} · {u.area} m²
              </button>
            ))}
          </div>
        </div>
        <p className="fine">
          Areas are taken from the developer floor plans. Interior visualisations are conceptual and room dimensions indicative.
        </p>
      </aside>
    </div>
  )
}
