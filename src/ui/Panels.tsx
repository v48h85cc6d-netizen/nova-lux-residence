import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { navigate, useStore, type SpaceRef } from '../store'
import { COMMERCIAL_UNITS, FLOORS, aptCode, aptName, GROUND_FLOOR, UNIT_POLYS, levelName, type Poly } from '../data/project'
import { apartmentLayout, commercialLayout, type Layout } from '../data/layouts'
import { director } from './director'

const pad = (n: number) => String(n).padStart(2, '0')

/** Vertical storey selector — moves the camera physically between levels. */
function LevelStepper({ current }: { current: number }) {
  const busy = useStore((s) => s.busy)
  return (
    <div className="stepper" role="group" aria-label="Change floor">
      {[6, 5, 4, 3, 2, 1, 0].map((l) => (
        <button
          key={l}
          className={l === current ? 'on' : ''}
          disabled={busy && l !== current}
          onClick={() => l !== current && navigate({ kind: 'level', level: l })}
          aria-label={levelName(l)}
          aria-current={l === current}
        >
          {l === 0 ? 'G' : l}
        </button>
      ))}
    </div>
  )
}

/** The developer's plan with the selected region outlined. */
function PlanInset({ src, poly, alt }: { src: string; poly?: Poly; alt: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="inset" onClick={() => setOpen(true)} aria-label={`Enlarge ${alt}`}>
        <span className="inset-img">
          <img src={src} alt={alt} />
          {poly && (
            <svg viewBox="0 0 1 1" preserveAspectRatio="none">
              <polygon points={poly.map(([u, v]) => `${u},${v}`).join(' ')} />
            </svg>
          )}
        </span>
        <span className="inset-cap">Developer plan · tap to enlarge</span>
      </button>
      {open &&
        createPortal(
          <div className="lightbox" onClick={() => setOpen(false)}>
            <img src={src.replace('plancrop', 'plan')} alt={alt} />
            <div className="lb-cap">{alt}</div>
          </div>,
          document.body,
        )}
    </>
  )
}

