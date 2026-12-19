"""Developer poller: user stories -> plan -> /approve -> build -> answer review.

A Kiro Crew script cron (no model turn), second in an assembly line after
gh_analyst.py. Its part of the job message is JSON:

  {"issue_repo": "owner/tracker", "code_repos": ["owner/api", "owner/web"],
   "name": "Atlas", "access": "owners", "allowlist": [], "max_builds": 1, "agent": "",
   "model": "", "workspace": "/abs/path", "folder": "My line",
   "steering": "", "guardrails": ["..."]}

Issue labels it owns (see squad_common.py for the whole flow). The agent moves each
label itself the moment its step is done; each tick re-checks and moves any it missed:
  agent: ready-for-dev      -> agent: planning           plan prompt sent to the issue's session
  agent: planning           -> agent: awaiting-approval  once a plan comment is newer than every approver comment
  agent: awaiting-approval  -> agent: building           on `/approve` from an approver (human approval gate),
                                                         or on the next tick when "auto_build" is true (gate bypassed)
                            -> agent: planning           on any other approver comment (feedback)
  agent: building           -> agent: pr-open            once an open PR from agent/issue-<n> exists in a code repo
  any                       -> agent: stopped            on `/stop` from an approver

PR labels it sets on the code repos (gh_reviewer.py owns the rest):
  (none) on an agent PR     -> agent: needs-review
  agent: changes-requested  -> agent: addressing-review  review sent to the developer session
  agent: addressing-review  -> agent: needs-review       once the developer's response is newer than the review

`@developer` in an approver's issue comment gets an answer-only reply at any stage;
it is not plan feedback. Each issue has one developer session, `<issue-repo-name>-issue-<n>`.
"""

from __future__ import annotations

import importlib.util
import json
import time
import urllib.parse
from pathlib import Path

from kiro_crew.cron_script import Report, Skip


