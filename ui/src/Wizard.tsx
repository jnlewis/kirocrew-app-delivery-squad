import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, AtSign, Check, ChevronLeft, ChevronRight, ListChecks, RefreshCw, ShieldCheck, Users, X } from 'lucide-react'
import { Badge, Btn, ErrorNotice, Input } from '@kirocrew/app-sdk/ui'
import RepoPicker from './RepoPicker'
import { ACTIVE, META, WIZARD_FLOW, type Connector, type GateKey, type GateMeta, type PersonaMeta } from './personas'
import { ROLES, type Access, type Engineer, type GitHubStatus, type Line, type LineFields, type ModelOption, type RepoOption, type Role } from './api'

const SQUAD_LABEL = 'Delivery Squad'
const STEPS = ['Code repository', 'Issue tracker', 'Workers', 'Steering & security', 'Save'] as const
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/
const STEERING_HINT: Record<Role, string> = {
  analyst: 'e.g. Our users are café staff on tablets. Write stories from the customer and barista point of view.',
  developer: 'e.g. This is a Next.js app using pnpm. Put API handlers in app/api. Run pnpm test before opening a PR.',
  reviewer: 'e.g. Focus on security and accessibility. Our style guide is docs/STYLE.md.',
  tpm: 'e.g. Our roadmap is in docs/ROADMAP.md. Keep tickets short and link the PRs they affect.',
  release: 'e.g. Staging is https://staging.example.com. Production deploys run from the deploy-prod workflow.',
}
const SHARED_STEERING_HINT = 'e.g. A Next.js monorepo for a café ordering app. Product docs are in docs/. Write in plain English for non-technical staff.'
const SHARED_GUARDRAIL_HINT = 'e.g. Never touch the infra/ folder\nKeep each change small and focused'
const GUARDRAIL_HINT: Record<Role, string> = {
  analyst: 'e.g. Every story needs at least one acceptance criterion\nFlag anything touching payments as a gap',
  developer: 'e.g. Do not add new dependencies without saying why\nNever edit the database migrations folder',
  reviewer: 'e.g. Reject PRs without tests for new logic',
  tpm: 'e.g. Never mark a ticket high priority unless it blocks other work',
  release: 'e.g. Never release on a Friday afternoon',
}

interface EngineerDraft {
  model: string
  agent: string
  steering: string
  guardrails: string
  limit: string
}

function toDraft(role: Role, e: Engineer): EngineerDraft {
  return {
    model: e.model,
    agent: e.agent,
    steering: e.steering,
    guardrails: e.guardrails.join('\n'),
    limit: String(META[role].limit ? (e[META[role].limit!.key] ?? META[role].limit!.fallback) : ''),
  }
}

function fromDraft(role: Role, d: EngineerDraft): Engineer {
  return {
    name: META[role].title,
    model: d.model,
    agent: d.agent.trim(),
    steering: d.steering.trim(),
    guardrails: d.guardrails.split('\n').map((g) => g.trim()).filter(Boolean),
    ...(META[role].limit ? { [META[role].limit!.key]: Number.parseInt(d.limit, 10) } : {}),
  }
}

function workspaceErrors(value: string): string[] {
  const v = value.trim()
  return !v || v.startsWith('/') || v.startsWith('~/') ? [] : ['Workspace folder must be an absolute path, such as ~/delivery-squad/my-squad.']
}

function intervalErrors(value: string): string[] {
  const n = Number(value)
  return Number.isInteger(n) && n >= 60 && n <= 86400 ? [] : ['Check interval must be 60–86400 seconds.']
}

function engineerErrors(role: Role, d: EngineerDraft): string[] {
  const meta = META[role]
  const out: string[] = []
  const limit = Number(d.limit)
  if (meta.limit && (!Number.isInteger(limit) || limit < 1 || limit > 10)) out.push(`${meta.limit.label} must be 1–10.`)
  return out
}

interface Props {
  editing: Line | null
  allLines: Line[]
  defaults: Record<Role, Engineer> & { interval_secs: number; workspace_root: string }
  repos: RepoOption[]
  reposLoading: boolean
  reposError: string | null
  github: GitHubStatus | null
  onReloadRepos: () => void
  models: ModelOption[]
  onCancel: () => void
  onSave: (fields: LineFields) => Promise<void>
}