export function LevelPanel() {
  const view = useStore((s) => s.view)
  const busy = useStore((s) => s.busy)
  if (view.kind !== 'level') return null
  const L = view.level
  const hov = (id: string | null) => director()?.hoverFromUI(id)
  if (L === 0) {
    return (
      <>
      <aside className="panel" key="g">
        <div className="eyebrow">Level G · Street level</div>
        <h2>Ground Floor</h2>
        <div className="stats">
          <div>
            <b>2</b>
            <span>Commercial units</span>
          </div>
          <div>
            <b>{GROUND_FLOOR.totalArea}</b>
            <span>m² total area</span>
          </div>
        </div>
        <ul className="list">
          {COMMERCIAL_UNITS.map((u) => (
            <li key={u.id}>
              <button
                onMouseEnter={() => hov(`unit-${u.id}`)}
                onMouseLeave={() => hov(null)}
                disabled={busy}
                onClick={() => navigate({ kind: 'space', space: { type: 'commercial', unit: u.id } })}
              >
                <span className="idx">C{u.id}</span>
                <span className="nm">{u.name}</span>
                <span className="ar">{u.area} m²</span>
                <span className="go" aria-hidden>
                  →
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="note" onMouseEnter={() => hov('lobby')} onMouseLeave={() => hov(null)}>
          <b>Private residential entrance</b>
          Independent lobby with its own elevator and staircase, fully separate from both commercial units.
        </div>
        <PlanInset src="/assets/ref/plancrop-0.webp" alt="Ground floor plan" />
      </aside>
      <LevelStepper current={0} />
      </>
    )
  }
  const f = FLOORS[L - 1]
  return (
    <>
    <aside className="panel" key={L}>
      <div className="eyebrow">Residential level {pad(L)}</div>
      <h2>{f.name}</h2>
      <div className="stats">
        <div>
          <b>{f.apartments.length}</b>
          <span>Apartments</span>
        </div>
        <div>
          <b>{f.totalArea}</b>
          <span>m² floor area</span>
        </div>
      </div>
      <p className="hint-line">Select an apartment on the plan or below.</p>
      {f.conceptual && (
        <p className="concept-note">Conceptual floor plan supplied for presentation. Areas are indicative, not certified measurements.</p>
      )}
      <ul className="list">
        {f.apartments.map((a) => (
          <li key={a.id}>
            <button
              onMouseEnter={() => hov(`apt-${a.id}`)}
              onMouseLeave={() => hov(null)}
              disabled={busy}
              onClick={() => navigate({ kind: 'space', space: { type: 'apartment', level: L, apt: a.id } })}
            >
              <span className="idx">{aptCode(L, a.id)}</span>
              <span className="nm">{aptName(L, a.id)}</span>
              <span className="ar">{a.area} m²</span>
              <span className="go" aria-hidden>
                →
              </span>
            </button>
          </li>
        ))}
      </ul>
      <PlanInset src={f.planCrop} alt={`${f.name} plan`} />
    </aside>
    <LevelStepper current={L} />
    </>
  )
}

function useLayout(space: SpaceRef | null): Layout | null {
  if (!space) return null
  return space.type === 'apartment' ? apartmentLayout(space.level, space.apt) : commercialLayout(space.unit)
}

export function SpacePanel() {
  const view = useStore((s) => s.view)
  const busy = useStore((s) => s.busy)
  const space = view.kind === 'space' && !view.room ? view.space : null
  const layout = useLayout(space)
  if (!space || !layout) return null
  const isApt = space.type === 'apartment'
  const level = isApt ? space.level : 0
  const first = layout.spots[0].id
  const sib = isApt
    ? FLOORS[level - 1].apartments.map((a) => a.id)
    : COMMERCIAL_UNITS.map((u) => u.id)
  const curId = isApt ? space.apt : space.unit
  const go = (id: number) =>
    navigate({ kind: 'space', space: isApt ? { type: 'apartment', level, apt: id } : { type: 'commercial', unit: id as 1 | 2 } })
  return (
    <aside className="panel" key={layout.key}>
      <div className="eyebrow">
        {isApt ? `${levelName(level)} · Level ${pad(level)}` : 'Ground Floor · Commercial'}
      </div>
      <div className="title-row">
        <h2>{layout.title}</h2>
        <div className="sib">
          {sib.map((id) => (
            <button key={id} className={id === curId ? 'on' : ''} disabled={busy} onClick={() => id !== curId && go(id)}>
              {id}
            </button>
          ))}
        </div>
      </div>
      <div className="stats">
        <div>
          <b>{layout.area}</b>
          <span>m² total area</span>
        </div>
        <div>
          <b>{isApt ? pad(level) : 'G'}</b>
          <span>{isApt ? 'Floor' : 'Level'}</span>
        </div>
        <div>
          <b>{layout.spots.length}</b>
          <span>{isApt ? 'Viewpoints' : 'Zones'}</span>
        </div>
      </div>
      <button className="primary wide" disabled={busy} onClick={() => navigate({ ...view, room: first } as typeof view)}>
        Enter 3D Interior <span aria-hidden>→</span>
      </button>
      <div className="sub-h">{isApt ? 'Rooms' : 'Zones'}</div>
      <div className="chips">
        {layout.spots.map((s) => (
          <button key={s.id} disabled={busy} onClick={() => navigate({ ...view, room: s.id } as typeof view)}>
            {s.name}
          </button>
        ))}
      </div>
      <div className="finish">
        <span>{isApt ? 'Finish concept' : 'Fit-out concept'}</span>
        {isApt ? layout.palette.name : layout.concept}
      </div>
      {isApt ? (
        <PlanInset src={FLOORS[level - 1].planCrop} poly={FLOORS[level - 1].polys[space.apt]} alt={`${levelName(level)} plan — ${aptName(level, space.apt)}`} />
      ) : (
        <PlanInset src="/assets/ref/plancrop-0.webp" poly={UNIT_POLYS[space.unit]} alt={`Ground floor plan — Commercial Unit ${space.unit}`} />
      )}
      <p className="fine">
        {isApt && FLOORS[level - 1].conceptual
          ? 'Area from the conceptual sixth-floor plan (indicative, not certified). '
          : 'Area from the developer plan. '}
        The 3D interior is an interactive conceptual model following the plan's room arrangement; room dimensions are indicative.
        {isApt ? '' : ' Furniture shows a possible fit-out.'}
      </p>
      <button className="ghost wide" onClick={() => navigate({ kind: 'level', level })}>
        ← Back to {levelName(level)}
      </button>
    </aside>
  )
}

export function WalkBar() {
  const view = useStore((s) => s.view)
  const busy = useStore((s) => s.busy)
  const [hint, setHint] = useState(true)
  const tod = useStore((s) => s.interiorTime)
  const setTod = useStore((s) => s.setInteriorTime)
  const space = view.kind === 'space' && view.room ? view.space : null
  const layout = useLayout(space)
  useEffect(() => {
    if (!space) return
    setHint(true)
    const t = setTimeout(() => setHint(false), 6000)
    return () => clearTimeout(t)
  }, [space?.type, space && (space.type === 'apartment' ? `${space.level}-${space.apt}` : space.unit)])
  const room = view.kind === 'space' ? view.room : undefined
  useEffect(() => {
    // keep the active room chip visible when the list scrolls (phones, long apartments)
    document.querySelector('.walkbar .rooms button.on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [room, layout])
  if (!space || !layout || view.kind !== 'space') return null
  const cur = layout.spots.find((s) => s.id === view.room)
  const isApt = space.type === 'apartment'
  return (
    <>
      <div className="walk-info">
        <div className="eyebrow">
          {layout.title} · {isApt ? levelName(space.level) : 'Ground Floor'} · {layout.area} m²
        </div>
        <h2 key={view.room}>{cur?.name ?? ''}</h2>
      </div>
      <div className={`walk-hint ${hint ? '' : 'hide'}`}>
        <span className="drag-ico" aria-hidden />
        Drag to look around · Scroll or pinch to zoom · Tap a label to move
      </div>
      <div className="walkbar" role="toolbar" aria-label="Room navigation">
        <button className="ghost back" onClick={() => navigate({ kind: 'space', space })} disabled={busy}>
          <span aria-hidden>←</span> 3D Plan
        </button>
        <div className="rooms">
          {layout.spots.map((s) => (
            <button
              key={s.id}
              className={s.id === view.room ? 'on' : ''}
              disabled={busy}
              onClick={() => s.id !== view.room && navigate({ kind: 'space', space, room: s.id })}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="tod" role="group" aria-label="Interior lighting">
          {(['day', 'evening'] as const).map((t) => (
            <button key={t} className={tod === t ? 'on' : ''} aria-pressed={tod === t} onClick={() => setTod(t)}>
              {t === 'day' ? 'Day' : 'Evening'}
            </button>
          ))}
        </div>
        <div className="zoom">
          <button className="ghost icon" onClick={() => director()?.zoom(8)} aria-label="Zoom out">
            −
          </button>
          <button className="ghost icon" onClick={() => director()?.zoom(-8)} aria-label="Zoom in">
            +
          </button>
        </div>
      </div>
    </>
  )
}