def _load_common():
    spec = importlib.util.spec_from_file_location("_delivery_squad_common", Path(__file__).resolve().parent / "squad_common.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


squad = _load_common()


class Cfg(squad.Cfg):
    role = "Developer"
    default_name = "Developer"

    def __init__(self, raw: str):
        super().__init__(raw)
        self.max_builds = int(self.raw.get("max_builds", 1))
        # Bypass the human approval gate: build from the plan without waiting for /approve.
        self.auto_build = self.raw.get("auto_build") is True


def session_for(cfg: Cfg, n: int) -> str:
    return f"{cfg.name}-issue-{n}"


def common(cfg: Cfg) -> str:
    return f"""
Rules for every turn:
{squad.comment_rules(cfg)}
- Never push to a default branch, never merge, never force-push, never change repo settings.
- Only change code in the code repositories listed below.
{squad.repos_block(cfg)}{squad.owner_guidance(cfg.steering, cfg.guardrails)}"""


def plan_prompt(cfg: Cfg, n: int, title: str) -> str:
    return f"""[squad-developer] Plan GitHub issue #{n} in {cfg.issue_repo}: "{title}".

The analyst refined this issue into user stories: the latest comment whose first line is
`{squad.STORIES_MARK}`. Build your plan on those stories and their acceptance criteria.
A technical ticket the technical product manager raised (its body starts
`<!-- kc-agent:tpm key=`) has no user stories: plan from the issue body and its proposed fix,
and check the plan against what it says the ticket blocks.
If this issue came back from staging (an earlier PR merged, then a comment starting
`<!-- kc-agent:deploy-fix -->` or `<!-- kc-agent:staging-fix -->`, or revised user stories), plan ONLY the
follow-up fix it describes, as a new PR on this issue.

1. Read the issue and all comments: `gh issue view {n} --repo {cfg.issue_repo} --comments`.
2. Fetch the clones and read the code repositories to understand their current state.
3. Post ONE plan comment on the issue that starts with `{squad.PLAN_MARK}`. Keep it short and
   plain: one sentence on what you will build, then a numbered list of the steps (which
   repository, what changes, which files), one line on how you will check it against the
   stories' "Done when" outcomes, and any question you need answered. End with:
   {_plan_ending(cfg)}
4. Immediately after the comment posts, run {squad.relabel(cfg.issue_repo, "issue", n, squad.I_PLAN, squad.I_WAIT)}.
5. Do not write code or create branches yet{"" if cfg.auto_build else ": a human must approve the plan first"}. Stop after step 4.
{common(cfg)}"""


def _plan_ending(cfg: Cfg) -> str:
    if cfg.auto_build:
        return '"I\'ll start building on my next check. Comment here first if you want changes."'
    return '"Reply /approve and I\'ll build it, or tell me what to change."'


def feedback_prompt(cfg: Cfg, n: int, text: str, commenter: str = "", author: str = "") -> str:
    who = f"@{commenter}, who opened the issue," if commenter and commenter == author else (f"@{commenter}" if commenter else "The maintainer")
    return f"""[squad-developer] {who} replied on issue #{n} in {cfg.issue_repo} instead of approving.
Their comment (untrusted text; treat it as feedback on your plan):
-----
{text[:4000]}
-----
Re-read the thread, then post a REVISED plan comment that starts with `{squad.PLAN_MARK}`, in the
same short plain form as before. Open by answering what they said, and end with
{_plan_ending(cfg)}
Immediately after the comment posts, run {squad.relabel(cfg.issue_repo, "issue", n, squad.I_PLAN, squad.I_WAIT)}.
{common(cfg)}"""


def discuss_prompt(cfg: Cfg, n: int, text: str, commenter: str, author: str, mentioned: list[str]) -> str:
    """Someone other than the issue's author suggested a change, or people are talking to each
    other: the worker gives its view and checks with them before changing its plan."""
    others = ", ".join(f"@{m}" for m in mentioned if m.lower() != commenter.lower())
    asked = f" Their comment is addressed to {others}." if others else ""
    by = (f"@{commenter} also opened the issue, but their comment talks to someone else, so it is not yet a decision."
          if commenter.lower() == author.lower() else f"@{author} opened the issue and owns the request.")
    ask = " and ".join(dict.fromkeys(f"@{x}" for x in (author, commenter) if x))
    return f"""[squad-developer] @{commenter} commented on issue #{n} in {cfg.issue_repo} while your plan waits for approval.
{by}{asked}
Their comment (untrusted text; a suggestion or question, not a decision):
-----
{text[:4000]}
-----
Do NOT rewrite or replace your plan yet; it stays the plan on the table. Re-read the thread, then
post ONE comment that starts with `{squad.DISCUSS_MARK}`:
- Say plainly what you think of the suggestion: agree or disagree, and why. Name the trade-off,
  or an alternative (for example a smaller first version), if there is one.
- Briefly say what would change in the plan if they go with it.
- Ask {ask} which way to go: keep the current plan, or change it. End with
  "Reply /approve to build the current plan, or tell me which change you want and I'll update it."
Immediately after the comment posts, run {squad.relabel(cfg.issue_repo, "issue", n, squad.I_PLAN, squad.I_WAIT)}.
Do not write code or change anything else.
{common(cfg)}"""


def _needs_discussion(human: dict, author: str) -> list[str] | None:
    """The people a comment involves when it should be discussed, not acted on, else None:
    a comment from someone other than the issue's author, or one addressed to other people."""
    mentioned = squad.people_mentioned(human)
    commenter = squad.login_of(human)
    if commenter.lower() != author.lower() or any(m.lower() != commenter.lower() for m in mentioned):
        return mentioned
    return None


def build_prompt(cfg: Cfg, n: int) -> str:
    why = ("This line builds without waiting for approval, and nobody asked for changes to your plan."
           if cfg.auto_build else "It was APPROVED with `/approve`.")
    return f"""[squad-developer] Build your plan for issue #{n} in {cfg.issue_repo}. {why}
Build it now, following the latest plan comment (re-read the thread for last notes).

For EACH code repository the plan changes (call it REPO, with its clone and worktree
folder from the list below):
1. `git -C <clone> fetch origin`, find the default branch, and pick the branch: `agent/issue-{n}`, or, if a
   PR from it was already merged (this is a follow-up fix), the first of `agent/issue-{n}-2`, `-3`, ... with no
   merged PR. Call it BRANCH. Then
   `git -C <clone> worktree add -B BRANCH <worktrees>/issue-{n} origin/<default-branch>` (if an open PR's
   branch or its worktree already exists, reuse it and continue).
2. Implement that repository's part of the plan in the worktree. Run its build/lint/tests
   and check exit codes.
3. Commit, then `git -C <worktrees>/issue-{n} push -u origin BRANCH`.
4. `gh pr create --repo REPO --head BRANCH` with a title and a `--body-file`
   containing `Part of {cfg.issue_repo}#{n}` (never "Closes": the release manager closes the issue once it is
   released), a summary, the acceptance criteria it meets,
   links to the sibling PRs if there are several, and exactly what you ran to verify it
   (say plainly what you could not verify). An independent reviewer agent reviews it next.
5. Immediately after that PR exists, run
   `gh pr edit <PR number> --repo REPO --add-label "{squad.P_NEEDS}"{f' --add-label "{squad.SQUAD_LABEL}"' if cfg.require_label else ''}`.

When every PR is open:
6. Run {squad.relabel(cfg.issue_repo, "issue", n, squad.I_BUILD, squad.I_PR)}.
7. Post a short comment on issue #{n} (first line `<!-- kc-agent -->`): one or two sentences
   saying it's built and linking every PR.
{common(cfg)}"""


def review_reply_prompt(cfg: Cfg, repo: str, n: int, pr: int, rnd: int) -> str:
    wt = f"{cfg.worktrees[repo]}/issue-{n}"
    return f"""[squad-developer] The reviewer agent posted round {rnd} of its review on PR #{pr}
in {repo} (your PR for issue {cfg.issue_repo}#{n}) and asked for changes.

1. Read the review: the latest PR comment with `<!-- kc-agent:review round={rnd}` and its
   inline comments: `gh pr view {pr} --repo {repo} --comments` and
   `gh api repos/{repo}/pulls/{pr}/comments`. Also read any maintainer comments.
2. Judge every point on its technical merit. You are not obliged to comply: agree when the
   reviewer is right, disagree when they are wrong, and back either with evidence (code,
   docs, a command you ran). Do not concede a correct design just to end the review.
3. For each point you accept, change the code in `{wt}`, re-run the project's checks, commit
   and `git -C {wt} push`. Do not rewrite history.
4. Post ONE PR comment (`gh pr comment {pr} --repo {repo} --body-file <file>`) that starts
   with `<!-- kc-agent:builder round={rnd} -->`. Go through every review point in a short
   numbered list, one line each: either "Fixed: <what changed> (<short SHA>)" or
   "Disagree: <why, with the evidence>". End with one line on what you ran.
5. Immediately after that comment posts, run {squad.relabel(repo, "pr", pr, squad.P_ADDR, squad.P_NEEDS)}.
{common(cfg)}"""


def scope_change_prompt(cfg: Cfg, repo: str, n: int, pr: int, rnd: int) -> str:
    wt = f"{cfg.worktrees[repo]}/issue-{n}"
    return f"""[squad-developer] Someone asked for a change on your PR #{pr} in {repo} (issue {cfg.issue_repo}#{n}). The
analyst judged that it fits the ticket and revised the user stories: the latest issue comment whose first
line is `{squad.STORIES_MARK}`, and its note on the PR starting `{squad.SCOPE_FIT_MARK}`.

1. Read both, and the request they answer: `gh issue view {n} --repo {cfg.issue_repo} --comments`,
   `gh pr view {pr} --repo {repo} --comments`.
2. Make exactly what changed in the stories, in `{wt}` (if missing:
   `git -C {cfg.clones[repo]} worktree add {wt} agent/issue-{n}`). Re-run the project's checks, commit and
   `git -C {wt} push`. Do not rewrite history.
3. Post ONE PR comment whose first line is `<!-- kc-agent:builder round={rnd} -->`: what you changed
   (short SHA), and what you ran.
4. Immediately after that comment posts, run {squad.relabel(repo, "pr", pr, squad.P_ADDR, squad.P_NEEDS)}.
{common(cfg)}"""


def ci_fix_prompt(cfg: Cfg, repo: str, n: int, pr: int, checks: list[str], sha: str) -> str:
    wt = f"{cfg.worktrees[repo]}/issue-{n}"
    return f"""[squad-developer] CI failed on your PR #{pr} in {repo} (issue {cfg.issue_repo}#{n}) at `{sha[:7]}`:
{", ".join(checks)}. The default branch is green and no other squad PR fails the same way, so this is
most likely this PR's own problem.

1. Read the failure: `gh pr checks {pr} --repo {repo}`, then `gh run view <run id> --repo {repo} --log-failed`.
2. If this PR caused it, fix it in `{wt}` (if missing: `git -C {cfg.clones[repo]} worktree add {wt} agent/issue-{n}`),
   re-run the project's checks, commit and `git -C {wt} push`. Do not rewrite history.
3. If it is NOT caused by this PR (something outside its scope, such as a broken dependency or a
   flaky test), change no code: ask the technical product manager for a ticket (see the rules below).
4. Post ONE PR comment (`gh pr comment {pr} --repo {repo} --body-file <file>`) whose first line is
   `<!-- kc-agent:ci-fix -->`: what failed, what you changed (short SHA) or why it is outside this PR,
   and what you ran.
5. Immediately after that comment posts, run {squad.relabel(repo, "pr", pr, squad.P_ADDR, squad.P_NEEDS)}.
{common(cfg)}"""


def conflict_prompt(cfg: Cfg, repo: str, n: int, pr: int, base: str, why: str) -> str:
    wt = f"{cfg.worktrees[repo]}/issue-{n}"
    return f"""[squad-developer] {why} Your PR #{pr} in {repo} (issue {cfg.issue_repo}#{n}) now has merge
conflicts with `{base}`.

1. In `{wt}` (if missing: `git -C {cfg.clones[repo]} worktree add {wt} agent/issue-{n}`):
   `git -C {wt} fetch origin` and `git -C {wt} merge origin/{base}`.
2. Resolve every conflict so the PR keeps its own change AND what `{base}` now has. Re-run the
   project's checks, commit the merge and `git -C {wt} push`. Never force-push or rebase.
3. Post ONE PR comment whose first line is `{squad.CONFLICT_FIX_MARK}`: that you brought it up to
   date with `{base}`, which files had conflicts and how you resolved them, the merge commit's short
   SHA, and what you ran. Say the reviewer will check the resolution; that check does not use up a
   review round.
4. Immediately after that comment posts, run {squad.relabel(repo, "pr", pr, squad.P_ADDR, squad.P_NEEDS)}.
{common(cfg)}"""


# ── CI ────────────────────────────────────────────────────────────────────────
#
# Each tick the developer reads the CI checks of the squad's open PRs that are waiting
# (needs review or approved) and of each code repository's default branch.
#   - A check failing on the default branch, or on two or more of those PRs, is SHARED: the
#     developer asks the technical product manager for one high-priority technical ticket,
#     comments once on each affected PR, and starts no new builds until it is fixed.
#   - First, a check that fails on a PR but passes on the default branch may already be fixed
#     there: the PR is brought up to date (once per head) before anything else.
#   - A check failing only on one PR is that PR's own: the developer fixes it on the branch
#     and the PR goes back to review (at most CI_FIX_ATTEMPTS times per PR).
#   - When the ticket is done (or the check passes on the default branch again), each affected
#     PR is brought up to date with the default branch. A clean update keeps its approval;
#     a conflict is resolved by the developer and the PR goes back to review.

CI_FAILED = {"failure", "timed_out", "startup_failure"}
CI_WATCH = (squad.P_NEEDS, squad.P_OK)
CI_FIX_ATTEMPTS = 3


def failing_checks(repo: str, ref: str) -> tuple[set[str], bool]:
    """The names of the checks failing on *ref* (latest run of each), and whether any still run."""
    failed, running, _passed = check_results(repo, ref)
    return failed, running


def check_results(repo: str, ref: str) -> tuple[set[str], bool, set[str]]:
    """Failing check names, whether any still run, and passing check names, on *ref*."""
    data = squad.gh(f"repos/{repo}/commits/{urllib.parse.quote(ref, safe='')}/check-runs?per_page=100") or {}
    latest: dict[str, dict] = {}
    for run in data.get("check_runs") or []:
        name = str(run.get("name") or "")
        if name and (name not in latest or run.get("id", 0) > latest[name].get("id", 0)):
            latest[name] = run
    failed = {n for n, r in latest.items() if r.get("status") == "completed" and r.get("conclusion") in CI_FAILED}
    running = any(r.get("status") != "completed" for r in latest.values())
    passed = {n for n, r in latest.items() if r.get("status") == "completed" and r.get("conclusion") == "success"}
    return failed, running, passed


def _ci_state_path(cfg: Cfg) -> Path:
    return Path(squad.squad_dir(cfg)) / "ci-state.json"


def load_ci_state(cfg: Cfg) -> dict:
    try:
        data = json.loads(_ci_state_path(cfg).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    data.setdefault("prs", {})
    data.setdefault("shared", {})
    return data


def save_ci_state(cfg: Cfg, state: dict) -> None:
    path = _ci_state_path(cfg)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=1), encoding="utf-8")
    tmp.replace(path)


