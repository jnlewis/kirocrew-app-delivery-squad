import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, Copy, MessageSquare, RefreshCw, ScrollText, Search } from 'lucide-react'
import { Badge, Btn, ContentSkeleton, EmptyState, ErrorNotice, Input } from '@kirocrew/app-sdk/ui'
import { squadApi, type CheckOutcome, type DebugRecord, type LogCheck, type LogEvent, type LogShow, type LogsResponse } from './api'
import { DebugPanel, DebugRecords } from './DebugView'

const OUTCOME: Record<CheckOutcome, { label: string; variant: 'ok' | 'err' | 'muted' }> = {
  acted: { label: 'Acted', variant: 'ok' },
  failed: { label: 'Failed', variant: 'err' },
  idle: { label: 'No work', variant: 'muted' },
}

const SHOW: { key: LogShow; label: string; title: string }[] = [
  { key: 'all', label: 'All', title: 'Every check' },
  { key: 'activity', label: 'Activity', title: 'Checks that acted on an issue or PR, or failed' },
  { key: 'failed', label: 'Failed', title: 'Failed checks only' },
]

const MEMBER_TITLE: Record<string, string> = { analyst: 'Analyst', developer: 'Developer', reviewer: 'Reviewer', release: 'Release Manager', tpm: 'Technical Product Manager' }