export default function Wizard({ editing, allLines, defaults, repos, reposLoading, reposError, github, onReloadRepos, models, onCancel, onSave }: Props) {
  const [step, setStep] = useState(0)
  const [maxStep, setMaxStep] = useState(editing ? STEPS.length - 1 : 0)
  const [codeRepos, setCodeRepos] = useState<string[]>(editing?.code_repos ?? [])
  const [issueOverride, setIssueOverride] = useState<string | null>(
    editing && editing.issue_repo !== editing.code_repos[0] ? editing.issue_repo : null,
  )
  const [showOtherIssue, setShowOtherIssue] = useState(issueOverride !== null && !codeRepos.includes(issueOverride ?? ''))
  const [engineers, setEngineers] = useState<Record<Role, EngineerDraft>>(
    () => Object.fromEntries(ROLES.map((r) => [r, toDraft(r, editing?.[r] ?? defaults[r])])) as Record<Role, EngineerDraft>,
  )
  const [interval, setIntervalSecs] = useState(String(editing?.interval_secs ?? defaults.interval_secs))
  const [workspace, setWorkspace] = useState(editing?.workspace ?? '')
  const [requireLabel, setRequireLabel] = useState(editing?.require_label ?? false)
  const [access, setAccess] = useState<Access>(editing?.access ?? 'owners')
  const [allowlist, setAllowlist] = useState((editing?.allowlist ?? []).join(', '))
  const [shared, setShared] = useState({
    steering: editing?.steering ?? '',
    guardrails: (editing?.guardrails ?? []).join('\n'),
  })
  const [bypass, setBypass] = useState<Record<GateKey, boolean>>({
    auto_build: editing?.auto_build ?? false,
    auto_merge: editing?.auto_merge ?? false,
    auto_release: editing?.auto_release ?? false,
  })
  const [name, setName] = useState(editing?.name ?? '')
  const [nameTouched, setNameTouched] = useState(!!editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const issueRepo = showOtherIssue
    ? (issueOverride ?? '')
    : (issueOverride && codeRepos.includes(issueOverride) ? issueOverride : (codeRepos[0] ?? ''))
  const lineName = nameTouched ? name : (issueRepo.split('/')[1] ?? '')
  const allowed = allowlist.split(/[\s,]+/).map((l) => l.replace(/^@/, '')).filter(Boolean)
  const badLogin = access === 'list' ? allowed.find((l) => !LOGIN.test(l)) : undefined

  // Repositories another line already uses cannot be picked again.
  const { takenCode, takenIssue } = useMemo(() => {
    const code: Record<string, string> = {}
    const issue: Record<string, string> = {}
    for (const l of allLines) {
      if (l.id === editing?.id) continue
      l.code_repos.forEach((r) => { code[r.toLowerCase()] = l.name })
      issue[l.issue_repo.toLowerCase()] = l.name
    }
    return { takenCode: code, takenIssue: issue }
  }, [allLines, editing])

  const ghBlocked = github !== null && github.state !== 'ok'
  const ghError = github?.state === 'missing'
    ? 'GitHub CLI is not installed.'
    : 'GitHub CLI is not signed in.'
  const stepErrors: string[][] = [
    ghBlocked ? [ghError] : codeRepos.length ? [] : ['Select at least one repository.'],
    issueRepo ? (takenIssue[issueRepo.toLowerCase()] ? [`${issueRepo} is already the issue tracker for “${takenIssue[issueRepo.toLowerCase()]}”.`] : []) : ['Select the repository to read issues from.'],
    [...ROLES.flatMap((r) => engineerErrors(r, engineers[r])), ...intervalErrors(interval), ...workspaceErrors(workspace)],
    badLogin ? [`“${badLogin}” is not a GitHub user name.`] : [],
    ghBlocked
      ? [ghError]
      : !lineName.trim()
      ? ['Give the squad a name.']
      : allLines.some((l) => l.id !== editing?.id && l.name.toLowerCase() === lineName.trim().replace(/\s+/g, ' ').toLowerCase())
        ? [`Another squad is already called “${lineName.trim()}”.`]
        : [],
  ]
  const blocking = stepErrors[step]

  function go(next: number) {
    setError(null)
    setStep(next)
    setMaxStep((m) => Math.max(m, next))
  }

  function setEng(role: Role, patch: Partial<EngineerDraft>) {
    setEngineers((cur) => ({ ...cur, [role]: { ...cur[role], ...patch } }))
  }

  async function save() {
    const firstBad = stepErrors.findIndex((e) => e.length)
    if (firstBad >= 0) {
      setStep(firstBad)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave({
        name: lineName.trim(),
        code_repos: codeRepos,
        issue_repo: issueRepo,
        interval_secs: Number.parseInt(interval, 10),
        workspace: workspace.trim(),
        require_label: requireLabel,
        access,
        allowlist: access === 'list' ? allowed : [],
        steering: shared.steering.trim(),
        guardrails: shared.guardrails.split('\n').map((g) => g.trim()).filter(Boolean),
        auto_build: bypass.auto_build,
        auto_merge: bypass.auto_merge,
        auto_release: bypass.auto_release,
        analyst: fromDraft('analyst', engineers.analyst),
        developer: fromDraft('developer', engineers.developer),
        reviewer: fromDraft('reviewer', engineers.reviewer),
        release: fromDraft('release', engineers.release),
        tpm: fromDraft('tpm', engineers.tpm),
      })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dsq-wizard">
      <div className="dsq-wizard-head">
        <h2>{editing ? `Edit “${editing.name}”` : 'New squad'}</h2>
        <Btn type="button" onClick={onCancel} aria-label="Cancel"><X size={14} /> Cancel</Btn>
      </div>

      <ol className="dsq-steps">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? 'step' : undefined}>
            <button
              type="button"
              disabled={i > maxStep || saving}
              className={`dsq-step${i === step ? ' is-current' : ''}${i < step || (i <= maxStep && !stepErrors[i].length && i !== step) ? ' is-done' : ''}`}
              onClick={() => go(i)}
            >
              <span className="dsq-step-n">{i < step && !stepErrors[i].length ? <Check size={12} /> : i + 1}</span>
              <span className="dsq-step-label">{label}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="dsq-step-body">
        {step === 0 && (
          <section>
            <h3>Where is your code?</h3>
            <ProviderPick label="GitHub" hint="Repositories your gh login can read" />
            {ghBlocked ? (
              <GitHubSetup github={github!} loading={reposLoading} onRetry={onReloadRepos} />
            ) : (<>
            <p className="dsq-hint">
              Select one or more repositories. Your squad branches, builds and opens pull requests here.
              {github?.login && <> It works as <strong>@{github.login}</strong>, the account <code>gh</code> is signed in to.</>}
            </p>
            <RepoPicker
              mode="multi"
              label="Code repositories"
              repos={repos}
              loading={reposLoading}
              error={reposError}
              onReload={onReloadRepos}
              value={codeRepos}
              onChange={setCodeRepos}
              taken={takenCode}
            />
            </>)}
          </section>
        )}

        {step === 1 && (
          <section>
            <h3>Where should the squad pick up new tasks?</h3>
            <ProviderPick label="GitHub Issues" hint="Open issues from one repository" />
            <p className="dsq-hint">Pick the one repository whose issues become tasks.</p>
            <div className="dsq-radio-list" role="radiogroup" aria-label="Issue repository">
              {codeRepos.map((repo) => (
                <button
                  key={repo}
                  type="button"
                  role="radio"
                  aria-checked={issueRepo === repo && !showOtherIssue}
                  className={`dsq-repo-row${issueRepo === repo && !showOtherIssue ? ' is-on' : ''}`}
                  onClick={() => { setShowOtherIssue(false); setIssueOverride(repo === codeRepos[0] ? null : repo) }}
                >
                  <span className="dsq-box is-radio">{issueRepo === repo && !showOtherIssue && <Check size={12} />}</span>
                  <span className="dsq-mono">{repo}</span>
                  {repo === codeRepos[0] && <span className="dsq-repo-note">primary code repository</span>}
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={showOtherIssue}
                className={`dsq-repo-row${showOtherIssue ? ' is-on' : ''}`}
                onClick={() => { if (!showOtherIssue) setIssueOverride(null); setShowOtherIssue(true) }}
              >
                <span className="dsq-box is-radio">{showOtherIssue && <Check size={12} />}</span>
                A different repository{showOtherIssue && issueOverride ? `: ${issueOverride}` : ''}
              </button>
            </div>
            {showOtherIssue && (
              <RepoPicker
                mode="single"
                label="Issue repository"
                repos={repos.filter((r) => r.issues && !codeRepos.some((c) => c.toLowerCase() === r.repo.toLowerCase()))}
                loading={reposLoading}
                error={reposError}
                onReload={onReloadRepos}
                value={issueOverride ? [issueOverride] : []}
                onChange={(v) => setIssueOverride(v[0] ?? null)}
                taken={takenIssue}
              />
            )}
          </section>
        )}

        {step === 2 && (
          <section>
            <h3>Workers</h3>
            <p className="dsq-hint">
              Each issue moves through the squad from top to bottom. Each worker passes work on by setting the next label on the issue, as shown between the steps.
              All of them share one schedule and each works in its own conversation.
            </p>
            <ol className="dsq-flow" aria-label="Squad flow">
              {WIZARD_FLOW.map((item, i) => {
                const p = item.meta
                const card = item.kind === 'gate'
                  ? <HumanGate meta={item.meta} bypassed={bypass[item.meta.key]} onBypass={(v) => setBypass((b) => ({ ...b, [item.meta.key]: v }))} />
                  : item.meta.role
                    ? <PersonaForm step={item.step} meta={item.meta} draft={engineers[item.meta.role]} models={models} onChange={(patch) => setEng(item.meta.role!, patch)} />
                    : <FuturePersona step={item.step} meta={item.meta} />
                return (
                  <Fragment key={p.key}>
                    {i > 0 && (item.kind === 'persona' && item.meta.oversees
                      ? <li className="dsq-flow-sep" role="separator"><span>Oversees the whole squad</span></li>
                      : <FlowConnector connector={WIZARD_FLOW[i - 1].next} />)}
                    <li>{card}</li>
                  </Fragment>
                )
              })}
            </ol>
            <details className="dsq-advanced dsq-line-advanced">
              <summary>Squad settings (advanced)</summary>
              <label className="dsq-field dsq-interval">Check GitHub for work every (seconds)
                <Input type="number" min={60} max={86400} step={30} value={interval} onChange={(e) => setIntervalSecs(e.target.value)} />
              </label>
              <p className="dsq-hint">One schedule runs the whole squad: each tick, the analyst, developer and reviewer check for work in that order, so a hand-off is picked up in the same tick. Agent work continues in the background between ticks.</p>
              <label className="dsq-field dsq-workspace">Workspace folder
                <Input value={workspace} spellCheck={false} placeholder={`e.g. ${defaults.workspace_root}/my-squad`} onChange={(e) => setWorkspace(e.target.value)} />
              </label>
              <p className="dsq-hint">
                Every worker in this squad shares this folder: each code repository is cloned once, as owner__repo, and every worker works in its own worktree.
                {editing ? '' : ` Leave it blank to use ${defaults.workspace_root}/<squad id>.`}
                {editing && workspace.trim() && workspace.trim() !== editing.workspace && ' Changing it starts fresh clones in the new folder; work in progress stays in the old one.'}
              </p>
            </details>
          </section>
        )}

        {step === 3 && (
          <section>
            <SecurityPanel issueRepo={issueRepo} access={access} onAccess={setAccess} allowlist={allowlist} onAllowlist={setAllowlist}
              requireLabel={requireLabel} onRequireLabel={setRequireLabel} />
            <h3>What should your workers know? (Optional)</h3>
            <p className="dsq-hint">
              Steering is background on your project that the code doesn't tell them. Guardrails are rules they must follow.
            </p>
            <div className="dsq-steer-list">
              <SteeringSection
                icon={<Users size={15} />}
                title="All workers"
                hint="Added to every worker's instructions"
                steering={shared.steering}
                guardrails={shared.guardrails}
                steeringHint={SHARED_STEERING_HINT}
                guardrailHint={SHARED_GUARDRAIL_HINT}
                onChange={(patch) => setShared((cur) => ({ ...cur, ...patch }))}
              />
              {ACTIVE.map((p) => (
                <SteeringSection
                  key={p.role}
                  icon={p.icon}
                  title={p.title}
                  hint={`Only for the ${p.title.toLowerCase()}, after the steering for all workers`}
                  steering={engineers[p.role].steering}
                  guardrails={engineers[p.role].guardrails}
                  steeringHint={STEERING_HINT[p.role]}
                  guardrailHint={GUARDRAIL_HINT[p.role]}
                  onChange={(patch) => setEng(p.role, patch)}
                />
              ))}
            </div>
          </section>
        )}

        {step === 4 && (
          <section>
            <h3>Review and save</h3>
            <label className="dsq-field">Squad name (you can rename it later from the list)
              <Input value={lineName} maxLength={60} onChange={(e) => { setNameTouched(true); setName(e.target.value) }} />
            </label>
            <dl className="dsq-summary">
              <dt>Code</dt><dd>{codeRepos.map((r) => <code key={r}>{r}</code>)}</dd>
              <dt>Tasks from</dt><dd><code>{issueRepo}</code> issues{requireLabel && <> labelled <code>{SQUAD_LABEL}</code></>}</dd>
              <dt>Schedule</dt><dd>One schedule, every {interval}s</dd>
              <dt>Workspace</dt><dd><code>{workspace.trim() || `${defaults.workspace_root}/<squad id>`}</code></dd>
              <dt>Approval</dt><dd>{bypass.auto_build ? 'Bypassed: the developer builds without waiting' : 'A person replies /approve to each plan'}</dd>
              <dt>Merge</dt><dd>{bypass.auto_merge ? 'Bypassed: the reviewer merges what it approves' : 'A person merges each approved PR'}</dd>
              <dt>Release</dt><dd>{bypass.auto_release ? 'Bypassed: the release manager releases from staging on its own' : 'A person replies /release once it is in staging'}</dd>
              <dt>Who can direct it</dt><dd>{ACCESS_SUMMARY[access]}{access === 'list' && allowed.map((l) => <code key={l}>{l}</code>)}</dd>
              <dt>All workers</dt><dd>{steeringSummary(shared.steering, shared.guardrails)}</dd>
              {ROLES.map((role) => {
                const d = engineers[role]
                const model = d.model ? (models.find((m) => m.id === d.model)?.name ?? d.model) : 'Default model'
                return (
                  <Fragment key={role}>
                    <dt>{META[role].title}</dt>
                    <dd>{model}{(d.steering.trim() || d.guardrails.trim()) && ` · ${steeringSummary(d.steering, d.guardrails).toLowerCase()}`}</dd>
                  </Fragment>
                )
              })}
            </dl>
            <p className="dsq-hint">{editing ? 'Saving updates the schedule in place. A running squad keeps running.' : 'Saving creates the squad stopped. Press Start on it when you are ready.'}</p>
          </section>
        )}
      </div>

      {error && <ErrorNotice message={error} variant="inline" />}

      <div className="dsq-wizard-foot">
        <Btn type="button" disabled={step === 0 || saving} onClick={() => go(step - 1)}><ChevronLeft size={14} /> Back</Btn>
        {blocking.length > 0 && <span className="dsq-hint dsq-warn">{blocking[0]}</span>}
        {step < STEPS.length - 1 ? (
          <Btn type="button" primary disabled={blocking.length > 0} onClick={() => go(step + 1)}>
            Next <ChevronRight size={14} />
          </Btn>
        ) : (
          <Btn type="button" primary busy={saving} disabled={blocking.length > 0} onClick={() => void save()}>
            <ListChecks size={14} /> {editing ? 'Save changes' : 'Save squad'}
          </Btn>
        )}
      </div>
    </div>
  )
}

function GitHubSetup({ github, loading, onRetry }: { github: GitHubStatus; loading: boolean; onRetry: () => void }) {
  const missing = github.state === 'missing'
  return (
    <div className="dsq-gh-setup" role="alert">
      <strong>{missing ? 'Install the GitHub CLI to continue' : 'Sign in to the GitHub CLI to continue'}</strong>
      <p>
        Delivery Squad does all of its GitHub work through the GitHub CLI (<code>gh</code>) on the machine running
        Kiro Crew, as the account it is signed in to. {missing
          ? <>Install it from <a href="https://cli.github.com/" target="_blank" rel="noopener noreferrer">cli.github.com</a>, then run <code>gh auth login</code>.</>
          : <>Run <code>gh auth login</code> as the user that runs Kiro Crew.</>}
      </p>
      <Btn type="button" busy={loading} onClick={onRetry}><RefreshCw size={14} /> Check again</Btn>
    </div>
  )
}

function ProviderPick({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="dsq-providers" role="radiogroup" aria-label="Provider">
      <div className="dsq-provider is-on" role="radio" aria-checked>
        <span className="dsq-box is-radio"><Check size={12} /></span>
        <span><strong>{label}</strong><span className="dsq-repo-desc">{hint}</span></span>
      </div>
      <div className="dsq-provider is-off" role="radio" aria-checked={false} aria-disabled>
        <span className="dsq-box is-radio" />
        <span><strong>More providers</strong><span className="dsq-repo-desc">Coming later</span></span>
      </div>
    </div>
  )
}

function FlowConnector({ connector }: { connector?: Connector }) {
  return (
    <li className="dsq-flow-link">
      <ArrowDown size={14} />
      <span>{connector?.text ?? 'then'}{connector?.label && <> <code>{connector.label}</code></>}</span>
    </li>
  )
}

function HumanGate({ meta, bypassed, onBypass }: { meta: GateMeta; bypassed: boolean; onBypass: (value: boolean) => void }) {
  return (
    <div className={`dsq-eng dsq-persona dsq-gate${bypassed ? ' is-bypassed' : ''}`}>
      <div className="dsq-persona-head">
        <span className="dsq-gate-mark" aria-hidden>{meta.icon}</span>
        <span className="dsq-eng-title">{meta.title}</span>
        <Badge variant={bypassed ? 'muted' : 'warn'}>{bypassed ? 'Bypassed' : 'You'}</Badge>
      </div>
      <p className="dsq-hint">{bypassed ? meta.bypassedDescription : meta.description}</p>
      <label className="dsq-check dsq-gate-check">
        <input type="checkbox" checked={bypassed} onChange={(e) => onBypass(e.target.checked)} />
        {meta.bypassLabel}
      </label>
    </div>
  )
}

function FuturePersona({ step, meta }: { step?: number; meta: PersonaMeta }) {
  return (
    <div className="dsq-eng dsq-persona is-future" aria-disabled>
      <div className="dsq-persona-head">
        {step !== undefined && <span className="dsq-flow-n">{step}</span>}
        <span className="dsq-eng-title">{meta.icon} {meta.title}</span>
        <Badge variant="muted">Coming later</Badge>
      </div>
      <p className="dsq-hint">{meta.description}</p>
    </div>
  )
}

function PersonaForm({ step, meta, draft, models, onChange }: {
  step?: number
  meta: PersonaMeta
  draft: EngineerDraft
  models: ModelOption[]
  onChange: (patch: Partial<EngineerDraft>) => void
}) {
  const known = models.some((m) => m.id === draft.model)
  return (
    <div className="dsq-eng dsq-persona">
      <div className="dsq-persona-head">
        {step !== undefined && <span className="dsq-flow-n">{step}</span>}
        <span className="dsq-eng-title">{meta.icon} {meta.title}</span>
      </div>
      <p className="dsq-hint">{meta.description}</p>
      {meta.limited && <p className="dsq-hint dsq-limited"><Badge variant="aim">Limited</Badge> {meta.limited}</p>}
      {meta.mention && (
        <div className="dsq-persona-notes">
          {meta.mention && <span className="dsq-note"><AtSign size={13} /> Mention <code>{meta.mention.handle}</code> in {meta.mention.where} to ask it something; it replies in a comment.</span>}
        </div>
      )}
      <div className="dsq-form">
        <label>Model
          <select className="dsq-select" value={draft.model} onChange={(e) => onChange({ model: e.target.value })}>
            <option value="">Default model</option>
            {!known && draft.model && <option value={draft.model}>{draft.model}</option>}
            {models.map((m) => (
              <option key={m.id} value={m.id} title={m.description}>
                {m.name}{m.rate !== null ? ` · ${m.rate}x credits` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      <details className="dsq-advanced">
        <summary>Advanced</summary>
        <div className="dsq-form">
          {meta.limit && (
            <label>{meta.limit.label}
              <Input type="number" min={1} max={10} value={draft.limit} onChange={(e) => onChange({ limit: e.target.value })} />
            </label>
          )}
          <label className={meta.limit ? '' : 'dsq-wide'}>Agent (blank = default)
            <Input value={draft.agent} placeholder="default" onChange={(e) => onChange({ agent: e.target.value })} />
          </label>
        </div>
      </details>
    </div>
  )
}

function steeringSummary(steering: string, guardrails: string): string {
  const rules = guardrails.split('\n').filter((g) => g.trim()).length
  const parts = [steering.trim() ? 'Steering' : '', rules ? `${rules} ${rules === 1 ? 'guardrail' : 'guardrails'}` : ''].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Nothing added'
}

function SteeringSection({ icon, title, hint, steering, guardrails, steeringHint, guardrailHint, onChange }: {
  icon: ReactNode
  title: string
  hint: string
  steering: string
  guardrails: string
  steeringHint: string
  guardrailHint: string
  onChange: (patch: { steering?: string; guardrails?: string }) => void
}) {
  const summary = steeringSummary(steering, guardrails)
  const filled = summary !== 'Nothing added'
  return (
    <details className="dsq-steer">
      <summary>
        <ChevronRight size={14} className="dsq-steer-caret" aria-hidden />
        <span className="dsq-steer-icon" aria-hidden>{icon}</span>
        <span className="dsq-steer-title">
          <strong>{title}</strong>
          <span className="dsq-hint">{hint}</span>
        </span>
        <span className={`dsq-steer-state${filled ? ' is-set' : ''}`}>{summary}</span>
      </summary>
      <div className="dsq-form dsq-steer-body">
        <label>Steering
          <textarea rows={5} maxLength={4000} value={steering} placeholder={steeringHint}
            onChange={(e) => onChange({ steering: e.target.value })} />
        </label>
        <label>Guardrails (one per line)
          <textarea rows={5} value={guardrails} placeholder={guardrailHint}
            onChange={(e) => onChange({ guardrails: e.target.value })} />
        </label>
      </div>
    </details>
  )
}

const ACCESS_SUMMARY: Record<Access, string> = {
  owners: 'Owners only',
  anyone: 'Anyone who can raise issues',
  list: 'Owners and ',
}

function SecurityPanel({ issueRepo, access, onAccess, allowlist, onAllowlist, requireLabel, onRequireLabel }: {
  issueRepo: string
  requireLabel: boolean
  onRequireLabel: (value: boolean) => void
  access: Access
  onAccess: (value: Access) => void
  allowlist: string
  onAllowlist: (value: string) => void
}) {
  const options: { key: Access; title: string; hint: string; tag?: string }[] = [
    { key: 'owners', title: 'Owners only', hint: `The owner of ${issueRepo || 'the issue repository'}. For an organization's repository, its admins.` },
    { key: 'anyone', title: 'Anyone who has access to raise issues', hint: `Anyone who can open an issue on ${issueRepo || 'the issue repository'}.` },
    { key: 'list', title: 'Whitelisted user names', hint: 'The GitHub users you list here.', tag: 'Includes owners automatically' },
  ]
  return (
    <div className="dsq-security">
      <h3><ShieldCheck size={16} /> Security</h3>
      <p className="dsq-hint">
        Who can get the squad to work: open an issue it picks up, reply <code>/approve</code> to a plan, <code>/stop</code> work,
        give feedback, and ask a worker something with an @mention. Everyone else is ignored.
      </p>
      <div className="dsq-radio-list" role="radiogroup" aria-label="Who can get the squad to work">
        {options.map((o) => (
          <button key={o.key} type="button" role="radio" aria-checked={access === o.key}
            className={`dsq-repo-row${access === o.key ? ' is-on' : ''}`} onClick={() => onAccess(o.key)}>
            <span className="dsq-box is-radio">{access === o.key && <Check size={12} />}</span>
            <span className="dsq-repo-main">
              <span className="dsq-security-title">{o.title}{o.tag && <Badge variant="aim">{o.tag}</Badge>}</span>
              <span className="dsq-repo-desc dsq-wrap">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>
      {access === 'anyone' && (
        <p className="dsq-hint dsq-warn">
          On a public repository that is anyone with a GitHub account. They can start work, approve plans and steer the
          AI workers through what they write, and the workers act with your <code>gh</code> sign-in.
        </p>
      )}
      {access === 'list' && (
        <label className="dsq-field">Whitelist users (GitHub user names, separated by commas)
          <Input value={allowlist} placeholder="e.g. alex-rivera, sam-okafor" spellCheck={false}
            onChange={(e) => onAllowlist(e.target.value)} />
        </label>
      )}
      <label className="dsq-check dsq-label-filter">
        <input type="checkbox" checked={requireLabel} onChange={(e) => onRequireLabel(e.target.checked)} />
        <span>
          <span>Squad workers only act on issues or PRs with the label <code>{SQUAD_LABEL}</code></span>
          <span className="dsq-hint">Lets you choose which issues to automate with Delivery Squad.</span>
        </span>
      </label>
    </div>
  )
}