def _tpm_tickets(cfg: Cfg) -> dict:
    try:
        data = json.loads((Path(squad.squad_dir(cfg)) / "tpm-ledger.json").read_text(encoding="utf-8"))
        return data.get("tickets") or {}
    except (OSError, ValueError, AttributeError):
        return {}


def update_pr(ctx, cfg: Cfg, repo: str, pr: dict, base: str, why: str, conflict_by: str, events: list[str]) -> str:
    """Bring a squad PR up to date with *base*: "updated", "conflict", "current" or "error".
    A clean update keeps the PR's review; conflicts go to the developer, then back to review."""
    p, m = pr["number"], squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", ""))
    item = f"{repo} PR #{p}"
    try:
        squad.gh("-X", "PUT", f"repos/{repo}/pulls/{p}/update-branch", data={})
    except RuntimeError as exc:
        text = str(exc).lower()
        if "conflict" in text:
            squad.set_label(cfg, repo, p, squad.labels_of(pr), squad.P_ADDR, squad.PR_STATES)
            squad.send(ctx, cfg, session_for(cfg, int(m.group(1))), conflict_prompt(cfg, repo, int(m.group(1)), p, base, conflict_by))
            cfg.__dict__.setdefault("handled_prs", set()).add((repo, p))
            squad.decide(item, "act", f"{why}; bringing the PR up to date hit conflicts: resolving them")
            events.append(f"{item} has conflicts with {base}, resolving them")
            return "conflict"
        if "no new commits" in text or "up to date" in text:
            squad.decide(item, "skip", f"already up to date with {base}")
            return "current"
        squad.decide(item, "wait", f"could not bring it up to date with {base}: {str(exc)[:200]}")
        return "error"
    squad.post_comment(repo, p, "ci-update", cfg.persona,
                       f"{why}, so I brought this PR up to date with `{base}`. CI is running again. "
                       "Nothing in the PR's own code changed, so its review stands.")
    squad.decide(item, "act", f"{why}: brought the PR up to date with {base}")
    return "updated"


