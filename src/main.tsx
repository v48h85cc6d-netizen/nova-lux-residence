import { createRoot } from 'react-dom/client'
import './styles.css'
import gsap from 'gsap'
import App from './App'
import { useStore } from './store'

// Navigation transitions must always complete in real time, even on slow frames.
gsap.ticker.lagSmoothing(0)
// Expose state for automated QA (read-only use).
;(window as unknown as { __nova: typeof useStore }).__nova = useStore

createRoot(document.getElementById('root')!).render(<App />)
