import type { ReactNode } from 'react'
import './SplitScreen.css'

interface PaneConfig {
  title: string
  children: ReactNode
  /** Remove body padding so the child can manage its own layout (e.g. NavBar) */
  noPadding?: boolean
}

interface SplitScreenProps {
  left: PaneConfig
  right: PaneConfig
}

export default function SplitScreen({ left, right }: SplitScreenProps) {
  return (
    <div className="split-screen">
      {/* Left pane */}
      <section className="split-pane">
        <div className="split-pane-header">{left.title}</div>
        <div className={`split-pane-body${left.noPadding ? ' split-pane-body--no-padding' : ''}`}>
          {left.children}
        </div>
      </section>

      {/* Divider */}
      <div className="split-divider" aria-hidden="true" />

      {/* Right pane */}
      <section className="split-pane">
        <div className="split-pane-header">{right.title}</div>
        <div className={`split-pane-body${right.noPadding ? ' split-pane-body--no-padding' : ''}`}>
          {right.children}
        </div>
      </section>
    </div>
  )
}
