import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight, CircleDot, Clock, Copy, Ellipsis, FastForward, FolderGit2, Pencil, Play, Plus, RefreshCw, Square, Trash2, X } from 'lucide-react'
import { Badge, Btn, Card, ContentSkeleton, EmptyState, ErrorNotice, Input } from '@kirocrew/app-sdk/ui'
import SquadIcon from './SquadIcon'
import Wizard from './Wizard'
import MorePage, { type MoreSection } from './MorePage'
import { FLOW } from './personas'
import { css } from './styles'
import {
  squadApi,
  type GitHubStatus,
  type Line,
  type LineTasks,
  type ErrorLog,
  type FailedCheck,
  type LineFields,
  type LineStatus,
  type ModelOption,
  type RepoOption,
  type State,
} from './api'

const POLL_MS = 15_000
const DUE_POLL_MS = 4_000
const TASKS_POLL_MS = 60_000
// After Run now: how long the card says a check started, and when to re-read the results.
const RUN_NOTE_MS = 20_000

const LINE_STATUS: Record<LineStatus, { label: string; variant: 'ok' | 'warn' | 'muted' }> = {
  running: { label: 'Running', variant: 'ok' },
  auto_paused: { label: 'Auto-paused', variant: 'warn' },
  stopped: { label: 'Stopped', variant: 'muted' },
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

function formatTime(iso: string | null): string {
  if (!iso) return 'never'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

type View = { kind: 'list' } | { kind: 'create' } | { kind: 'edit'; id: string } | { kind: 'more'; section?: MoreSection }

export default function LinesPage() {
  const [state, setState] = useState<State | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [skew, setSkew] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [view, setView] = useState<View>({ kind: 'list' })
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [repos, setRepos] = useState<RepoOption[]>([])
  const [reposError, setReposError] = useState<string | null>(null)
  const [github, setGithub] = useState<GitHubStatus | null>(null)
  const [reposLoading, setReposLoading] = useState(false)
  const [models, setModels] = useState<ModelOption[]>([])
  const [tasks, setTasks] = useState<Record<string, LineTasks>>({})
  const [tasksLoading, setTasksLoading] = useState(false)
  const [ranAt, setRanAt] = useState<Record<string, number>>({})

  const apply = useCallback((next: State) => {
    setState(next)
    setSkew(new Date(next.server_time).getTime() - Date.now())
  }, [])

  const refresh = useCallback(async () => {
    try {
      apply(await squadApi.state())
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [apply])

  const loadRepos = useCallback(async () => {
    setReposLoading(true)
    try {
      const res = await squadApi.repos()
      setRepos(res.repos)
      setGithub(res.github)
      setReposError(res.list_error)
    } catch (e) {
      setReposError((e as Error).message)
    } finally {
      setReposLoading(false)
    }
  }, [])

  const loadTasks = useCallback(async (force = false) => {
    setTasksLoading(true)
    try {
      setTasks((await squadApi.tasks(force)).tasks)
    } catch {
      // Counts are best-effort; each card shows "—" when they are missing.
    } finally {
      setTasksLoading(false)
    }
  }, [])

  useEffect(() => {
    if (view.kind !== 'list') return undefined
    void loadTasks()
    const id = window.setInterval(() => void loadTasks(), TASKS_POLL_MS)
    return () => window.clearInterval(id)
  }, [loadTasks, view.kind])

  useEffect(() => {
    void refresh()
    void loadRepos()
    void squadApi.models().then((r) => setModels(r.models), () => setModels([]))
  }, [refresh, loadRepos])

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [])

  const due = useMemo(() => !!state?.lines.some((l) => {
    const s = l.schedule
    return s.status === 'running' && s.next_run_at !== null && new Date(s.next_run_at).getTime() - (now + skew) <= 0
  }), [state, now, skew])

  useEffect(() => {
    if (view.kind !== 'list') return undefined
    const id = window.setInterval(() => void refresh(), due ? DUE_POLL_MS : POLL_MS)
    return () => window.clearInterval(id)
  }, [refresh, due, view.kind])

  async function act(label: string, fn: () => Promise<State>) {
    setBusy(label)
    try {
      apply(await fn())
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
      setConfirmDelete(null)
    }
  }

  if (!state) {
    return (
      <div className="dsq-page">
        <style>{css}</style>
        {error ? <ErrorNotice title="Delivery Squad could not load" message={error} /> : <ContentSkeleton rows={6} />}
      </div>
    )
  }

  const editing = view.kind === 'edit' ? state.lines.find((l) => l.id === view.id) ?? null : null

  if (view.kind === 'more') {
    return (
      <div className="dsq-page">
        <style>{css}</style>
        <MorePage initial={view.section} updateAvailable={!!state.update} onBack={() => { setView({ kind: 'list' }); void refresh() }} />
      </div>
    )
  }

  if (view.kind !== 'list') {
    return (
      <div className="dsq-page">
        <style>{css}</style>
        <Wizard
          key={view.kind === 'edit' ? view.id : 'new'}
          editing={editing}
          allLines={state.lines}
          defaults={state.defaults}
          repos={repos}
          reposLoading={reposLoading}
          reposError={reposError}
          github={github}
          onReloadRepos={() => void loadRepos()}
          models={models}
          onCancel={() => setView({ kind: 'list' })}
          onSave={async (fields: LineFields) => {
            const next = editing ? await squadApi.update(editing.id, fields) : await squadApi.create(fields)
            apply(next)
            setView({ kind: 'list' })
          }}
        />
      </div>
    )
  }

  return (
    <div className="dsq-page">
      <style>{css}</style>
      <header className="dsq-head">
        <div className="dsq-mark"><SquadIcon size={34} /></div>
        <div className="dsq-head-text">
          <h1>Delivery Squad</h1>
        </div>
        <div className="dsq-actions">
          {state.update && (
            <button type="button" className="dsq-update-flag" onClick={() => setView({ kind: 'more', section: 'about' })}
              title={`Delivery Squad ${state.update.latest} is available (you have ${state.update.installed}). Open About to update.`}>
              Update available
            </button>
          )}
          {state.debug?.on && (
            <button type="button" className="dsq-log-debug dsq-debug-flag" onClick={() => setView({ kind: 'more' })}
              title={`Debug mode is on${state.debug.until ? ` until ${formatTime(state.debug.until)}` : ''}. Turn it off in More > Logs.`}>
              Debug on
            </button>
          )}
          <Btn onClick={() => setView({ kind: 'more' })} title="Logs and other advanced pages"><Ellipsis size={14} /> More</Btn>
          {state.lines.length > 0 && (
            <Btn primary onClick={() => setView({ kind: 'create' })}><Plus size={14} /> New squad</Btn>
          )}
        </div>
      </header>

      {error && <ErrorNotice message={error} variant="inline" />}
      {state.schedule_error === 'cron_permission_required' && (
        <ErrorNotice title="Cron access not approved" message="Approve Delivery Squad's pending permissions on its app details page, then reload this page." />
      )}

      {state.lines.length === 0 ? (
        <EmptyState
          icon={<SquadIcon size={32} />}
          title="No squads yet"
          subtitle="Create one to connect your code repositories and an issue tracker to an analyst, a developer and a reviewer."
          action={<Btn primary onClick={() => setView({ kind: 'create' })}><Plus size={14} /> Create squad</Btn>}
        />
      ) : (
        <div className="dsq-lines">
          {state.lines.map((line) => (
            <LineCard
              key={line.id}
              line={line}
              now={now + skew}
              busy={busy}
              models={models}
              tasks={tasks[line.id]}
              tasksLoading={tasksLoading}
              onRefreshTasks={() => void loadTasks(true)}
              onRename={async (name) => { apply(await squadApi.rename(line.id, name)); setError(null) }}
              confirmingDelete={confirmDelete === line.id}
              onStart={() => void act(`start-${line.id}`, () => squadApi.start(line.id))}
              onStop={() => void act(`stop-${line.id}`, () => squadApi.stop(line.id))}
              ranAt={ranAt[line.id]}
              onRunNow={() => void act(`run-${line.id}`, async () => {
                const next = await squadApi.runNow(line.id)
                setRanAt((cur) => ({ ...cur, [line.id]: Date.now() }))
                window.setTimeout(() => { void refresh(); void loadTasks(true) }, RUN_NOTE_MS)
                return next
              })}
              onEdit={() => setView({ kind: 'edit', id: line.id })}
              onDelete={() => (confirmDelete === line.id
                ? void act(`delete-${line.id}`, () => squadApi.remove(line.id))
                : setConfirmDelete(line.id))}
              onCancelDelete={() => setConfirmDelete(null)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function LineCard({ line, now, busy, models, tasks, tasksLoading, onRefreshTasks, onRename, confirmingDelete, onStart, onStop, ranAt, onRunNow, onEdit, onDelete, onCancelDelete }: {
  line: Line
  now: number
  busy: string | null
  models: ModelOption[]
  tasks: LineTasks | undefined
  tasksLoading: boolean
  onRefreshTasks: () => void
  onRename: (name: string) => Promise<void>
  confirmingDelete: boolean
  onStart: () => void
  onStop: () => void
  ranAt: number | undefined
  onRunNow: () => void
  onEdit: () => void
  onDelete: () => void
  onCancelDelete: () => void
}) {
  const status = LINE_STATUS[line.status]
  const anyRunning = line.status === 'running'
  const sched = line.schedule
  const [showErrors, setShowErrors] = useState(false)
  const nextMs = sched.next_run_at ? new Date(sched.next_run_at).getTime() - now : null
  return (
    <Card className="dsq-card dsq-line">
      <div className="dsq-line-head">
        <div className="dsq-line-title">
          <LineName name={line.name} onRename={onRename} disabled={!!busy} />
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        <div className="dsq-actions">
          {anyRunning && (
            <Btn disabled={!!busy} busy={busy === `run-${line.id}`} onClick={onRunNow}
              title={`Check GitHub for work now. The next scheduled check is then ${line.interval_secs}s after this one.`}>
              <FastForward size={13} /> Run now
            </Btn>
          )}
          {anyRunning ? (
            <Btn disabled={!!busy} busy={busy === `stop-${line.id}`} onClick={onStop}><Square size={13} /> Stop</Btn>
          ) : (
            <Btn primary disabled={!!busy} busy={busy === `start-${line.id}`} onClick={onStart}><Play size={13} /> Start</Btn>
          )}
          <Btn disabled={!!busy} onClick={onEdit} aria-label={`Edit ${line.name}`}><Pencil size={13} /> Edit</Btn>
          {confirmingDelete ? (
            <>
              <Btn danger busy={busy === `delete-${line.id}`} onClick={onDelete}><Trash2 size={13} /> Confirm delete</Btn>
              <Btn onClick={onCancelDelete}>Keep</Btn>
            </>
          ) : (
            <Btn
              disabled={!!busy || anyRunning}
              title={anyRunning ? 'Stop the squad before deleting it' : 'Delete this squad and its schedule'}
              onClick={onDelete}
              aria-label={`Delete ${line.name}`}
            ><Trash2 size={13} /></Btn>
          )}
        </div>
      </div>

      <dl className="dsq-line-meta">
        <dt><CircleDot size={13} /> Tasks from</dt>
        <dd><code>{line.issue_repo}</code> issues{line.require_label && <> labelled <code>Delivery Squad</code></>}</dd>
        <dt><FolderGit2 size={13} /> Code</dt>
        <dd className="dsq-chips">{line.code_repos.map((r) => <code key={r}>{r}</code>)}</dd>
        <dt><Clock size={13} /> Next check</dt>
        <dd className="dsq-next">
          {sched.status === 'auto_paused'
            ? <span className="dsq-warn">auto-paused after repeated failures</span>
            : anyRunning && nextMs !== null
              ? <strong>{nextMs > 0 ? `in ${formatCountdown(nextMs)}` : 'running now…'}</strong>
              : <span>not scheduled</span>}
          {anyRunning && ranAt !== undefined && Date.now() - ranAt < RUN_NOTE_MS && (
            <span className="dsq-ok"> · check started just now</span>
          )}
          <span className="dsq-hint"> · every {line.interval_secs}s · last check {formatTime(sched.last_run_at)}{sched.last_status ? ` (${sched.last_status})` : ''}</span>
        </dd>
        {sched.last_error && (
          <><dt /><dd className="dsq-err-line">
            <span className="dsq-err">{sched.error_summary ?? 'The last check failed.'}</span>
            <button type="button" className="dsq-link-btn dsq-err-link" onClick={() => setShowErrors(true)}>View error</button>
          </dd></>
        )}
      </dl>

      <div className="dsq-flow-head">
        <span className="dsq-hint">Members{tasks?.checked_at ? ` · tasks as of ${formatTime(tasks.checked_at)}` : ''}</span>
        <button type="button" className="dsq-link-btn" onClick={onRefreshTasks} disabled={tasksLoading} aria-label="Refresh task counts">
          <RefreshCw size={12} className={tasksLoading ? 'dsq-spin' : ''} /> Refresh
        </button>
      </div>
      <ol className="dsq-flow-row" aria-label="Members">
        {FLOW.map((p, i) => {
          const arrow = i > 0 && (p.oversees
            ? <li className="dsq-flow-divider" role="separator" aria-hidden />
            : <li className="dsq-flow-arrow" aria-hidden><ChevronRight size={16} /></li>)
          if (!p.role) {
            return (
              <Fragment key={p.key}>
                {arrow}
                <li className="dsq-eng dsq-flow-chip is-future" aria-disabled>
                  <div className="dsq-eng-title">{p.icon}<span className="dsq-chip-name">{p.title}</span></div>
                  <div className="dsq-hint">Coming later</div>
                </li>
              </Fragment>
            )
          }
          const eng = line[p.role]
          const model = eng.model ? (models.find((m) => m.id === eng.model)?.name ?? eng.model) : 'Default model'
          const count = tasks?.counts?.[p.role]
          const waitingLabel = p.role === 'developer' ? 'awaiting approval' : p.role === 'release' ? 'in staging, awaiting /release' : 'needs a human'
          return (
            <Fragment key={p.key}>
              {arrow}
              <li className={`dsq-eng dsq-flow-chip${anyRunning ? ' is-running' : ''}`}>
                <div className="dsq-eng-title">{p.icon}<span className="dsq-chip-name">{p.title}</span></div>
                <div className="dsq-hint" title={model}>{model}</div>
                <div className="dsq-task-count" title={tasks?.error ?? undefined}>
                  <strong>{count ? count.active : '—'}</strong>
                  <span>{p.role === 'tpm' ? `open ${count && count.active === 1 ? 'ticket' : 'tickets'}` : p.role === 'release' ? 'releasing' : `active ${count && count.active === 1 ? 'task' : 'tasks'}`}</span>
                </div>
                {count && count.waiting > 0 && <div className="dsq-hint dsq-warn">{count.waiting} {waitingLabel}</div>}
                {tasks?.error && <div className="dsq-hint dsq-warn">Could not read GitHub</div>}
              </li>
            </Fragment>
          )
        })}
      </ol>
      {showErrors && <ErrorDialog line={line} onClose={() => setShowErrors(false)} />}
    </Card>
  )
}

const MEMBER_TITLE: Record<string, string> = { analyst: 'Analyst', developer: 'Developer', reviewer: 'Reviewer', release: 'Release Manager', tpm: 'Technical Product Manager' }

function ErrorDialog({ line, onClose }: { line: Line; onClose: () => void }) {
  const [log, setLog] = useState<ErrorLog | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    squadApi.errors(line.id).then(setLog, (e) => setError((e as Error).message))
  }, [line.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Prefer the run history; fall back to the schedule's own last error.
  const failures: FailedCheck[] = log?.failures.length
    ? log.failures
    : log?.last_error
      ? [{ at: log.last_run_at, error: log.last_error, parts: [], summary: log.error_summary }]
      : []
  const fullText = failures.map((f) => `${formatTime(f.at)}\n${f.error}`).join('\n\n')

  async function copy() {
    try {
      await navigator.clipboard.writeText(fullText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="dsq-modal-backdrop" onClick={onClose}>
      <div className="dsq-modal" role="dialog" aria-modal="true" aria-labelledby="dsq-err-title" onClick={(e) => e.stopPropagation()}>
        <div className="dsq-modal-head">
          <h2 id="dsq-err-title">Errors · {line.name}</h2>
          <Btn onClick={onClose} aria-label="Close"><X size={14} /></Btn>
        </div>
        {error && <ErrorNotice message={error} variant="inline" />}
        {!log && !error && <ContentSkeleton rows={4} />}
        {log && (
          <>
            {log.recovered_at && <p className="dsq-hint dsq-ok">A check has succeeded since, at {formatTime(log.recovered_at)}.</p>}
            {failures.length === 0 && <p className="dsq-hint">No failed checks recorded.</p>}
            {failures.length > 0 && (
              <p className="dsq-hint">
                The {failures.length === 1 ? 'most recent failed check' : `${failures.length} most recent failed checks`}, newest first.
                {!log.available && ' Kiro Crew\'s run history was unavailable, so only the last error is shown.'}
              </p>
            )}
            <ol className="dsq-err-list">
              {failures.map((f, i) => (
                <li key={`${f.at}-${i}`}>
                  <details open={i === 0}>
                    <summary>
                      <span className="dsq-err-time">{formatTime(f.at)}</span>
                      <span className="dsq-err-sum">{f.summary?.replace(/^The last check failed\. /, '') ?? 'Check failed'}</span>
                    </summary>
                    {f.parts.length > 0
                      ? f.parts.map((p, j) => (
                        <div key={j} className="dsq-err-part">
                          {p.member && <div className="dsq-err-member">{MEMBER_TITLE[p.member] ?? p.member}</div>}
                          <pre>{p.message}</pre>
                        </div>
                      ))
                      : <pre>{f.error}</pre>}
                  </details>
                </li>
              ))}
            </ol>
            {failures.length > 0 && (
              <div className="dsq-modal-foot">
                <Btn onClick={() => void copy()}><Copy size={13} /> {copied ? 'Copied' : 'Copy full log'}</Btn>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function LineName({ name, onRename, disabled }: { name: string; onRename: (name: string) => Promise<void>; disabled: boolean }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(name)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function begin() {
    setValue(name)
    setError(null)
    setEditing(true)
  }

  async function save() {
    const next = value.trim()
    if (!next || next === name) {
      setEditing(false)
      return
    }
    setSaving(true)
    try {
      await onRename(next)
      setEditing(false)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (!editing) {
    return (
      <span className="dsq-line-name">
        <h2>{name}</h2>
        <button type="button" className="dsq-icon-btn" onClick={begin} disabled={disabled} aria-label={`Rename ${name}`} title="Rename">
          <Pencil size={13} />
        </button>
      </span>
    )
  }
  return (
    <span className="dsq-line-name is-editing">
      <Input
        autoFocus
        value={value}
        maxLength={60}
        aria-label="Squad name"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); void save() }
          if (e.key === 'Escape') { e.preventDefault(); setEditing(false) }
        }}
      />
      <Btn primary busy={saving} disabled={!value.trim()} onClick={() => void save()} aria-label="Save name"><Check size={13} /></Btn>
      <Btn disabled={saving} onClick={() => setEditing(false)} aria-label="Cancel rename"><X size={13} /></Btn>
      {error && <span className="dsq-err">{error}</span>}
    </span>
  )
}
