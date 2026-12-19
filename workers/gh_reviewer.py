"""Reviewer poller: an independent agent reviews the developer's PRs.

A Kiro Crew script cron (no model turn), third in an assembly line after
gh_analyst.py and gh_developer.py. Its part of the job message is JSON:

  {"issue_repo": "owner/tracker", "code_repos": ["owner/api", "owner/web"],
   "name": "Vega", "access": "owners", "allowlist": [], "max_rounds": 3, "agent": "",
   "model": "", "workspace": "/abs/path", "folder": "My line",
   "steering": "", "guardrails": ["..."]}

The reviewer agent sets its verdict label right after posting its summary; each tick
re-checks the verdict and moves the label if the agent missed it.

It works on open PRs in every code repo whose head branch is agent/issue-<n>:
  agent: needs-review   -> agent: under-review       review prompt sent to the PR's reviewer session
  agent: under-review   -> agent: approved           verdict=approve
                        -> agent: changes-requested  verdict=changes, rounds left (developer answers)
                        -> agent: needs-human        verdict=human, or changes on the last round
  any                   -> agent: needs-human        on `/stop` from an approver on the PR
  agent: approved       -> merged                    when "auto_merge" is true (human merge gate bypassed);
                        -> agent: needs-human        if branch protection (or a conflict) blocks it;
                                                     the reviewer comments why. No admin override.

The reviewer has its own session per PR, `<code-repo-name>-pr-<n>-review`, so it never
sees the developer's context. It keeps that session across rounds, so it remembers its
earlier points. To re-run a stuck review, set the PR label back to `agent: needs-review`.

`@reviewer` in an approver's comment on one of these PRs gets an answer-only reply in
that PR's reviewer session; it never changes the verdict or the label.
"""

from __future__ import annotations

import importlib.util
import re
import urllib.parse
from pathlib import Path

from kiro_crew.cron_script import Report, Skip


