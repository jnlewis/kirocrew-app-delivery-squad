import { ChartColumn, FlaskConical, GitMerge, Hammer, NotebookPen, Rocket, SearchCheck, UserCheck } from 'lucide-react'
import type { Role } from './api'

export interface PersonaMeta {
  key: string
  title: string
  icon: JSX.Element
  description: string
  /** set for the personas that run today */
  role?: Role
  /** GitHub label this persona hands the issue (or PR) on with */
  handoff?: string
  /** The @handle an approver can use, and where to write it. */
  mention?: { handle: string; where: string }
  limit?: { key: 'max_builds' | 'max_rounds'; label: string; fallback: number }
  /** Not a step in the flow: watches over the whole squad, shown after a separator. */
  oversees?: boolean
  /** What it does so far, when it does only part of its eventual job. */
  limited?: string
}

/** A squad's members, top to bottom. Personas without a role are future state. */
export const FLOW: PersonaMeta[] = [
  {
    key: 'analyst',
    role: 'analyst',
    title: 'Analyst',
    icon: <NotebookPen size={16} />,
    description: 'Picks up a new issue, finds missing requirements and gaps, and refines it into user stories with acceptance criteria as a comment on the issue.',
    handoff: 'agent: ready-for-dev',
    mention: { handle: '@analyst', where: 'an issue comment' },
  },
  {
    key: 'developer',
    role: 'developer',
    title: 'Developer',
    icon: <Hammer size={16} />,
    description: 'Picks up the user stories, plans the technical implementation, then builds it and raises a pull request in each code repository it changes.',
    handoff: 'agent: needs-review',
    mention: { handle: '@developer', where: 'an issue or PR comment' },
    limit: { key: 'max_builds', label: 'Max concurrent builds', fallback: 1 },
  },
  {
    key: 'reviewer',
    role: 'reviewer',
    title: 'Reviewer',
    icon: <SearchCheck size={16} />,
    description: 'Independently reviews each pull request the developer raises, runs its checks, and approves it or asks for changes.',
    handoff: 'agent: approved',
    mention: { handle: '@reviewer', where: 'a PR comment' },
    limit: { key: 'max_rounds', label: 'Max review rounds', fallback: 3 },
  },
  {
    key: 'release',
    title: 'Release Manager',
    icon: <Rocket size={16} />,
    description: 'Deploys the application to staging or production.',
  },
  {
    key: 'tester',
    title: 'Tester',
    icon: <FlaskConical size={16} />,
    description: 'Runs end-to-end regression tests against the deployed application.',
  },
  {
    key: 'tpm',
    role: 'tpm',
    title: 'Technical Product Manager',
    icon: <ChartColumn size={16} />,
    description: 'Oversees the whole product, from what it does to how it is built, and regularly suggests improvements. The only worker that raises tickets.',
    oversees: true,
    mention: { handle: '@tpm', where: 'an issue or PR comment' },
    limited: 'For now it raises the tickets the squad asks for, avoids duplicates, and answers questions about what changed and why.',
  },
]

/** A step a person takes; the squad waits for it. */
export type GateKey = 'auto_build' | 'auto_merge'

export interface GateMeta {
  key: GateKey
  title: string
  icon: JSX.Element
  description: string
  bypassLabel: string
  bypassedDescription: string
}

/** What happens between one card and the next in the wizard's flow. */
export interface Connector {
  text: string
  label?: string
}

export type WizardItem =
  | { kind: 'persona'; meta: PersonaMeta; step?: number; next?: Connector }
  | { kind: 'gate'; meta: GateMeta; next?: Connector }

const persona = (key: string) => FLOW.find((p) => p.key === key)!

/** The wizard's Squad step: the personas in order, with the human gates between them. */
export const WIZARD_FLOW: WizardItem[] = [
  { kind: 'persona', meta: persona('analyst'), step: 1, next: { text: 'passes on with', label: 'agent: ready-for-dev' } },
  { kind: 'persona', meta: persona('developer'), step: 2, next: { text: 'posts its plan and waits with', label: 'agent: awaiting-approval' } },
  {
    kind: 'gate',
    meta: {
      key: 'auto_build',
      title: 'Human approval',
      icon: <UserCheck size={16} />,
      description: 'Someone the Security setting allows replies /approve to the plan before building starts.',
      bypassLabel: 'Bypass: build without waiting for approval',
      bypassedDescription: 'Skipped. The developer starts building on its next check after it posts the plan.',
    },
    next: { text: 'on /approve, the developer builds and opens its PRs with', label: 'agent: needs-review' },
  },
  { kind: 'persona', meta: persona('reviewer'), step: 3, next: { text: 'passes on with', label: 'agent: approved' } },
  {
    kind: 'gate',
    meta: {
      key: 'auto_merge',
      title: 'Human merges the PR',
      icon: <GitMerge size={16} />,
      description: 'A person checks the approved pull request and merges it.',
      bypassLabel: 'Bypass: merge approved PRs automatically if permitted by branch protection rules',
      bypassedDescription: 'Skipped. The reviewer merges each PR it approves when the branch protection rules allow it. If they don\'t, it comments to say why and the PR goes to agent: needs-human.',
    },
    next: { text: 'then' },
  },
  { kind: 'persona', meta: persona('release'), step: 4, next: { text: 'then' } },
  { kind: 'persona', meta: persona('tester'), step: 5 },
  { kind: 'persona', meta: persona('tpm') },
]

export const ACTIVE: (PersonaMeta & { role: Role })[] = FLOW.filter((p): p is PersonaMeta & { role: Role } => !!p.role)

export const META: Record<Role, PersonaMeta & { role: Role }> = Object.fromEntries(ACTIVE.map((p) => [p.role, p])) as Record<Role, PersonaMeta & { role: Role }>
