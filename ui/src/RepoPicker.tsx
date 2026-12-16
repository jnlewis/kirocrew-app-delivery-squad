import { useMemo, useState } from 'react'
import { Check, Lock, Plus, RefreshCw, X } from 'lucide-react'
import { Btn, Input } from '@kirocrew/app-sdk/ui'
import type { RepoOption } from './api'

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

interface Props {
  mode: 'multi' | 'single'
  repos: RepoOption[]
  loading: boolean
  error: string | null
  onReload: () => void
  value: string[]
  onChange: (value: string[]) => void
  /** repo (lower-case) -> name of the squad already using it */
  taken: Record<string, string>
  label: string
}

export default function RepoPicker({ mode, repos, loading, error, onReload, value, onChange, taken, label }: Props) {
  const [query, setQuery] = useState('')
  const selected = new Set(value.map((v) => v.toLowerCase()))
  const q = query.trim().toLowerCase()

  const rows = useMemo(() => {
    const list = q ? repos.filter((r) => r.repo.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)) : repos
    return list.slice(0, 60)
  }, [repos, q])

  const typed = query.trim()
  const canAddTyped = REPO_RE.test(typed) && !repos.some((r) => r.repo.toLowerCase() === typed.toLowerCase())

  function toggle(repo: string) {
    const key = repo.toLowerCase()
    if (taken[key]) return
    if (mode === 'single') {
      onChange([repo])
      return
    }
    onChange(selected.has(key) ? value.filter((v) => v.toLowerCase() !== key) : [...value, repo])
  }

  return (
    <div className="dsq-picker">
      {mode === 'multi' && value.length > 0 && (
        <div className="dsq-chips" aria-label="Selected repositories">
          {value.map((repo, i) => (
            <span className="dsq-chip" key={repo}>
              {i === 0 && <span className="dsq-chip-tag">primary</span>}
              {repo}
              <button type="button" aria-label={`Remove ${repo}`} onClick={() => toggle(repo)}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="dsq-picker-search">
        <Input
          placeholder="Search your repositories, or type owner/name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={label}
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && canAddTyped) {
              e.preventDefault()
              toggle(typed)
              setQuery('')
            }
          }}
        />
        <Btn type="button" onClick={onReload} busy={loading} title="Reload repositories from gh"><RefreshCw size={14} /></Btn>
      </div>
      {error && <p className="dsq-hint dsq-warn">Couldn't list your repositories ({error}). You can type owner/name instead.</p>}
      <ul className="dsq-repo-list" role="listbox" aria-multiselectable={mode === 'multi'}>
        {canAddTyped && (
          <li>
            <button type="button" className="dsq-repo-row" onClick={() => { toggle(typed); setQuery('') }}>
              <Plus size={14} /> <span className="dsq-mono">Use {typed}</span>
            </button>
          </li>
        )}
        {rows.map((r) => {
          const key = r.repo.toLowerCase()
          const on = selected.has(key)
          const usedBy = taken[key]
          return (
            <li key={r.repo}>
              <button
                type="button"
                role="option"
                aria-selected={on}
                disabled={!!usedBy}
                className={`dsq-repo-row${on ? ' is-on' : ''}`}
                onClick={() => toggle(r.repo)}
              >
                <span className={`dsq-box${mode === 'single' ? ' is-radio' : ''}`}>{on && <Check size={12} />}</span>
                <span className="dsq-repo-main">
                  <span className="dsq-mono">{r.repo}</span>
                  {r.description && <span className="dsq-repo-desc">{r.description}</span>}
                </span>
                {usedBy && <span className="dsq-repo-note">used by {usedBy}</span>}
                {r.private && <Lock size={12} aria-label="private" />}
              </button>
            </li>
          )
        })}
        {!loading && rows.length === 0 && !canAddTyped && <li className="dsq-hint dsq-pad">No repositories match.</li>}
      </ul>
    </div>
  )
}