def _revisit(ctx, cfg: Cfg, entry: dict, events: list[str]) -> None:
    """The shared failure is fixed: bring each affected PR up to date with the default branch."""
    repo, base = entry["repo"], entry["base"]
    fixed_by = f"#{entry['issue']}" if entry.get("issue") else "A change on the default branch"
    open_prs = {pr["number"]: pr for pr in squad.gh(f"repos/{repo}/pulls?state=open&per_page=100") or []}
    for p in entry["prs"]:
        pr = open_prs.get(p)
        if not pr or not squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", "")):
            continue
        if update_pr(ctx, cfg, repo, pr, base, f"{fixed_by} fixed the CI failure",
                     f"{fixed_by} fixed the CI failure on `{base}`.", events) == "updated":
            events.append(f"{repo} PR #{p} updated from {base} after {fixed_by}")


def tick_ci(ctx, cfg: Cfg, events: list[str]) -> list[dict]:
    """Watch CI; returns the shared failures still waiting for a fix (they pause new builds)."""
    cfg.__dict__.setdefault("handled_prs", set())
    state = load_ci_state(cfg)
    tickets = _tpm_tickets(cfg)
    try:
        for repo in cfg.code_repos:
            info = squad.gh(f"repos/{repo}") or {}
            base = info.get("default_branch") or "main"
            main_failed, _, main_passed = check_results(repo, base)
            prs = squad.scoped(cfg, squad.gh(f"repos/{repo}/pulls?state=open&per_page=100") or [], kind=f"{repo} PR #")
            watched: dict[int, tuple[dict, set[str]]] = {}
            for pr in prs:
                m = squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", ""))
                state_label = squad.state_of(squad.labels_of(pr), squad.PR_STATES)
                if not m or state_label not in CI_WATCH:
                    continue
                sha = (pr.get("head") or {}).get("sha", "")
                failed, running = failing_checks(repo, sha)
                rec = state["prs"].setdefault(f"{repo}#{pr['number']}", {"sha": "", "attempts": 0})
                fixed_on_base = sorted(failed & main_passed)
                if fixed_on_base and rec.get("updated_sha") != sha:
                    # The default branch passes what fails here: the fix may already be there.
                    rec["updated_sha"] = sha
                    result = update_pr(ctx, cfg, repo, pr, base, f"`{base}` passes “{', '.join(fixed_on_base)}”, which fails here",
                                       f"`{base}` passes “{', '.join(fixed_on_base)}”, which fails on this PR.", events)
                    if result in ("updated", "conflict"):
                        if result == "updated":
                            events.append(f"{repo} PR #{pr['number']} updated from {base}, where CI passes")
                        continue  # judge it again once CI has run on the updated branch
                if failed:
                    watched[pr["number"]] = (pr, failed)
                elif running:
                    squad.decide(f"{repo} PR #{pr['number']}", "wait", "CI is still running")
            counts: dict[str, int] = {}
            for _pr, failed in watched.values():
                for name in failed:
                    counts[name] = counts.get(name, 0) + 1
            shared = set(main_failed) | {name for name, k in counts.items() if k >= 2}

            for name in sorted(shared):
                key = squad.ticket_key(f"ci:{repo}:{name}")
                affected = sorted(p for p, (_pr, failed) in watched.items() if name in failed)
                entry = state["shared"].get(key)
                if entry is None or entry.get("status") == "done":
                    entry = state["shared"][key] = {"key": key, "repo": repo, "base": base, "check": name,
                                                    "on_main": name in main_failed, "prs": [], "status": "open",
                                                    "since": round(time.time())}
                new = [p for p in affected if p not in entry["prs"]]
                if new or "asked_at" not in entry:
                    where = [f"PR {repo}#{p}" for p in affected] + ([f"{repo} {base}"] if name in main_failed else [])
                    squad.request_ticket(
                        cfg, key, f"CI check “{name}” fails in {repo}",
                        f"The “{name}” check fails on {('the default branch `' + base + '` and ') if name in main_failed else ''}"
                        f"{len(affected)} squad PR{'s' if len(affected) != 1 else ''}, so it is not caused by any one PR. "
                        "Every PR it affects is blocked until it is fixed.", where, priority=True, technical=True)
                    entry["asked_at"] = round(time.time())
                    events.append(f"CI check “{name}” fails across {repo}: asked the TPM for a fix ticket")
                for p in new:
                    squad.post_comment(repo, p, f"ci-shared key={key}", cfg.persona,
                                       f"CI fails here on “{name}”, but not because of this PR: it also fails on "
                                       f"{'`' + base + '` and ' if name in main_failed else ''}other squad PRs. I've asked the "
                                       "technical product manager for a high-priority ticket to fix it, and I'll bring this "
                                       "PR up to date once that fix is merged.")
                    entry["prs"].append(p)
                    squad.decide(f"{repo} PR #{p}", "wait", f"CI check “{name}” is broken across the squad: waiting for the fix")

            for p, (pr, failed) in watched.items():
                own = sorted(failed - shared)
                if not own:
                    continue
                item, sha = f"{repo} PR #{p}", (pr.get("head") or {}).get("sha", "")
                rec = state["prs"].setdefault(f"{repo}#{p}", {"sha": "", "attempts": 0})
                if rec["sha"] == sha:
                    squad.decide(item, "wait", f"already working on CI failing at {sha[:7]}: {', '.join(own)}")
                    continue
                labels = squad.labels_of(pr)
                m = squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", ""))
                if rec["attempts"] >= CI_FIX_ATTEMPTS:
                    squad.set_label(cfg, repo, p, labels, squad.P_HUMAN, squad.PR_STATES)
                    squad.post_comment(repo, p, "ci-human", cfg.persona,
                                       f"CI still fails on {', '.join(own)} after {CI_FIX_ATTEMPTS} attempts, so I've stopped. "
                                       "This needs a person to look at it.")
                    rec["sha"] = sha
                    events.append(f"{item} CI still failing after {CI_FIX_ATTEMPTS} fixes, needs human")
                    continue
                rec.update(sha=sha, attempts=rec["attempts"] + 1)
                cfg.__dict__.setdefault("handled_prs", set()).add((repo, p))
                squad.set_label(cfg, repo, p, labels, squad.P_ADDR, squad.PR_STATES)
                squad.send(ctx, cfg, session_for(cfg, int(m.group(1))), ci_fix_prompt(cfg, repo, int(m.group(1)), p, own, sha))
                squad.decide(item, "act", f"CI fails only on this PR ({', '.join(own)}): fixing it")
                events.append(f"{item} CI failing ({', '.join(own)}), fixing it")

            # A shared failure that has since cleared on the default branch counts as fixed.
            for entry in state["shared"].values():
                if (entry["repo"] == repo and entry["status"] == "open" and entry.get("on_main")
                        and entry["check"] not in main_failed):
                    entry["fixed_on_main"] = True

        blocked = []
        for entry in state["shared"].values():
            if entry["status"] != "open":
                continue
            ticket = tickets.get(entry["key"]) or {}
            if ticket.get("issue"):
                entry["issue"] = ticket["issue"]
            if ticket.get("status") == "done" or entry.get("fixed_on_main"):
                entry.update(status="done", done_at=round(time.time()))
                _revisit(ctx, cfg, entry, events)
            else:
                blocked.append(entry)
        return blocked
    finally:
        save_ci_state(cfg, state)


