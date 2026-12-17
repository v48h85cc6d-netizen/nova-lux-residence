import { useEffect, useRef } from 'react'
import { Director } from './engine/Director'
import { hashToView, useStore } from './store'
import { setDirector, director } from './ui/director'
import { EnvControls, FacadeLegend, HoverCard, IndexMenu, IntroOverlay, Loader, References, Sheets, TopBar } from './ui/Chrome'
import { LevelPanel, SpacePanel, WalkBar } from './ui/Panels'

export default function App() {
  const stage = useRef<HTMLDivElement>(null)
  const view = useStore((s) => s.view)

  useEffect(() => {
    if (!stage.current || director()) return
    const d = new Director(stage.current)
    setDirector(d)
    ;(window as unknown as { __director: Director }).__director = d // QA hook
    const initial = hashToView(location.hash) ?? { kind: 'intro' as const }
    useStore.getState().setView(initial)
    d.init(initial).catch((e) => {
      console.error(e)
      useStore.getState().setLoading({ label: 'Unable to start 3D — please reload', progress: 0 })
    })
    const onPop = () => {
      const v = hashToView(location.hash) ?? { kind: 'building' as const }
      useStore.getState().setView(v)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    director()?.go(view)
  }, [view])

  const loading = useStore((s) => s.loading.active)
  const mode = view.kind === 'space' ? (view.room ? 'walk' : 'plan') : view.kind
  return (
    <div className={`app mode-${mode} ${mode === 'intro' && !loading ? 'intro-run' : ''}`}>
      <div className="stage" ref={stage} />
      <IntroOverlay />
      <TopBar />
      <FacadeLegend />
      <EnvControls />
      <LevelPanel />
      <SpacePanel />
      <WalkBar />
      <HoverCard />
      <References />
      <IndexMenu />
      <Sheets />
      <Loader />
    </div>
  )
}
