import type { AppApi } from '@kirocrew/app-sdk'

const BASE = '/api/apps/delivery-squad'

export type Role = 'analyst' | 'developer' | 'reviewer' | 'release' | 'tpm'
export const ROLES: Role[] = ['analyst', 'developer', 'reviewer', 'release', 'tpm']
export type LineStatus = 'stopped' | 'running' | 'auto_paused'
export type Access = 'owners' | 'anyone' | 'list'

export interface Engineer {
  name: string
  model: string
  agent: string
  steering: string
  guardrails: string[]
  max_builds?: number
  max_rounds?: number
}

export interface Schedule {
  status: LineStatus
  job_id: string | null
  next_run_at: string | null
  last_run_at: string | null
  last_status: string | null
  last_error: string | null
  /** A plain sentence about last_error, for the squads page. */
  error_summary: string | null
}

export interface LineFields {
  name: string
  code_repos: string[]
  issue_repo: string
  interval_secs: number
  /** Blank on create means ~/delivery-squad/<squad id>. */
  workspace: string
  /** Only act on issues and PRs labelled "Delivery Squad". */
  require_label: boolean
  /** Who can get the squad to work: owners only, anyone who can open issues, or owners plus a whitelist. */
  access: Access
  allowlist: string[]
  /** Steering and guardrails for every worker; each worker can add its own. */
  steering: string
  guardrails: string[]
  auto_build: boolean
  auto_merge: boolean
  auto_release: boolean
  analyst: Engineer
  developer: Engineer
  reviewer: Engineer
  release: Engineer
  tpm: Engineer
}

export interface Line extends LineFields {
  id: string
  running: boolean
  clone_layout: 'owner' | 'name'
  created_at: string
  updated_at: string
  schedule: Schedule
  status: LineStatus
}

export interface State {
  lines: Line[]
  schedule_error: string | null
  defaults: Record<Role, Engineer> & { interval_secs: number; workspace_root: string }
  server_time: string
  debug?: DebugState
  /** Set when the last background check found a newer version. */
  update?: { latest: string; installed: string } | null
  created?: string
}

export interface RepoOption {
  repo: string
  private: boolean
  description: string
  issues: boolean
}

export interface ModelOption {
  id: string
  name: string
  description: string
  rate: number | null
}

export interface TaskCount {
  active: number
  waiting: number
}

export interface LineTasks {
  counts: Record<Role, TaskCount> | null
  checked_at: string | null
  error: string | null
}

export interface GitHubStatus {
  /** ok: gh installed and signed in; missing: no gh; signed_out: gh not signed in */
  state: 'ok' | 'missing' | 'signed_out'
  login: string | null
}

export interface ReposResponse {
  github: GitHubStatus
  repos: RepoOption[]
  /** gh works but listing failed; typing owner/name still works */
  list_error: string | null
}

export interface ErrorPart {
  member: string
  message: string
}

export interface FailedCheck {
  at: string | null
  error: string
  parts: ErrorPart[]
  summary: string | null
}

export interface ErrorLog {
  failures: FailedCheck[]
  /** When a check last succeeded after these failures, if it has. */
  recovered_at: string | null
  /** False when Kiro Crew's run history could not be read. */
  available: boolean
  last_error: string | null
  error_summary: string | null
  last_run_at: string | null
  status: LineStatus
}

/** One line a member's script logged during a check. */
export interface LogEvent {
  kind: 'gh' | 'session' | 'member' | string
  /** analyst, developer or reviewer; blank for squad-level events. */
  member: string
  at: string | null
  // kind "gh": one GitHub API call
  method?: string
  path?: string
  ok?: boolean
  ms?: number
  /** What was sent, described (never the comment text itself). */
  sent?: string
  result?: string
  // kind "session": a message to the member's agent session
  session?: string
  text?: string
  chars?: number
  // kind "member": how the member's part of the check ended
  outcome?: 'idle' | 'acted' | 'failed'
  detail?: string
}

export type CheckOutcome = 'idle' | 'acted' | 'failed'

/** One squad check: one run of its schedule. */
export interface LogCheck {
  run_id: string
  squad_id: string
  squad_name: string
  at: string | null
  ts: number
  duration_ms: number | null
  trigger: string
  outcome: CheckOutcome
  summary: string
  error: string
  error_summary: string | null
  error_parts: ErrorPart[]
  events: LogEvent[]
  has_events: boolean
  truncated: boolean
}