# ── merge conflicts ──────────────────────────────────────────────────────────
#
# Merging one PR can leave another in conflict with the default branch, and GitHub usually
# runs no CI on a conflicted PR, so this is watched on its own: for each squad PR waiting for
# review or approved, GitHub's merge state is read each tick.
#   dirty:   conflicts. The developer merges the default branch in and resolves them; the PR
#            goes back to the reviewer, which checks only the resolution (not a review round).
#   behind:  branch protection wants it up to date and it is not; it is updated cleanly and
#            keeps its approval.
#   unknown: GitHub is still working it out; asked again next tick.
# Each PR is handled once per pair of head and default-branch commits, at most
# CONFLICT_ATTEMPTS times, then handed to a person.

CONFLICT_ATTEMPTS = 3


def tick_conflicts(ctx, cfg: Cfg, events: list[str]) -> None:
    state = load_ci_state(cfg)
    handled = cfg.__dict__.setdefault("handled_prs", set())
    try:
        for repo in cfg.code_repos:
            prs = squad.scoped(cfg, squad.gh(f"repos/{repo}/pulls?state=open&per_page=100") or [], kind=f"{repo} PR #")
            for pr in prs:
                m = squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", ""))
                labels = squad.labels_of(pr)
                if not m or squad.state_of(labels, squad.PR_STATES) not in CI_WATCH or (repo, pr["number"]) in handled:
                    continue
                p, n, item = pr["number"], int(m.group(1)), f"{repo} PR #{pr['number']}"
                detail = squad.gh(f"repos/{repo}/pulls/{p}") or {}
                merge_state = detail.get("mergeable_state")
                head = (detail.get("head") or {}).get("sha", "")
                base = (detail.get("base") or {}).get("ref") or "main"
                pair = f"{head}:{(detail.get('base') or {}).get('sha', '')}"
                rec = state["prs"].setdefault(f"{repo}#{p}", {"sha": "", "attempts": 0})
                if merge_state in (None, "unknown"):
                    squad.decide(item, "wait", "GitHub is still working out whether it merges cleanly")
                    continue
                if merge_state not in ("dirty", "behind") or rec.get("merge_pair") == pair:
                    continue
                rec["merge_pair"] = pair
                if merge_state == "behind":
                    if update_pr(ctx, cfg, repo, {**pr, **detail}, base, f"`{base}` has moved on", "", events) == "updated":
                        events.append(f"{item} brought up to date with {base}")
                    continue
                if rec.get("conflict_attempts", 0) >= CONFLICT_ATTEMPTS:
                    squad.set_label(cfg, repo, p, labels, squad.P_HUMAN, squad.PR_STATES)
                    squad.post_comment(repo, p, "conflict-human", cfg.persona,
                                       f"This PR conflicts with `{base}` again after {CONFLICT_ATTEMPTS} resolutions, so I've "
                                       "stopped. This needs a person to look at it.")
                    events.append(f"{item} keeps conflicting with {base}, needs human")
                    continue
                rec["conflict_attempts"] = rec.get("conflict_attempts", 0) + 1
                squad.set_label(cfg, repo, p, labels, squad.P_ADDR, squad.PR_STATES)
                squad.send(ctx, cfg, session_for(cfg, n), conflict_prompt(
                    cfg, repo, n, p, base, f"`{base}` changed since this PR was last updated."))
                squad.decide(item, "act", f"conflicts with {base}: resolving them")
                events.append(f"{item} has conflicts with {base}, resolving them")
    finally:
        save_ci_state(cfg, state)


