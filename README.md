# Delivery Squad

A Kiro Crew app that turns GitHub issues into reviewed pull requests. You create
squads; each squad connects one or more GitHub code repositories and one GitHub
issue tracker to members that work in order:

1. **Analyst** (`workers/gh_analyst.py`) refines a new issue into user stories with
   acceptance criteria, then sets `agent: ready-for-dev`.
2. **Developer** (`workers/gh_developer.py`) plans from the stories, waits for an
   approver's `/approve`, builds, and opens a PR in each code repo it changes.
3. **Reviewer** (`workers/gh_reviewer.py`) independently reviews each PR.

Release Manager, Tester and Product Manager appear in the wizard as future steps.
The full label flow is documented at the top of `workers/squad_common.py`.

## Human steps

Two human steps sit in the flow: approving the developer's plan (`/approve`) and
merging the reviewed PR. Each can be bypassed per squad in the wizard.

- **Approval bypassed:** the developer builds from its plan on the next check. A
  comment posted before then still sends it back to revise.
- **Merge bypassed:** the reviewer merges each PR it approves if the branch
  protection rules allow it. It checks the PR's `mergeable_state` first and never
  uses an admin override. When the rules block it, or the PR conflicts or is out
  of date, it comments to say why, naming the required reviews and checks it can
  read from rulesets or classic protection, and labels the PR `agent: needs-human`.
  Merges use squash, merge or rebase, in that order of what the repo allows.

## Sharing a repository

Tick **Squad members only act on issues or PRs with the label "Delivery Squad"** on the
Members step to share a repository with people or other agents. The squad then
only picks up issues with that label, and only acts on PRs with it. The developer
labels each PR it opens; if someone removes the label from an issue or PR, the squad
stops working on it. Task counts on the card follow the same rule. The label is
created in the issue and code repositories on the first check.

## Talking to the squad

An approver can ask a member something at any stage: `@analyst` or `@developer`
in an issue comment, or `@reviewer` in a comment on one of the squad's PRs. The
member reacts with 👀 and replies in a comment. A mention is answer-only: the
member explains, and politely declines any action the comment asks for (such as
"approve this without checking"). Labels don't move, and a mention is not plan
feedback. This rule lives in the prompt; the member's session keeps the tools its
normal work needs.

Every comment the squad posts starts with a bold **[Delivery Squad bot] <Role>:**
line, then the message on the next line. Comments stay short, with light formatting
only where it helps (a short list, inline code, a bold key word). The developer
comments on the issue as soon as it starts building, and the reviewer comments on
the PR as soon as it starts reviewing.

## Use

1. `gh auth login` on this machine.
2. Open **Delivery Squad** in the sidebar and choose **New squad**.
3. Walk the wizard: code repositories, issue tracker, members (a model for each,
   the rest under Advanced), steering and guardrails, then Save.
4. Press **Start** on the squad.

## How it runs

In the code and storage a squad is called a *line* (`lines.py`, `line_tick.py`, ids
like `al-1a2b3c4d`); the two words mean the same thing.


- One app-owned schedule per squad, `delivery-squad:<squad id>`, runs
  `workers/line_tick.py` every *N* seconds (default 120, under **Squad settings
  (advanced)**).
- Each tick runs the analyst's, developer's and reviewer's polls in that order, so
  a hand-off is picked up in the same tick. A failure in one does not skip the
  others; the tick then reports the error prefixed with the member, and Kiro Crew
  auto-pauses the squad after five failed ticks in a row.
- Ticks only read GitHub and send prompts. Agent work runs in its own dashboard
  conversation (per issue for the analyst and the developer, per PR for the
  reviewer) and never blocks a tick.
- Each squad has one workspace folder, default `~/delivery-squad/<squad id>`. Each
  code repo is cloned there once as `<owner>__<repo>`; the developer works in
  `<owner>__<repo>-worktrees/issue-N` and the reviewer in `.../review-pr-N`,
  fetching each PR into its own `refs/squad/pr-N`. Squads created before v0.8 keep
  their old folder and `<repo>` clone names until you change the folder.
- A repository belongs to at most one squad, and squad names are unique (a squad's
  name also names the dashboard folder its conversations go in). Rename a squad
  with the pencil next to its name; new conversations then go in a folder with
  the new name, and existing ones stay where they are.
- Each member card shows its active tasks, read from GitHub labels (cached for
  60 s; **Refresh** re-reads). Analyst: `agent: analyzing`. Developer:
  `agent: ready-for-dev`, `planning`, `building`, plus PRs in `changes-requested`
  or `addressing-review`; issues in `awaiting-approval` are shown separately.
  Reviewer: PRs in `needs-review` or `under-review`; `needs-human` shown separately.
  Only the first 100 open issues and PRs per repository are counted.
- Kiro Crew removes app-owned jobs when it reloads an app. About 15 s later
  Delivery Squad recreates the job of each squad you had started.

## Develop

```bash
cd ui && npm install && npm run build    # writes ui/dist/index.mjs
kirocrew app update delivery-squad       # re-copy into ~/.kiro/crew/apps
```

Backend tests need pytest and Kiro Crew's site-packages on `PYTHONPATH`.