def _load_common():
    spec = importlib.util.spec_from_file_location("_delivery_squad_common", Path(__file__).resolve().parent / "squad_common.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


squad = _load_common()
VERDICT_RE = re.compile(r"<!-- kc-agent:review round=(\d+) verdict=(approve|changes|human) -->")


class Cfg(squad.Cfg):
    role = "Reviewer"
    default_name = "Reviewer"

    def __init__(self, raw: str):
        super().__init__(raw)
        self.max_rounds = max(1, int(self.raw.get("max_rounds", 3)))
        # Bypass the human merge gate: merge each PR the reviewer approves.
        self.auto_merge = self.raw.get("auto_merge") is True


def verdict_event(tag: str, p: int, rnd: int, state: str) -> str:
    if rnd == 0:
        return {squad.P_OK: f"{tag}PR #{p} conflict resolution checked, approved again",
                squad.P_CHANGES: f"{tag}PR #{p} conflict resolution needs changes"}.get(
                    state, f"{tag}PR #{p} conflict resolution: needs human")
    if state == squad.P_OK:
        return f"{tag}PR #{p} approved by reviewer (round {rnd}), ready to merge"
    if state == squad.P_CHANGES:
        return f"{tag}PR #{p} round {rnd}: changes requested"
    return f"{tag}PR #{p} round {rnd}: needs human"


def review_prompt(cfg: Cfg, repo: str, n: int, pr: int, rnd: int) -> str:
    clone = cfg.clones[repo]
    wt = f"{cfg.worktrees[repo]}/review-pr-{pr}"
    ref = f"refs/squad/pr-{pr}"  # one ref per PR, so concurrent reviews never check out each other's code
    last = rnd >= cfg.max_rounds
    return f"""[squad-reviewer] Review round {rnd} of {cfg.max_rounds} for PR #{pr} in {repo},
which implements issue {cfg.issue_repo}#{n}. You are an INDEPENDENT reviewer: you did not
write this code, and your job is to find real problems, not to be agreeable.

1. Read the whole issue thread: `gh issue view {n} --repo {cfg.issue_repo} --comments`. It has
   the analyst's user stories (first line `{squad.STORIES_MARK}`), one or more developer plans
   (`{squad.PLAN_MARK}`; the LAST one before `/approve` is the approved plan) and the people's
   comments in between. Then read the PR description, diff, and every earlier review round
   and developer response (`gh pr view {pr} --repo {repo} --comments`, `gh pr diff {pr} --repo {repo}`).
   The plan may span several code repositories ({", ".join(cfg.code_repos)}); review
   only this PR's part, but flag anything it breaks for a sibling PR.
2. Work out the AGREED SCOPE before you judge the code: start from the LATEST user stories comment
   (the analyst revises them when a change request fits the ticket) and their "Done when" criteria, then apply every later decision in the thread in order (a story or
   feature dropped, added back or changed, a rule such as an ordering). The approved plan is
   the final word on scope. Where the stories and the approved plan disagree, follow the plan,
   and note the difference only if the thread never settled it.
3. Check the code out in your own worktree and run the project's build/lint/tests:
   clone `{clone}` if missing (`gh repo clone {repo} {clone}`), then
   `git -C {clone} fetch origin +pull/{pr}/head:{ref}` and either
   `git -C {clone} worktree add --detach {wt} {ref}` or, if `{wt}` exists,
   `git -C {wt} checkout --detach {ref}`. Use that ref, never FETCH_HEAD: other reviews
   share this clone. Never commit or push from it.
4. Check the business logic: for each story in the agreed scope, go through its "Done when"
   criteria and decide from the code and tests whether the PR meets them. Mark each story
   **met**, **missing** (some criterion is not done, or done wrongly) or **left out** (dropped by
   agreement, or the plan puts it in a sibling PR). A missing criterion is a BLOCKING problem;
   a story left out by agreement is not. Also flag work the PR adds that nobody asked for.
5. Then review for bugs, security, maintainability, and whether the stated verification is
   real. Separate BLOCKING problems from non-blocking suggestions; only blocking problems
   justify asking for changes.
6. For line-specific findings, post inline comments: `gh api repos/{repo}/pulls/{pr}/comments`
   with `commit_id` (the PR head SHA), `path`, `line`, `side=RIGHT` and a body whose first
   line is `<!-- kc-agent -->`, then one or two plain sentences: the problem and the fix.
7. On later rounds, weigh each developer "Disagree" argument honestly. Drop a point the
   developer refuted; keep it, with your counter-argument, if they did not.
8. Post ONE summary comment (`gh pr comment {pr} --repo {repo} --body-file <file>`) whose
   first line is exactly `<!-- kc-agent:review round={rnd} verdict=VERDICT -->`, VERDICT being:
   - `approve`: no blocking problems remain;
   - `changes`: blocking problems remain that the developer can fix;
   - `human`: you and the developer still disagree on a blocking point after they argued it,
     or it needs a product or design decision. Say exactly what the human must decide.
   {"This is the FINAL round: VERDICT must be `approve` or `human`." if last else ""}
   After the marker, say the outcome in the first sentence:
   - `approve`: {'"Looks good to me, approved. It will be merged automatically."' if cfg.auto_merge else '"Looks good to me, approved and ready to merge."'}
     then one or two sentences on what you checked;
   - `changes`: "A few things need fixing before this can merge." then the must-fix
     problems as a short numbered list, one line each;
   - `human`: what exactly a human needs to decide, in one or two sentences.
   Then a short list that starts with "Requirements:", one line per story in the agreed
   scope: its number and a few words, then met, missing or left out (and, for left out, why,
   such as "dropped in the thread").
   Add optional suggestions, if any, as a separate short list that starts with "Optional:".
   End with one line on what you ran and whether it passed.
9. Immediately after the summary comment posts, set the PR status to match your verdict:
   - `approve`: {squad.relabel(repo, "pr", pr, squad.P_UNDER, squad.P_OK)}
   - `changes`: {squad.relabel(repo, "pr", pr, squad.P_UNDER, squad.P_HUMAN if last else squad.P_CHANGES)}
   - `human`: {squad.relabel(repo, "pr", pr, squad.P_UNDER, squad.P_HUMAN)}

Rules:
{squad.comment_rules(cfg)}
- Do not edit the PR's code, push, merge, or approve via GitHub.
{squad.owner_guidance(cfg.steering, cfg.guardrails, enforce=True)}"""


def merge_check_prompt(cfg: Cfg, repo: str, n: int, pr: int, base: str) -> str:
    clone = cfg.clones[repo]
    wt = f"{cfg.worktrees[repo]}/review-pr-{pr}"
    ref = f"refs/squad/pr-{pr}"
    return f"""[squad-reviewer] The developer resolved merge conflicts between PR #{pr} in {repo} (issue
{cfg.issue_repo}#{n}) and `{base}`: the latest PR comment whose first line is `{squad.CONFLICT_FIX_MARK}`.
You already reviewed this PR. Check ONLY the conflict resolution; this check does not count as a review round.

1. Read that comment, then check the code out: clone `{clone}` if missing (`gh repo clone {repo} {clone}`),
   `git -C {clone} fetch origin +pull/{pr}/head:{ref}` and either `git -C {clone} worktree add --detach {wt} {ref}`
   or, if `{wt}` exists, `git -C {wt} checkout --detach {ref}`. Never commit or push from it.
2. Look at how each conflicted file was resolved: `git -C {wt} show --remerge-diff <merge commit>` (or
   `git -C {wt} show <merge commit>`). Check that nothing the PR changed and nothing new on `{base}` was lost or
   broken, and that the result still meets the agreed scope you approved. Run the project's build/lint/tests.
3. Post ONE summary comment (`gh pr comment {pr} --repo {repo} --body-file <file>`) whose first line is exactly
   `<!-- kc-agent:review round=0 verdict=VERDICT -->`, VERDICT being `approve` (the resolution is right and the
   checks pass), `changes` (the developer can fix what the resolution broke) or `human`. Then one or two plain
   sentences on what you checked, and one line on what you ran and whether it passed.
4. Immediately after the comment posts, set the PR status to match:
   - `approve`: {squad.relabel(repo, "pr", pr, squad.P_UNDER, squad.P_OK)}
   - `changes`: {squad.relabel(repo, "pr", pr, squad.P_UNDER, squad.P_CHANGES)}
   - `human`: {squad.relabel(repo, "pr", pr, squad.P_UNDER, squad.P_HUMAN)}

Rules:
{squad.comment_rules(cfg)}
- Do not edit the PR's code, push, merge, or approve via GitHub.
{squad.owner_guidance(cfg.steering, cfg.guardrails, enforce=True)}"""


MERGE_METHODS = (("squash", "allow_squash_merge"), ("merge", "allow_merge_commit"), ("rebase", "allow_rebase_merge"))
# GitHub's view of whether a PR can merge now, from GET /pulls/<n>.
MERGEABLE_STATES = {"clean", "unstable", "has_hooks"}  # unstable = only non-required checks failing


def _join(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


def _try(path: str):
    try:
        return squad.gh(path)
    except RuntimeError:
        return None  # e.g. 403 on a private repo without GitHub Pro, or not an admin


def protection_requirements(repo: str, base: str) -> tuple[list[str], bool]:
    """What the target branch's protection asks for, as far as this login can read it.

    Returns (requirements in plain words, whether a review is required). Rulesets and
    classic branch protection are both read; either may be unreadable, in which case
    the branch summary's required checks are the fallback.
    """
    reasons: list[str] = []
    reviews = 0
    checks: list[str] = []
    for rule in _try(f"repos/{repo}/rules/branches/{urllib.parse.quote(base)}") or []:
        kind, params = rule.get("type"), rule.get("parameters") or {}
        if kind == "pull_request":
            reviews = max(reviews, int(params.get("required_approving_review_count") or 0))
        elif kind == "required_status_checks":
            checks += [c.get("context", "") for c in params.get("required_status_checks") or []]
        elif kind == "required_signatures":
            reasons.append("signed commits")
        elif kind == "merge_queue":
            reasons.append("merging through the merge queue")
        elif kind == "required_deployments":
            reasons.append("a successful deployment")
    classic = _try(f"repos/{repo}/branches/{urllib.parse.quote(base)}/protection") or {}
    reviews = max(reviews, int((classic.get("required_pull_request_reviews") or {}).get("required_approving_review_count") or 0))
    status = classic.get("required_status_checks") or (
        ((_try(f"repos/{repo}/branches/{urllib.parse.quote(base)}") or {}).get("protection") or {}).get("required_status_checks") or {}
    )
    checks += list(status.get("contexts") or []) + [c.get("context", "") for c in status.get("checks") or []]
    if (classic.get("required_signatures") or {}).get("enabled"):
        reasons.append("signed commits")
    checks = list(dict.fromkeys(c for c in checks if c))
    if reviews:
        reasons.insert(0, f"{reviews} approving review{'s' if reviews > 1 else ''}")
    if checks:
        names = _join(checks[:4]) + (" and others" if len(checks) > 4 else "")
        reasons.insert(1 if reviews else 0, f"the {names} check{'s' if len(checks) > 1 else ''} to pass")
    return list(dict.fromkeys(reasons)), reviews > 0


def blocked_reason(repo: str, base: str, state: str) -> str:
    if state == "dirty":
        return f"it has merge conflicts with {base}"
    if state == "draft":
        return "it's still a draft"
    if state == "behind":
        return f"the branch protection rules on {base} require it to be up to date with {base} first"
    if state == "blocked":
        reasons, needs_review = protection_requirements(repo, base)
        if not reasons:
            return (f"the branch protection rules on {base} aren't met yet, for example a required "
                    "review or status check")
        text = f"the branch protection rules on {base} require {_join(reasons)}"
        if needs_review:
            text += (". The squad posts as your account, so its approval doesn't count as a "
                     "GitHub review")
        return text
    return f"GitHub says it can't be merged right now ({state})"


def hand_to_human(cfg: Cfg, repo: str, p: int, labels: set[str], text: str) -> None:
    squad.set_label(cfg, repo, p, labels, squad.P_HUMAN, squad.PR_STATES)
    squad.gh("-X", "POST", f"repos/{repo}/issues/{p}/comments", data={"body": (
        f"<!-- kc-agent:merge-blocked -->\n{squad.bot_header(cfg.persona)} {text}"
    )})


def merge_pr(cfg: Cfg, repo: str, pr: dict, labels: set[str], tag: str, events: list[str]) -> str:
    """Merge an approved PR (human merge gate bypassed), only when the branch protection
    rules allow it. Never uses an admin override. Returns "merged", "blocked" or "waiting"."""
    p = pr["number"]
    detail = squad.gh(f"repos/{repo}/pulls/{p}") or {}
    state = str(detail.get("mergeable_state") or "unknown")
    base = str(((detail.get("base") or pr.get("base") or {}).get("ref")) or "the base branch")
    if state == "unknown":
        return "waiting"  # GitHub is still working it out; try again next tick
    if state not in MERGEABLE_STATES:
        reason = blocked_reason(repo, base, state)
        hand_to_human(cfg, repo, p, labels,
                      f"I approved this, but I can't merge it automatically because {reason}. "
                      "Please merge it yourself once that's sorted.")
        events.append(f"{tag}PR #{p} approved, auto-merge blocked ({state})")
        return "blocked"
    settings = squad.gh(f"repos/{repo}") or {}
    method = next((m for m, key in MERGE_METHODS if settings.get(key, m == "merge")), "merge")
    try:
        squad.gh("-X", "PUT", f"repos/{repo}/pulls/{p}/merge",
              data={"merge_method": method, "sha": (detail.get("head") or pr.get("head") or {}).get("sha", "")})
    except RuntimeError as exc:
        said = str(exc).split("failed: ", 1)[-1][:200]
        hand_to_human(cfg, repo, p, labels,
                      f"I approved this, but GitHub refused the merge: {said}. Please merge it yourself.")
        events.append(f"{tag}PR #{p} approved but merge failed, needs human")
        return "blocked"
    events.append(f"{tag}PR #{p} approved and merged ({method})")
    return "merged"


def _review_step(cfg: Cfg, state: str, review: dict | None, reply: dict | None,
                 started: dict | None = None) -> tuple[str, str]:
    """Debug mode: what the reviewer will do with a PR in *state*, and why."""
    if state == squad.P_NEEDS:
        return "act", "queued for review: starting a review round"
    if state == squad.P_OK:
        return ("act", "approved and auto-merge is on: merging") if cfg.auto_merge else \
            ("wait", "approved: waiting for a human to merge (auto-merge is off)")
    if state == squad.P_UNDER:
        if (review and (reply is None or review["created_at"] > reply["created_at"])
                and (started is None or review["created_at"] > started["created_at"])):
            return "act", "review verdict posted: applying it"
        return "wait", "review in progress: no verdict comment newer than the developer's last reply"
    if state == squad.P_HUMAN:
        return "wait", "handed to a human: the squad does nothing more until someone relabels it"
    return "wait", f"labelled `{state}`: the developer's turn"


def session_for(repo: str, pr: int) -> str:
    return f"{repo.split('/')[1]}-pr-{pr}-review"


def tick_repo(ctx, cfg: Cfg, repo: str, events: list[str]) -> None:
    tag = "" if repo == cfg.issue_repo else f"{repo} "
    prs = squad.scoped(cfg, squad.gh(f"repos/{repo}/pulls?state=open&per_page=100") or [], kind=f"{tag}PR #")
    agent_prs = {pr["number"] for pr in prs if squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", ""))}
    for pr in prs:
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
        if state is None:
            squad.decide(item, "skip", "no review stage label yet: the developer queues it first", **facts)
            continue
        cs = squad.comments(repo, p)

        human = squad.latest(cs, lambda c: squad.is_approver(cfg, c))
        if state != squad.P_HUMAN and human and squad.first_line(human).startswith("/stop"):
            squad.decide(item, "act", "an approver wrote /stop: handing to a human", **facts)
            squad.set_label(cfg, repo, p, labels, squad.P_HUMAN, squad.PR_STATES)
            events.append(f"{tag}PR #{p} stopped, needs human")
            continue

        reviews = [c for c in cs if VERDICT_RE.search(squad.body(c))]
        review = squad.latest(reviews, lambda c: True)
        reply = squad.latest(cs, lambda c: squad.BUILDER_RE.search(squad.body(c)))
        started = squad.latest(cs, lambda c: squad.body(c).startswith("<!-- kc-agent:reviewing -->"))
        # A change a person asked for that fits the ticket starts the rounds again; a check of a
        # conflict resolution (round=0) never counts.
        reset = squad.latest(cs, lambda c: squad.SCOPE_FIT_MARK in squad.body(c))
        counted = [r for r in reviews if int(VERDICT_RE.search(squad.body(r)).group(1)) >= 1
                   and (reset is None or r["created_at"] > reset["created_at"])]
        conflict = squad.latest(cs, lambda c: squad.CONFLICT_FIX_MARK in squad.body(c))
        later = lambda c: c is None or conflict["created_at"] > c["created_at"]  # noqa: E731

        squad.decide(item, *_review_step(cfg, state, review, reply, started), **facts)
        if state == squad.P_NEEDS and conflict and later(review) and later(reply):
            base = (pr.get("base") or {}).get("ref") or "main"
            squad.set_label(cfg, repo, p, labels, squad.P_UNDER, squad.PR_STATES)
            squad.post_comment(repo, p, "reviewing", cfg.persona,
                               f"I'm checking how the conflicts with `{base}` were resolved now. "
                               "This doesn't count as a review round.")
            squad.send(ctx, cfg, session_for(repo, p), merge_check_prompt(cfg, repo, n, p, base))
            events.append(f"{tag}PR #{p} checking the conflict resolution")

        elif state == squad.P_NEEDS:
            rnd = len(counted) + 1
            if rnd > cfg.max_rounds:
                squad.set_label(cfg, repo, p, labels, squad.P_HUMAN, squad.PR_STATES)
                events.append(f"{tag}PR #{p} needs human: review rounds used up")
                continue
            squad.set_label(cfg, repo, p, labels, squad.P_UNDER, squad.PR_STATES)
            squad.post_comment(repo, p, "reviewing", cfg.persona,
                               "I'm reviewing this pull request now." if rnd == 1 else
                               f"I'm reviewing this pull request again now (round {rnd} of {cfg.max_rounds}).")
            squad.send(ctx, cfg, session_for(repo, p), review_prompt(cfg, repo, n, p, rnd))
            events.append(f"{tag}PR #{p} review round {rnd} started")

        elif state == squad.P_OK and cfg.auto_merge:
            merge_pr(cfg, repo, pr, labels, tag, events)

        elif state in (squad.P_OK, squad.P_CHANGES, squad.P_HUMAN) and squad.recent(cfg, review):
            # The reviewer moved the label itself; report its verdict once.
            rnd_s, _verdict = VERDICT_RE.search(squad.body(review)).groups()
            events.append(verdict_event(tag, p, int(rnd_s), state))

        elif (state == squad.P_UNDER and review and (reply is None or review["created_at"] > reply["created_at"])
              and (started is None or review["created_at"] > started["created_at"])):
            rnd_s, verdict = VERDICT_RE.search(squad.body(review)).groups()
            rnd = int(rnd_s)
            if verdict == "approve":
                new = squad.P_OK
            elif verdict == "changes" and rnd < cfg.max_rounds:
                new = squad.P_CHANGES
            else:
                new = squad.P_HUMAN
            squad.set_label(cfg, repo, p, labels, new, squad.PR_STATES)
            if new == squad.P_OK and cfg.auto_merge:
                if merge_pr(cfg, repo, pr, labels | {squad.P_OK}, tag, events) == "waiting":
                    events.append(f"{tag}PR #{p} approved, merging once GitHub has checked it")
            else:
                events.append(verdict_event(tag, p, rnd, new))


    # `@reviewer` in an approver's comment on one of the squad's PRs: answer-only reply.
    squad.handle_mentions(ctx, cfg, "reviewer", repo, agent_prs, lambda n: session_for(repo, n), events, kind="pr")


def run(ctx) -> None:
    cfg = Cfg(ctx.message)
    events: list[str] = []
    for repo in cfg.code_repos:
        tick_repo(ctx, cfg, repo, events)
    if not events:
        raise Skip()
    raise Report(f"reviewer {cfg.folder}: " + "; ".join(events))