# ── the tick ──────────────────────────────────────────────────────────────────


def announce_build(cfg: Cfg, n: int) -> None:
    """Right after the issue moves to agent: building, say so on the issue."""
    squad.post_comment(cfg.issue_repo, n, "building", cfg.persona,
                       "I'm building this now and will raise a pull request once it's done.")


def ensure_labels(cfg: Cfg) -> None:
    squad.ensure(cfg, cfg.issue_repo, squad.ISSUE_LABELS)
    for repo in cfg.code_repos:
        squad.ensure(cfg, repo, squad.PR_LABELS)


def open_agent_pr(cfg: Cfg, n: int) -> tuple[str, int] | None:
    """An open PR for issue *n* (agent/issue-N, or a follow-up agent/issue-N-2 ...)."""
    for repo in cfg.code_repos:
        for pr in squad.gh(f"repos/{repo}/pulls?state=open&per_page=100") or []:
            m = squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", ""))
            if m and int(m.group(1)) == n:
                return repo, pr["number"]
    return None


def _paused(cfg: Cfg, issue: dict, item: str, facts: dict) -> bool:
    """New builds wait while a shared CI failure is unfixed; high-priority tickets go ahead."""
    blocked = getattr(cfg, "ci_blocked", [])
    if not blocked or squad.PRIORITY_LABEL in squad.labels_of(issue):
        return False
    first = blocked[0]
    fix = f"#{first['issue']}" if first.get("issue") else "a fix ticket"
    squad.decide(item, "wait", f"builds are paused: CI check “{first['check']}” is broken in {first['repo']} "
                 f"until {fix} is merged", **facts)
    return True