export type LogShow = 'all' | 'activity' | 'failed'

export interface LogsQuery {
  squad?: string
  show?: LogShow
  q?: string
  before?: number | null
}

/** Debug mode (More > Logs): full records of each check while it is on. */
export interface DebugState {
  on: boolean
  until: string | null
  hours: number
  keep_days: number
}

/** One record a member wrote to the debug file during a check. */
export interface DebugRecord {
  t: number
  at: string
  kind: 'config' | 'gh' | 'decision' | 'session' | 'limit' | string
  member: string
  // kind "gh"
  command?: string
  input?: unknown
  exit?: number | null
  ms?: number
  stdout?: string
  stderr?: string
  // kind "decision"
  item?: string
  action?: 'act' | 'wait' | 'skip'
  reason?: string
  title?: string
  author?: string
  labels?: string[]
  comment?: string
  // kind "session"
  session?: string
  prompt?: string
  [key: string]: unknown
}

export interface LogsResponse {
  checks: LogCheck[]
  next_before: number | null
  ingested_at: string | null
  total: number
  keep_days: number
  squads: { id: string; name: string }[]
  debug: DebugState
}

/** The More > About page, read from the installed app manifest. */
export interface About {
  name: string
  display_name: string
  version: string
  description: string
  author: string
}

/** Where this copy was installed from (see backend/updates.py). */
export interface InstallSource {
  kind: 'git' | 'folder' | 'other'
  source: string
  remote?: string
  branch?: string
  tag?: string
  error?: string
}

export interface VersionCheck {
  installed: string
  latest: string | null
  update_available: boolean
  source: InstallSource
  checked_at: number
  error: string | null
}

export interface VersionInfo {
  /** The last saved check; null before the first one. */
  check: VersionCheck | null
  /** Whether a bell note announces each new version. */
  notify: boolean
  every_hours: number
}

export interface UpdateStatus {
  state: 'idle' | 'running' | 'updated' | 'failed'
  installed: string
  from?: string
  to?: string
  steps?: string[]
  started_at?: number
  log: string
}

export class ApiError extends Error {}

let api: AppApi | null = null
export function bindApi(value: AppApi): void {
  api = value
}

async function post<T>(path: string, body: unknown = {}): Promise<T> {
  if (!api) throw new ApiError('host API is not ready')
  try {
    return await api.post<T>(`${BASE}/${path}`, body)
  } catch (error) {
    const e = error as { status?: number; body?: string; message?: string }
    if (typeof e?.body === 'string') {
      let message = `Request failed (HTTP ${e.status})`
      try {
        const parsed = JSON.parse(e.body) as { error?: string }
        if (parsed.error) message = parsed.error
      } catch {
        // keep the HTTP status message
      }
      throw new ApiError(message)
    }
    throw new ApiError(e?.message ?? String(error))
  }
}

export const squadApi = {
  state: () => post<State>('state'),
  repos: () => post<ReposResponse>('repos'),
  models: () => post<{ models: ModelOption[] }>('models'),
  create: (line: LineFields) => post<State>('create', { line }),
  update: (id: string, line: LineFields) => post<State>('edit', { id, line }),
  rename: (id: string, name: string) => post<State>('rename', { id, name }),
  tasks: (refresh = false) => post<{ tasks: Record<string, LineTasks> }>('tasks', { refresh }),
  errors: (id: string) => post<ErrorLog>('errors', { id }),
  logs: (query: LogsQuery) => post<LogsResponse>('logs', query),
  about: () => post<About>('about'),
  versionCheck: (refresh = false) => post<VersionInfo>('version_check', { refresh }),
  updateNotify: (on: boolean) => post<VersionInfo>('update_notify', { on }),
  selfUpdate: () => post<UpdateStatus>('self_update'),
  updateStatus: () => post<UpdateStatus>('update_status'),
  debug: (on: boolean) => post<DebugState>('debug', { on }),
  debugLog: (squad: string, start: number, end: number) =>
    post<{ records: DebugRecord[]; cut: boolean }>('debug_log', { squad, start, end }),
  remove: (id: string) => post<State>('delete', { id }),
  start: (id: string) => post<State>('start', { id }),
  stop: (id: string) => post<State>('stop', { id }),
  runNow: (id: string) => post<State>('run_now', { id }),
}
