import React from 'react'
import ReactDOM from 'react-dom/client'
import { LazyMotion, MotionConfig } from 'motion/react'
import App from './App'
import './styles.css'

// The animation engine loads after the app starts; until then everything simply appears in place.
const loadMotionFeatures = () => import('./lib/motionFeatures').then((module) => module.default)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* "user": anyone who asks their system for reduced motion gets instant changes instead of movement. */}
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadMotionFeatures} strict>
        <App />
      </LazyMotion>
    </MotionConfig>
  </React.StrictMode>,
)