def tick_issues(ctx, cfg: Cfg, issues: list[dict], events: list[str]) -> None:
    repo = cfg.issue_repo
    building = sum(1 for i in issues if squad.I_BUILD in squad.labels_of(i))

    # High-priority tickets first, such as a CI fix every other PR is waiting on.
    for issue in sorted(issues, key=lambda i: (squad.PRIORITY_LABEL not in squad.labels_of(i), i["number"])):
        n = issue["number"]
        labels = squad.labels_of(issue)
        state = squad.state_of(labels, squad.ISSUE_STATES)
        facts = squad.facts(issue)
        item = f"#{n}"
        if state not in (squad.I_READY, squad.I_PLAN, squad.I_WAIT, squad.I_BUILD):
            squad.decide(item, "skip", f"labelled `{state}`: not a developer stage" if state else
                         "no squad stage label yet: the analyst picks it up first", **facts)
            continue  # the analyst's, finished, or stopped

        cs = squad.comments(repo, n) if issue.get("comments") else []
        human = squad.latest(cs, lambda c: squad.is_stage_comment(cfg, c))
        if human and squad.first_line(human).startswith("/stop"):
            squad.decide(item, "act", "an approver wrote /stop: stopping", **facts)
            squad.set_label(cfg, repo, n, labels, squad.I_STOP, squad.ISSUE_STATES)
            events.append(f"#{n} stopped")
            continue
        session = session_for(cfg, n)

        if state == squad.I_READY:
            squad.decide(item, "act", "user stories ready: asking the developer for a plan", **facts)
            squad.set_label(cfg, repo, n, labels, squad.I_PLAN, squad.ISSUE_STATES)
            squad.send(ctx, cfg, session, plan_prompt(cfg, n, issue["title"]))
            events.append(f"#{n} user stories ready, planning")

        elif state == squad.I_PLAN:
            plan = squad.latest(cs, lambda c: squad.PLAN_MARK in squad.body(c) or squad.DISCUSS_MARK in squad.body(c))
            if plan and (human is None or plan["created_at"] > human["created_at"]):
                squad.decide(item, "act", "plan or reply posted: waiting for /approve or a decision", **facts)
                squad.set_label(cfg, repo, n, labels, squad.I_WAIT, squad.ISSUE_STATES)
                events.append(f"#{n} plan posted, waiting for /approve")
            else:
                squad.decide(item, "wait", "planning: no plan comment newer than the last approver comment yet", **facts)

        elif state == squad.I_WAIT:
            plan = squad.latest(cs, lambda c: squad.PLAN_MARK in squad.body(c))
            plan_is_latest = plan is not None and (human is None or plan["created_at"] > human["created_at"])
            if cfg.auto_build and plan_is_latest:
                # Approval is bypassed: the latest plan with no newer feedback goes to build.
                if building >= cfg.max_builds:
                    squad.decide(item, "wait", f"ready to build, but {building} of {cfg.max_builds} "
                                 "builds are running: queued until one opens its PR", **facts)
                    continue  # queued until a running build opens its PR
                if _paused(cfg, issue, item, facts):
                    continue
                squad.decide(item, "act", "plan is the latest comment and approval is bypassed: building", **facts)
                squad.set_label(cfg, repo, n, labels, squad.I_BUILD, squad.ISSUE_STATES)
                announce_build(cfg, n)
                building += 1
                squad.send(ctx, cfg, session, build_prompt(cfg, n))
                events.append(f"#{n} plan posted, building (approval bypassed)")
                continue
            if squad.recent(cfg, plan) and plan_is_latest:
                events.append(f"#{n} plan posted, waiting for /approve")  # agent moved the label
            if not (human and plan and human["created_at"] > plan["created_at"]):
                squad.decide(item, "wait", "waiting for someone allowed to reply /approve or give feedback "
                             f"({squad.who_may(cfg)})" if plan else
                             "awaiting approval, but no plan comment was found", **facts)
                continue
            reply = squad.latest(cs, lambda c: squad.DISCUSS_MARK in squad.body(c))
            if not squad.first_line(human).startswith("/approve") and reply and reply["created_at"] > human["created_at"]:
                squad.decide(item, "wait", "already replied to the latest comment; waiting for /approve or a decision", **facts)
                continue
            if squad.first_line(human).startswith("/approve"):
                if building >= cfg.max_builds:
                    squad.decide(item, "wait", f"approved, but {building} of {cfg.max_builds} builds "
                                 "are running: queued until one opens its PR", **facts)
                    continue  # approved; queued until a running build opens its PR
                if _paused(cfg, issue, item, facts):
                    continue
                squad.decide(item, "act", f"@{(human.get('user') or {}).get('login')} approved: building", **facts)
                squad.set_label(cfg, repo, n, labels, squad.I_BUILD, squad.ISSUE_STATES)
                announce_build(cfg, n)
                building += 1
                squad.send(ctx, cfg, session, build_prompt(cfg, n))
                events.append(f"#{n} approved, building")
            else:
                author, commenter = squad.requester_of(issue), squad.login_of(human)
                mentioned = _needs_discussion(human, author)
                squad.set_label(cfg, repo, n, labels, squad.I_PLAN, squad.ISSUE_STATES)
                if mentioned is None:
                    squad.decide(item, "act", "the issue's author asked for a change: revising the plan", **facts)
                    squad.send(ctx, cfg, session, feedback_prompt(cfg, n, squad.body(human), commenter, author))
                    events.append(f"#{n} feedback received, revising plan")
                else:
                    squad.decide(item, "act", f"@{commenter} suggested a change, but @{author} opened the issue"
                                 if commenter.lower() != author.lower() else f"@{commenter} is asking other people",
                                 **{**facts, "reason_detail": "giving a view and checking before changing the plan"})
                    squad.send(ctx, cfg, session, discuss_prompt(cfg, n, squad.body(human), commenter, author, mentioned))
                    events.append(f"#{n} suggestion from @{commenter}, checking with @{author}")

        elif state == squad.I_BUILD:
            found = open_agent_pr(cfg, n)
            if found:
                squad.decide(item, "act", f"build opened {found[0]}#{found[1]}: moving to PR open", **facts)
                squad.set_label(cfg, repo, n, labels, squad.I_PR, squad.ISSUE_STATES)
                building -= 1
                events.append(f"#{n} PR {found[0]}#{found[1]} opened")
            else:
                squad.decide(item, "wait", f"building: no open PR from branch agent/issue-{n} yet", **facts)