function formatWhen(iso: string | null): string {
  if (!iso) return 'unknown time'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function formatClock(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return ''
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`
}

function headline(check: LogCheck): string {
  if (check.outcome === 'failed') {
    return check.error_summary?.replace(/^The last check failed\. /, '') ?? 'The check failed.'
  }
  if (check.summary) return check.summary.split('\n').filter(Boolean).join(' · ')
  const calls = check.events.filter((e) => e.kind === 'gh').length
  return calls ? `Nothing to do · ${calls} GitHub ${calls === 1 ? 'call' : 'calls'}` : 'Nothing to do'
}

export default function LogsPage() {
  const [squad, setSquad] = useState('')
  const [show, setShow] = useState<LogShow>('all')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [data, setData] = useState<LogsResponse | null>(null)
  const [checks, setChecks] = useState<LogCheck[]>([])
  const [next, setNext] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  // Search as the user types, without a request per keystroke.
  useEffect(() => {
    const id = window.setTimeout(() => setQ(search.trim()), 300)
    return () => window.clearTimeout(id)
  }, [search])

  const load = useCallback(async () => {
    const mine = ++seq.current
    setLoading(true)
    try {
      const res = await squadApi.logs({ squad, show, q })
      if (mine !== seq.current) return
      setData(res)
      setChecks(res.checks)
      setNext(res.next_before)
      setError(null)
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message)
    } finally {
      if (mine === seq.current) setLoading(false)
    }
  }, [squad, show, q])

  useEffect(() => { void load() }, [load])

  async function loadOlder() {
    if (next === null) return
    const mine = seq.current
    setLoadingMore(true)
    try {
      const res = await squadApi.logs({ squad, show, q, before: next })
      if (mine !== seq.current) return
      setChecks((prev) => [...prev, ...res.checks])
      setNext(res.next_before)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoadingMore(false)
    }
  }

  const squads = data?.squads ?? []
  const filtered = !!(squad || show !== 'all' || q)

  return (
    <section className="dsq-logs">
      <div className="dsq-logs-head">
        <div>
          <h2>Logs</h2>
          <p className="dsq-hint">
            Each check is one run of a squad's schedule, with the GitHub calls its members made and how each part ended.
          </p>
        </div>
        <Btn onClick={() => void load()} disabled={loading} aria-label="Refresh logs">
          <RefreshCw size={13} className={loading ? 'dsq-spin' : ''} /> Refresh
        </Btn>
      </div>

      <div className="dsq-logs-bar">
        <select className="dsq-select" value={squad} onChange={(e) => setSquad(e.target.value)} aria-label="Squad">
          <option value="">All squads</option>
          {squads.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <div className="dsq-seg" role="group" aria-label="Show">
          {SHOW.map((s) => (
            <button
              key={s.key}
              type="button"
              title={s.title}
              className={s.key === show ? 'is-on' : ''}
              aria-pressed={s.key === show}
              onClick={() => setShow(s.key)}
            >{s.label}</button>
          ))}
        </div>
        <label className="dsq-logs-search">
          <Search size={13} aria-hidden />
          <Input
            value={search}
            placeholder="Search paths, results, errors"
            aria-label="Search logs"
            maxLength={200}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>

      {data?.debug && <DebugPanel state={data.debug} onChange={(debug) => setData((d) => (d ? { ...d, debug } : d))} />}

      {error && <ErrorNotice message={error} variant="inline" />}
      {!data && !error && <ContentSkeleton rows={6} />}

      {data && (
        <>
          <p className="dsq-hint">
            Keeps the last {data.keep_days} days ({data.total} {data.total === 1 ? 'check' : 'checks'} so far)
            {data.ingested_at ? ` · collected ${formatWhen(data.ingested_at)}` : ''}
          </p>
          {checks.length === 0 ? (
            <EmptyState
              icon={<ScrollText size={28} />}
              title={filtered ? 'No checks match' : 'No checks logged yet'}
              subtitle={filtered
                ? 'Try another squad, show all checks, or clear the search.'
                : 'Each time a squad\'s schedule fires, the check shows up here with its GitHub calls and results.'}
            />
          ) : (
            <ol className="dsq-log-list">
              {checks.map((c) => <CheckRow key={c.run_id || `${c.squad_id}-${c.ts}`} check={c} showSquad={!squad && squads.length !== 1} />)}
            </ol>
          )}
          {next !== null && (
            <div className="dsq-logs-more">
              <Btn onClick={() => void loadOlder()} busy={loadingMore}>Load older</Btn>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function CheckRow({ check, showSquad }: { check: LogCheck; showSquad: boolean }) {
  const [open, setOpen] = useState(false)
  const o = OUTCOME[check.outcome] ?? OUTCOME.idle
  const debugged = check.events.some((e) => e.kind === 'debug')
  return (
    <li className={`dsq-log is-${check.outcome}`}>
      <details onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary>
          <ChevronRight size={14} className="dsq-log-caret" aria-hidden />
          <span className="dsq-log-time">{formatWhen(check.at)}</span>
          <Badge variant={o.variant}>{o.label}</Badge>
          {showSquad && <span className="dsq-log-squad">{check.squad_name}</span>}
          <span className="dsq-log-sum">{headline(check)}</span>
          {debugged && <span className="dsq-log-debug" title="This check ran in debug mode">debug</span>}
          <span className="dsq-log-dur">
            {check.trigger && check.trigger !== 'scheduled' ? `${check.trigger} · ` : ''}{formatMs(check.duration_ms)}
          </span>
        </summary>
        {open && <CheckDetail check={check} />}
      </details>
    </li>
  )
}

interface MemberGroup {
  member: string
  events: LogEvent[]
  end: LogEvent | null
}

function groupByMember(events: LogEvent[]): MemberGroup[] {
  const groups: MemberGroup[] = []
  for (const e of events) {
    if (e.kind === 'debug') continue
    let g = groups.find((x) => x.member === e.member)
    if (!g) {
      g = { member: e.member, events: [], end: null }
      groups.push(g)
    }
    if (e.kind === 'member') g.end = e
    else g.events.push(e)
  }
  return groups
}

function CheckDetail({ check }: { check: LogCheck }) {
  const [copied, setCopied] = useState(false)
  const [debug, setDebug] = useState<{ records: DebugRecord[]; cut: boolean } | null>(null)
  const [debugError, setDebugError] = useState<string | null>(null)
  const debugEvents = check.events.filter((e) => e.kind === 'debug')
  const debugWritten = debugEvents.some((e) => e.ok)
  const debugFailed = debugEvents.find((e) => e.ok === false)

  useEffect(() => {
    if (!debugWritten) return
    const end = check.ts + (check.duration_ms ?? 60_000) / 1000
    squadApi.debugLog(check.squad_id, check.ts, end).then(setDebug, (e) => setDebugError((e as Error).message))
  }, [check.squad_id, check.ts, check.duration_ms, debugWritten])

  const groups = groupByMember(check.events)
  for (const r of debug?.records ?? []) {
    if (!groups.some((g) => g.member === r.member)) groups.push({ member: r.member, events: [], end: null })
  }

  async function copy() {
    try {
      const full = debug ? { ...check, debug: debug.records } : check
      await navigator.clipboard.writeText(JSON.stringify(full, null, 2))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="dsq-log-body">
      {check.error && (
        <div className="dsq-log-error">
          {check.error_parts.length > 0
            ? check.error_parts.map((p, i) => (
              <div key={i}>
                {p.member && <div className="dsq-err-member">{MEMBER_TITLE[p.member] ?? p.member}</div>}
                <pre>{p.message}</pre>
              </div>
            ))
            : <pre>{check.error}</pre>}
        </div>
      )}
      {!check.has_events && (
        <p className="dsq-hint">No event details for this check. Checks from before Delivery Squad 1.4 did not log their GitHub calls.</p>
      )}
      {debugFailed && (
        <p className="dsq-hint dsq-warn">Debug mode was on, but this check could not write its debug file: {debugFailed.result}</p>
      )}
      {debugError && <p className="dsq-err">Could not load the debug records: {debugError}</p>}
      {debugWritten && !debug && !debugError && <p className="dsq-hint">Loading debug records…</p>}
      {debug && debug.records.length === 0 && (
        <p className="dsq-hint">No debug records were found for this check. They are kept for 3 days.</p>
      )}
      {debug?.cut && <p className="dsq-hint dsq-warn">This check wrote more debug records than the page shows at once; the rest are in the debug file.</p>}
      {check.truncated && (
        <p className="dsq-hint dsq-warn">This check printed more than Kiro Crew keeps for one run, so its earliest events are missing.</p>
      )}
      {groups.map((g) => (
        <div key={g.member || 'squad'} className="dsq-log-member">
          <div className="dsq-log-member-head">
            <strong>{MEMBER_TITLE[g.member] ?? (g.member || 'Squad')}</strong>
            {g.end?.outcome && <Badge variant={OUTCOME[g.end.outcome]?.variant ?? 'muted'}>{OUTCOME[g.end.outcome]?.label ?? g.end.outcome}</Badge>}
            {g.end?.ms !== undefined && <span className="dsq-hint">{formatMs(g.end.ms)}</span>}
            {g.end?.detail && <span className="dsq-log-detail">{g.end.detail}</span>}
          </div>
          {debug && debug.records.some((r) => r.member === g.member)
            ? <DebugRecords records={debug.records.filter((r) => r.member === g.member)} />
            : g.events.length > 0 && (
              <ul className="dsq-ev-list">
                {g.events.map((e, i) => <EventLine key={i} event={e} />)}
              </ul>
            )}
        </div>
      ))}
      <div className="dsq-log-foot">
        <span className="dsq-hint dsq-mono">run {check.run_id || 'unknown'}</span>
        <Btn onClick={() => void copy()}><Copy size={13} /> {copied ? 'Copied' : debug ? 'Copy check with debug records' : 'Copy check'}</Btn>
      </div>
    </div>
  )
}

function EventLine({ event: e }: { event: LogEvent }) {
  if (e.kind === 'gh') {
    return (
      <li className={`dsq-ev${e.ok === false ? ' is-failed' : ''}`}>
        <span className="dsq-ev-time">{formatClock(e.at)}</span>
        <span className="dsq-ev-method">{e.method ?? 'GET'}</span>
        <span className="dsq-ev-main">
          <code className="dsq-ev-path">{e.path}</code>
          {e.sent && <span className="dsq-hint">sent {e.sent}</span>}
          <span className={e.ok === false ? 'dsq-err' : 'dsq-hint'}>{e.ok === false ? 'failed: ' : '→ '}{e.result}</span>
        </span>
        <span className="dsq-ev-ms">{formatMs(e.ms)}</span>
      </li>
    )
  }
  if (e.kind === 'session') {
    return (
      <li className="dsq-ev">
        <span className="dsq-ev-time">{formatClock(e.at)}</span>
        <span className="dsq-ev-method" title="Message to the member's agent session"><MessageSquare size={12} /></span>
        <span className="dsq-ev-main">
          <span>Asked agent session <code>{e.session}</code></span>
          {e.text && <span className="dsq-hint">“{e.text}”{e.chars ? ` (${e.chars} chars)` : ''}</span>}
        </span>
        <span className="dsq-ev-ms" />
      </li>
    )
  }
  return (
    <li className="dsq-ev">
      <span className="dsq-ev-time">{formatClock(e.at)}</span>
      <span className="dsq-ev-method">{e.kind}</span>
      <span className="dsq-ev-main dsq-hint">{JSON.stringify(e)}</span>
      <span className="dsq-ev-ms" />
    </li>
  )
}
