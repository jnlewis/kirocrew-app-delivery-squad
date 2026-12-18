import { useState, type ReactNode } from 'react'
import { ArrowLeft, Info, ScrollText } from 'lucide-react'
import { Btn } from '@kirocrew/app-sdk/ui'
import AboutPage from './AboutPage'
import LogsPage from './LogsPage'

export type MoreSection = 'logs' | 'about'
type Section = MoreSection

// Pages for advanced users. Add an entry here and a case below for each new page.
const SECTIONS: { key: Section; label: string; hint: string; icon: ReactNode }[] = [
  { key: 'logs', label: 'Logs', hint: 'Checks, GitHub calls and results', icon: <ScrollText size={15} /> },
  { key: 'about', label: 'About', hint: 'App name and version', icon: <Info size={15} /> },
]

export default function MorePage({ onBack, initial, updateAvailable = false }: {
  onBack: () => void
  initial?: Section
  updateAvailable?: boolean
}) {
  const [section, setSection] = useState<Section>(initial ?? 'logs')
  const current = SECTIONS.find((s) => s.key === section) ?? SECTIONS[0]
  return (
    <div className="dsq-more">
      <header className="dsq-head">
        <Btn onClick={onBack} aria-label="Back to squads"><ArrowLeft size={14} /> Squads</Btn>
        <div className="dsq-head-text">
          <h1>More</h1>
        </div>
      </header>
      <div className="dsq-more-body">
        <nav className="dsq-more-nav" aria-label="More pages">
          {SECTIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              className={`dsq-more-item${s.key === section ? ' is-current' : ''}`}
              aria-current={s.key === section ? 'page' : undefined}
              title={s.hint}
              onClick={() => setSection(s.key)}
            >
              {s.icon}
              <span>{s.label}</span>
              {s.key === 'about' && updateAvailable && <span className="dsq-more-dot" aria-label="Update available" />}
            </button>
          ))}
        </nav>
        <main className="dsq-more-main" aria-label={current.label}>
          {section === 'logs' && <LogsPage />}
          {section === 'about' && <AboutPage />}
        </main>
      </div>
    </div>
  )
}