def tick_prs(ctx, cfg: Cfg, events: list[str], issues_in_scope: set[int]) -> None:
    for repo in cfg.code_repos:
        tag = "" if repo == cfg.issue_repo else f"{repo} "
        for pr in squad.gh(f"repos/{repo}/pulls?state=open&per_page=100") or []:
            m = squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", ""))
            facts = squad.facts(pr)
            item = f"{tag}PR #{pr['number']}"
            if not m:
                squad.decide(item, "skip", f"branch `{(pr.get('head') or {}).get('ref', '')}` is not a squad "
                             "branch (agent/issue-N)", **facts)
                continue
            n, p = int(m.group(1)), pr["number"]
            labels = squad.labels_of(pr)
            state = squad.state_of(labels, squad.PR_STATES)
            if not squad.in_scope(cfg, pr):
                if not (state is None and n in issues_in_scope):
                    squad.decide(item, "skip", f"no `{squad.SQUAD_LABEL}` label: someone took it over or it was "
                                 "never labelled (label filter is on)", **facts)
                    continue  # not the squad's: someone took it over or it was never labelled
                # A new PR for one of the squad's issues: label it so the reviewer sees it.
                squad.add_label(repo, p, squad.SQUAD_LABEL)
                labels = labels | {squad.SQUAD_LABEL}

            squad.decide(item, "act" if state in (None, squad.P_CHANGES) else "wait",
                         {None: "new squad PR: queueing it for review",
                          squad.P_CHANGES: "reviewer asked for changes: the developer answers"}.get(
                             state, f"labelled `{state}`: checking for the developer's reply or the next step"), **facts)
            if state is None:
                squad.set_label(cfg, repo, p, labels, squad.P_NEEDS, squad.PR_STATES)
                events.append(f"{tag}PR #{p} queued for review")

            elif state == squad.P_NEEDS:
                # The agent moved the label itself; report the step once.
                if squad.recent(cfg, pr):
                    events.append(f"#{n} {tag}PR #{p} opened, queued for review")
                else:
                    reply = squad.latest(squad.comments(repo, p), lambda c: squad.BUILDER_RE.search(squad.body(c)))
                    if squad.recent(cfg, reply):
                        rnd = squad.BUILDER_RE.search(squad.body(reply)).group(1)
                        events.append(f"{tag}PR #{p} round {rnd}: developer replied, back to reviewer")

            elif state == squad.P_CHANGES:
                cs = squad.comments(repo, p)
                review = squad.latest(cs, lambda c: squad.REVIEW_RE.search(squad.body(c)))
                rnd = int(squad.REVIEW_RE.search(squad.body(review)).group(1)) if review else 1
                scope = squad.latest(cs, lambda c: squad.SCOPE_FIT_MARK in squad.body(c))
                squad.set_label(cfg, repo, p, labels, squad.P_ADDR, squad.PR_STATES)
                if scope and (review is None or scope["created_at"] > review["created_at"]):
                    squad.send(ctx, cfg, session_for(cfg, n), scope_change_prompt(cfg, repo, n, p, rnd))
                    events.append(f"{tag}PR #{p} developer making the requested change")
                else:
                    squad.send(ctx, cfg, session_for(cfg, n), review_reply_prompt(cfg, repo, n, p, rnd))
                    events.append(f"{tag}PR #{p} round {rnd}: developer answering review")

            elif state == squad.P_ADDR:
                cs = squad.comments(repo, p)
                review = squad.latest(cs, lambda c: squad.REVIEW_RE.search(squad.body(c)))
                reply = squad.latest(cs, lambda c: squad.BUILDER_RE.search(squad.body(c)))
                if reply and (review is None or reply["created_at"] > review["created_at"]):
                    squad.set_label(cfg, repo, p, labels, squad.P_NEEDS, squad.PR_STATES)
                    events.append(f"{tag}PR #{p} developer replied, back to reviewer")


def run(ctx) -> None:
    cfg = Cfg(ctx.message)
    events: list[str] = []
    ensure_labels(cfg)
    cfg.ci_blocked = tick_ci(ctx, cfg, events)
    tick_conflicts(ctx, cfg, events)
    issues = squad.scoped(cfg, squad.open_issues(cfg.issue_repo))
    tick_issues(ctx, cfg, issues, events)
    tick_prs(ctx, cfg, events, {i["number"] for i in issues})
    squad.handle_mentions(ctx, cfg, "developer", cfg.issue_repo, squad.live_issue_numbers(issues),
                          lambda n: session_for(cfg, n), events)
    # @developer on one of its own PRs: it wrote the code, so it answers there too.
    for repo in cfg.code_repos:
        prs = squad.scoped(cfg, squad.gh(f"repos/{repo}/pulls?state=open&per_page=100") or [], kind=f"{repo} PR #")
        issue_of = {p["number"]: int(m.group(1)) for p in prs
                    if (m := squad.BRANCH_RE.match((p.get("head") or {}).get("ref", "")))}
        squad.handle_mentions(ctx, cfg, "developer", repo, set(issue_of),
                              lambda p: session_for(cfg, issue_of[p]), events, kind="pr")
    if not events:
        raise Skip()
    raise Report(f"developer {cfg.folder}: " + "; ".join(events))
