import { useState } from 'react'
import { Bug } from 'lucide-react'
import { Badge, Btn } from '@kirocrew/app-sdk/ui'
import { squadApi, type DebugRecord, type DebugState } from './api'

function formatWhen(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function formatClock(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function formatSize(chars: number): string {
  return chars < 1024 ? `${chars} B` : `${(chars / 1024).toFixed(chars < 10_240 ? 1 : 0)} KB`
}

/** Pretty-print a gh response when it is JSON; otherwise show it as it came. */
function pretty(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2)
  } catch {
    return text
  }
}

/** The switch at the top of the Logs page. */
export function DebugPanel({ state, onChange }: { state: DebugState; onChange: (next: DebugState) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    setBusy(true)
    try {
      onChange(await squadApi.debug(!state.on))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`dsq-debug-panel${state.on ? ' is-on' : ''}`}>
      <Bug size={16} aria-hidden />
      <div className="dsq-debug-text">
        <strong>{state.on ? `Debug mode is on until ${formatWhen(state.until)}` : 'Debug mode is off'}</strong>
        <span className="dsq-hint">
          {state.on
            ? `From the next check, each check records every gh command with its full response, each issue and pull request a member looked at and why it acted, waited or skipped it, and every prompt it sent. Open a check below to see them. Records are kept for ${state.keep_days} days.`
            : `Turn it on to troubleshoot: each check records every gh command with its full response, and why each member acted on or skipped each issue and pull request. It turns itself off after ${state.hours} hours.`}
        </span>
        {error && <span className="dsq-err">{error}</span>}
      </div>
      <Btn primary={!state.on} busy={busy} onClick={() => void toggle()}>
        {state.on ? 'Turn off' : 'Turn on debug mode'}
      </Btn>
    </div>
  )
}

const ACTION: Record<string, { label: string; variant: 'ok' | 'warn' | 'muted' }> = {
  act: { label: 'Acting', variant: 'ok' },
  wait: { label: 'Waiting', variant: 'warn' },
  skip: { label: 'Skipped', variant: 'muted' },
}

/** One member's debug records for a check, in the order they were written. */
export function DebugRecords({ records }: { records: DebugRecord[] }) {
  return (
    <ul className="dsq-dbg-list">
      {records.map((r, i) => <DebugLine key={i} record={r} />)}
    </ul>
  )
}

function DebugLine({ record: r }: { record: DebugRecord }) {
  if (r.kind === 'decision') {
    const a = ACTION[r.action ?? ''] ?? ACTION.skip
    return (
      <li className="dsq-dbg dsq-dbg-decision">
        <span className="dsq-ev-time">{formatClock(r.at)}</span>
        <Badge variant={a.variant}>{a.label}</Badge>
        <span className="dsq-dbg-main">
          <span><strong>{r.item}</strong>{r.title && <span className="dsq-hint"> {r.title}</span>}</span>
          <span>{r.reason}</span>
          {(r.author || (r.labels && r.labels.length > 0)) && (
            <span className="dsq-dbg-facts">
              {r.author && <span className="dsq-hint">by @{r.author}</span>}
              {r.labels?.map((l) => <code key={l}>{l}</code>)}
            </span>
          )}
        </span>
      </li>
    )
  }
  if (r.kind === 'gh') {
    const out = r.stdout ?? ''
    const failed = r.exit !== 0
    return (
      <li className={`dsq-dbg${failed ? ' is-failed' : ''}`}>
        <details>
          <summary>
            <span className="dsq-ev-time">{formatClock(r.at)}</span>
            <code className="dsq-dbg-cmd">{r.command}</code>
            <span className={failed ? 'dsq-err' : 'dsq-hint'}>
              {r.exit === null || r.exit === undefined ? 'timed out' : `exit ${r.exit}`} · {r.ms} ms · {formatSize(out.length)}
            </span>
          </summary>
          <div className="dsq-dbg-body">
            {r.input !== undefined && r.input !== null && (
              <><div className="dsq-dbg-label">Input (sent on stdin)</div><pre>{JSON.stringify(r.input, null, 2)}</pre></>
            )}
            <div className="dsq-dbg-label">Response</div>
            <pre>{pretty(out) || '(empty)'}</pre>
            {r.stderr && <><div className="dsq-dbg-label">stderr</div><pre>{r.stderr}</pre></>}
          </div>
        </details>
      </li>
    )
  }
  if (r.kind === 'session') {
    return (
      <li className="dsq-dbg">
        <details>
          <summary>
            <span className="dsq-ev-time">{formatClock(r.at)}</span>
            <span>Prompt to agent session <code>{r.session}</code></span>
            <span className="dsq-hint">{formatSize((r.prompt ?? '').length)}</span>
          </summary>
          <div className="dsq-dbg-body"><pre>{r.prompt}</pre></div>
        </details>
      </li>
    )
  }
  if (r.kind === 'config') {
    const { t: _t, at: _at, kind: _k, member: _m, ...settings } = r
    return (
      <li className="dsq-dbg">
        <details>
          <summary>
            <span className="dsq-ev-time">{formatClock(r.at)}</span>
            <span>Settings this check used</span>
          </summary>
          <div className="dsq-dbg-body"><pre>{JSON.stringify(settings, null, 2)}</pre></div>
        </details>
      </li>
    )
  }
  return (
    <li className="dsq-dbg dsq-dbg-decision">
      <span className="dsq-ev-time">{formatClock(r.at)}</span>
      <span className="dsq-warn">{String(r.reason ?? r.kind)}</span>
    </li>
  )
}
