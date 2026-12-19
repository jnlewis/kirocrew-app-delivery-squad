"""Release Manager: owns pipelines and delivery, from a merged PR to production.

A Kiro Crew script cron part (no model turn of its own), after the reviewer in the squad's tick.

  1. It learns each code repository's pipeline once: its AI session reads the workflows, runs and
     deployments and writes ``<workspace>/.delivery-squad/pipelines.json`` (where a merge to the
     default branch deploys, what shows it succeeded, and how production is released), plus a
     learning for the squad knowledge file.
  2. Once every PR for an issue (``agent/issue-N``, ``agent/issue-N-2`` ...) is closed and at least
     one merged, it watches the merge commit deploy to staging:
       success -> comment with the staging link, `agent: in-staging`
       failure -> its session investigates: a problem the change caused goes back to the developer
                  (the issue returns to `agent: ready-for-dev` for a follow-up PR); a broken
                  pipeline goes to the technical product manager as a ticket request.
     A repository with no pipeline: the issue is closed on merge, as before, and the technical
     product manager is asked for a ticket to set one up.
  3. In staging, `/release` from someone the Security setting allows (or, with the release step
     bypassed, a green default branch and no open high-priority ticket) starts the release: its
     session triggers production the way pipelines.json says and watches it, then posts
     ``<!-- kc-agent:released -->`` or ``<!-- kc-agent:release-failed -->``. Released: label
     `agent: released` and the issue is closed. Failed: back to `agent: in-staging`.
Comments on an issue in staging that are not commands go to the analyst (see gh_analyst.py).
"""

from __future__ import annotations

import importlib.util
import json
import time
from pathlib import Path

from kiro_crew.cron_script import Report, Skip


def _load_common():
    spec = importlib.util.spec_from_file_location("_delivery_squad_common", Path(__file__).resolve().parent / "squad_common.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


squad = _load_common()

STAGED_MARK = "<!-- kc-agent:staged -->"
RELEASED_MARK = "<!-- kc-agent:released -->"
RELEASE_FAILED_MARK = "<!-- kc-agent:release-failed -->"
DEPLOY_FIX_MARK = "<!-- kc-agent:deploy-fix -->"
RESEND_SECS = 3600


class Cfg(squad.Cfg):
    role = "Release Manager"
    default_name = "Release Manager"
    member = "release"

    def __init__(self, raw: str):
        super().__init__(raw)
        self.auto_release = self.raw.get("auto_release") is True


def session_for(cfg: Cfg) -> str:
    return f"{cfg.name}-release"


def _path(cfg: Cfg, name: str) -> Path:
    return Path(squad.squad_dir(cfg)) / name


def _load(cfg: Cfg, name: str) -> dict:
    try:
        data = json.loads(_path(cfg, name).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save(cfg: Cfg, name: str, data: dict) -> None:
    path = _path(cfg, name)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=1), encoding="utf-8")
    tmp.replace(path)


# ── prompts ──────────────────────────────────────────────────────────────────


def discovery_prompt(cfg: Cfg, repo: str) -> str:
    return f"""[squad-release] You are the squad's Release Manager: you own pipelines and delivery. Learn how
{repo} is built, deployed and released, so the squad can follow each merge to production.

1. Read its workflows and recent history: `gh api repos/{repo}/contents/.github/workflows`, the workflow
   files themselves, `gh run list --repo {repo} --limit 30`, `gh api repos/{repo}/environments` and
   `gh api "repos/{repo}/deployments?per_page=20"`.
2. Work out: does a merge to the default branch deploy somewhere automatically (staging)? Which check run
   (its exact name) or deployment environment shows that deploy succeeded, and at what URL? How is
   production released: a workflow run by hand (`workflow_dispatch`), a tag or GitHub release, an approval
   on a protected environment, or by a person outside GitHub?
3. Update `{_path(cfg, 'pipelines.json')}` (create it if missing; keep other repositories' entries). Set its
   "{repo}" entry to exactly this shape (null where something does not exist):
   {{"has_pipeline": true or false,
     "staging": {{"check": "<check run name or null>", "environment": "<deployment environment or null>",
                 "url": "<staging URL or null>"}},
     "production": {{"how": "workflow_dispatch" | "tag" | "release" | "approval" | "manual" | null,
                    "workflow": "<file name or null>", "environment": "<environment or null>",
                    "url": "<production URL or null>", "steps": "<one or two sentences: exactly how to release>"}},
     "changelog": "<path of a changelog file the repository keeps, such as CHANGELOG.md, or null>",
     "notes": "<anything else the squad should know>"}}
   "has_pipeline" is false when nothing deploys automatically.
4. Record what you found as a learning for the squad (see the rules below), in the "release" section.
5. Change nothing in the repository and run no deploys. Post no comments.

Rules:
{squad.comment_rules(cfg)}"""


def deploy_failed_prompt(cfg: Cfg, n: int, failures: list[str]) -> str:
    return f"""[squad-release] Issue #{n} in {cfg.issue_repo} merged, but its deploy to staging failed:
{chr(10).join('- ' + f for f in failures)}

1. Read the failing run: `gh run view <run id> --repo <repo> --log-failed` (find it with `gh run list`).
2. Decide whose it is:
   A. The merged change caused it (its code, config or tests). Post ONE comment on issue #{n}
      (`gh issue comment {n} --repo {cfg.issue_repo} --body-file <file>`) whose first line is exactly
      `{DEPLOY_FIX_MARK}`: what failed, the evidence (the run link and the key log lines), and what needs
      fixing. Then run {squad.relabel(cfg.issue_repo, "issue", n, squad.I_PR, squad.I_READY)} so the developer
      plans a follow-up PR on this issue.
   B. The pipeline or something outside this change is broken (credentials, infrastructure, a dependency,
      the workflow itself). Ask the technical product manager for a ticket (see the rules below), and post ONE
      comment on issue #{n} whose first line is `<!-- kc-agent -->` saying the deploy is blocked and why.
3. Change no code and run no deploys yourself.

Rules:
{squad.comment_rules(cfg)}"""


def release_prompt(cfg: Cfg, n: int, merged: list[dict], pipelines: dict) -> str:
    rows = "\n".join(f"- {m['repo']}: merge commit `{m['sha'][:12]}`; production: "
                     f"{json.dumps((pipelines.get(m['repo']) or {}).get('production'))}" for m in merged)
    return f"""[squad-release] Release issue #{n} in {cfg.issue_repo} to production. It is in staging and
{'the release step is bypassed for this squad' if cfg.auto_release else 'someone allowed to direct the squad replied /release'}.

What was merged, and how each repository releases (from what you learned about its pipeline):
{rows}

1. For each repository, release it the way its "production" entry says: run the workflow
   (`gh workflow run <file> --repo <repo> --ref <default branch>`), create the tag or release, or approve the
   waiting deployment (`gh api repos/<repo>/actions/runs/<run id>/pending_deployments`). Release only what
   is already on the default branch; never deploy an unmerged branch.
2. Watch it until it finishes (`gh run watch <run id> --repo <repo>`) and check the production URL if there is one.
3. If production is released by a person outside GitHub ("manual"), do nothing yourself: post the exact steps
   for them and treat it as not released.
4. Write the release notes, in plain language for the people who use the app:
   - from the issue's LATEST user stories (what changed for users) and the merged PRs and commits above
     (fixes, and anything an operator must know, such as config or migrations);
   - short: a title, then "What's new", "Fixes" and "Notes for operators" as needed, one line per point;
   - a technical ticket with nothing users see (the technical product manager's tickets, CI or pipeline work)
     gets ONE line instead;
   - where they go: if the repository releases with tags or GitHub releases, put them in that GitHub release
     (`gh release create <tag> --repo <repo> --notes-file <file>`, or `gh release edit` if the pipeline made
     it). If its "changelog" is set, also open ONE pull request adding the entry at the top of that file (branch
     `delivery-squad/release-notes-{n}`); a person merges it. Never push to the default branch.
5. Post ONE comment on issue #{n} (`gh issue comment {n} --repo {cfg.issue_repo} --body-file <file>`):
   - released everywhere: first line exactly `{RELEASED_MARK}`, then where it is live (links), the runs, the
     release notes, and links to the GitHub release or changelog PR if you made them;
   - anything failed, or it needs a person: first line exactly `{RELEASE_FAILED_MARK}`, then what happened, the
     run link and what is needed. A broken pipeline also goes to the technical product manager as a ticket request.
6. Never change code, force-push or edit workflows.

Rules:
{squad.comment_rules(cfg)}"""


# ── watching ─────────────────────────────────────────────────────────────────


def staging_status(repo: str, sha: str, staging: dict) -> tuple[str, str]:
    """("success" | "failure" | "pending" | "missing", a link) for *sha*'s deploy to staging."""
    url = str(staging.get("url") or "")
    check = staging.get("check")
    if check:
        data = squad.gh(f"repos/{repo}/commits/{sha}/check-runs?per_page=100") or {}
        runs = [r for r in data.get("check_runs") or [] if r.get("name") == check]
        if runs:
            run = max(runs, key=lambda r: r.get("id", 0))
            if run.get("status") != "completed":
                return "pending", run.get("html_url") or url
            if run.get("conclusion") == "success":
                return "success", url or run.get("html_url") or ""
            if run.get("conclusion") in ("skipped", "neutral"):
                return "missing", url
            return "failure", run.get("html_url") or url
    env = staging.get("environment")
    if env:
        deps = squad.gh(f"repos/{repo}/deployments?sha={sha}&environment={env}&per_page=5") or []
        if deps:
            dep = max(deps, key=lambda d: d.get("id", 0))
            statuses = squad.gh(f"repos/{repo}/deployments/{dep['id']}/statuses?per_page=5") or []
            state = (statuses[0] if statuses else {}).get("state", "pending")
            link = (statuses[0] if statuses else {}).get("environment_url") or url
            if state == "success":
                return "success", link
            if state in ("failure", "error"):
                return "failure", (statuses[0] if statuses else {}).get("log_url") or link
            return "pending", link
    return "missing", url


_PR_CACHE: dict[str, list[dict]] = {}


def _prs(repo: str, state: str) -> list[dict]:
    key = f"{repo}:{state}"
    if key not in _PR_CACHE:
        _PR_CACHE[key] = squad.gh(f"repos/{repo}/pulls?state={state}&per_page=100") or []
    return _PR_CACHE[key]


def _issue_prs(cfg: Cfg, n: int) -> tuple[list[dict], list[dict]]:
    """(open, merged) PRs for issue *n* across the code repositories."""
    open_prs, merged = [], []
    for repo in cfg.code_repos:
        for state in ("open", "closed"):
            for pr in _prs(repo, state):
                m = squad.BRANCH_RE.match((pr.get("head") or {}).get("ref", ""))
                if not m or int(m.group(1)) != n:
                    continue
                if state == "open":
                    open_prs.append({"repo": repo, "pr": pr["number"]})
                elif pr.get("merged_at"):
                    merged.append({"repo": repo, "pr": pr["number"], "sha": pr.get("merge_commit_sha") or "",
                                   "merged_at": pr["merged_at"]})
    return open_prs, merged


def _close(cfg: Cfg, n: int) -> None:
    squad.gh("-X", "PATCH", f"repos/{cfg.issue_repo}/issues/{n}", data={"state": "closed", "state_reason": "completed"})


def tick_discovery(ctx, cfg: Cfg, pipelines: dict, state: dict) -> None:
    sent = state.setdefault("discovery", {})
    for repo in cfg.code_repos:
        if repo in pipelines:
            continue
        if time.time() - sent.get(repo, 0) > RESEND_SECS:
            sent[repo] = round(time.time())
            squad.send(ctx, cfg, session_for(cfg), discovery_prompt(cfg, repo))
            squad.decide(repo, "act", "learning how this repository deploys and releases")
        else:
            squad.decide(repo, "wait", "still learning how this repository deploys")


def tick_issue(ctx, cfg: Cfg, issue: dict, pipelines: dict, state: dict, events: list[str]) -> None:
    n = issue["number"]
    labels = squad.labels_of(issue)
    stage = squad.state_of(labels, squad.ISSUE_STATES)
    item, facts = f"#{n}", squad.facts(issue)
    rec = state["issues"].setdefault(str(n), {"handled": [], "watch": [], "rounds": 0})

    if stage == squad.I_PR:
        if rec["watch"]:
            results = []
            for w in rec["watch"]:
                staging = (pipelines.get(w["repo"]) or {}).get("staging") or {}
                results.append((w, *staging_status(w["repo"], w["sha"], staging)))
            if any(r[1] == "failure" for r in results):
                failures = [f"{w['repo']} at `{w['sha'][:7]}`: {link}" for w, st, link in results if st == "failure"]
                rec["watch"] = []
                rec["rounds"] += 1
                squad.send(ctx, cfg, session_for(cfg), deploy_failed_prompt(cfg, n, failures))
                squad.decide(item, "act", "the deploy to staging failed: finding out why", **facts)
                events.append(f"#{n} deploy to staging failed, investigating")
            elif all(r[1] in ("success", "missing") for r in results) and any(r[1] == "success" for r in results):
                links = [link for _w, st, link in results if st == "success" and link]
                rec["watch"] = []
                rec["staged_at"] = round(time.time())
                squad.set_label(cfg, cfg.issue_repo, n, labels, squad.I_STAGING, squad.ISSUE_STATES)
                ask = ("I'll release it to production on my next check, since the release step is bypassed for "
                       "this squad. Comment here if something is wrong." if cfg.auto_release else
                       "Check it there, then reply `/release` to release it to production, or comment here if "
                       "something is wrong.")
                squad.post_comment(cfg.issue_repo, n, "staged", cfg.persona,
                                   f"It's deployed to staging{': ' + ', '.join(links) if links else ''}. {ask}")
                squad.decide(item, "act", "deployed to staging", **facts)
                events.append(f"#{n} deployed to staging")
            else:
                squad.decide(item, "wait", "the deploy to staging is still running", **facts)
            return
        open_prs, merged = _issue_prs(cfg, n)
        new = [m for m in merged if f"{m['repo']}#{m['pr']}" not in rec["handled"]]
        if open_prs or not new:
            squad.decide(item, "skip", "PRs still open" if open_prs else "nothing newly merged", **facts)
            return
        unknown = [m["repo"] for m in new if m["repo"] not in pipelines]
        if unknown:
            squad.decide(item, "wait", f"merged; still learning how {', '.join(unknown)} deploys", **facts)
            return
        rec["handled"] += [f"{m['repo']}#{m['pr']}" for m in new]
        deploying = [m for m in new if (pipelines.get(m["repo"]) or {}).get("has_pipeline")]
        if not deploying:
            for repo in {m["repo"] for m in new}:
                squad.request_ticket(cfg, f"pipeline:{repo}", f"Set up a CI/CD pipeline for {repo}",
                                     f"{repo} has no pipeline that deploys merges automatically, so releases are manual "
                                     "and the squad cannot follow a change to staging and production.", [f"issue #{n}"])
            squad.post_comment(cfg.issue_repo, n, "released", cfg.persona,
                               "It's merged. This repository has no deploy pipeline yet, so there's nothing for me to "
                               "release; I've asked the technical product manager about setting one up.")
            squad.set_label(cfg, cfg.issue_repo, n, labels, squad.I_RELEASED, squad.ISSUE_STATES)
            _close(cfg, n)
            events.append(f"#{n} merged; no pipeline, closed")
            return
        rec["watch"] = [{"repo": m["repo"], "sha": m["sha"]} for m in deploying]
        squad.decide(item, "act", "merged: watching the deploy to staging", **facts)
        return

    if stage == squad.I_STAGING:
        cs = squad.comments(cfg.issue_repo, n) if issue.get("comments") else []
        staged = squad.latest(cs, lambda c: STAGED_MARK in squad.body(c))
        newer = [c for c in cs if not staged or c["created_at"] > staged["created_at"]]
        ask = None
        for c in sorted(newer, key=lambda c: c["created_at"]):
            if not squad.first_line(c).startswith("/release") or ((c.get("reactions") or {}).get("eyes") or 0) > 0:
                continue
            if squad.allowed(cfg, squad.login_of(c)):
                ask = c
                break
            squad.decide(item, "skip", f"/release from @{squad.login_of(c)}, who is not allowed to direct the squad: "
                         f"{squad.who_may(cfg)}", **facts)
        if ask:
            squad.acknowledge(cfg.issue_repo, ask)
            why = f"@{squad.login_of(ask)} replied /release"
        elif cfg.auto_release:
            people = [c for c in newer if squad.AGENT_MARK not in squad.body(c)]
            if people:
                squad.decide(item, "wait", "someone commented in staging: not releasing on my own", **facts)
                return
            blocked = _auto_release_blocked(cfg, n)
            if blocked:
                squad.decide(item, "wait", f"release step bypassed, but {blocked}", **facts)
                return
            why = "the release step is bypassed"
        else:
            squad.decide(item, "wait", "in staging: waiting for /release", **facts)
            return
        _open, merged = _issue_prs(cfg, n)
        squad.set_label(cfg, cfg.issue_repo, n, labels, squad.I_RELEASING, squad.ISSUE_STATES)
        rec["release_at"] = round(time.time())
        squad.send(ctx, cfg, session_for(cfg), release_prompt(cfg, n, merged, pipelines))
        squad.decide(item, "act", f"{why}: releasing to production", **facts)
        events.append(f"#{n} releasing to production")
        return

    if stage == squad.I_RELEASING:
        cs = squad.comments(cfg.issue_repo, n) if issue.get("comments") else []
        since = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(rec.get("release_at", 0) - 60))
        done = squad.latest(cs, lambda c: c["created_at"] > since and RELEASED_MARK in squad.body(c))
        failed = squad.latest(cs, lambda c: c["created_at"] > since and RELEASE_FAILED_MARK in squad.body(c))
        if done and (not failed or done["created_at"] > failed["created_at"]):
            squad.set_label(cfg, cfg.issue_repo, n, labels, squad.I_RELEASED, squad.ISSUE_STATES)
            _close(cfg, n)
            squad.decide(item, "act", "released to production: closed", **facts)
            events.append(f"#{n} released to production")
        elif failed:
            squad.set_label(cfg, cfg.issue_repo, n, labels, squad.I_STAGING, squad.ISSUE_STATES)
            squad.decide(item, "act", "the release failed: back in staging", **facts)
            events.append(f"#{n} release failed, back in staging")
        else:
            squad.decide(item, "wait", "releasing", **facts)


def _auto_release_blocked(cfg: Cfg, n: int) -> str:
    for repo in cfg.code_repos:
        base = (squad.gh(f"repos/{repo}") or {}).get("default_branch") or "main"
        data = squad.gh(f"repos/{repo}/commits/{base}/check-runs?per_page=100") or {}
        bad = sorted({r.get("name") for r in data.get("check_runs") or []
                      if r.get("status") == "completed" and r.get("conclusion") in ("failure", "timed_out")})
        if bad:
            return f"CI fails on {repo} {base} ({', '.join(bad)})"
    urgent = [i["number"] for i in squad.open_issues(cfg.issue_repo)
              if squad.PRIORITY_LABEL in squad.labels_of(i) and i["number"] != n]
    if urgent:
        return f"high-priority ticket #{urgent[0]} is open"
    return ""


def run(ctx) -> None:
    cfg = Cfg(ctx.message)
    events: list[str] = []
    _PR_CACHE.clear()
    squad.ensure(cfg, cfg.issue_repo, squad.ISSUE_LABELS)
    pipelines = _load(cfg, "pipelines.json")
    state = _load(cfg, "release-state.json")
    state.setdefault("issues", {})
    try:
        tick_discovery(ctx, cfg, pipelines, state)
        issues = squad.scoped(cfg, squad.open_issues(cfg.issue_repo))
        for issue in sorted(issues, key=lambda i: i["number"]):
            if squad.state_of(squad.labels_of(issue), squad.ISSUE_STATES) in (squad.I_PR, squad.I_STAGING, squad.I_RELEASING):
                tick_issue(ctx, cfg, issue, pipelines, state, events)
        squad.handle_mentions(ctx, cfg, "release", cfg.issue_repo, squad.live_issue_numbers(issues),
                              lambda _n: session_for(cfg), events)
    finally:
        _save(cfg, "release-state.json", state)
    if not events:
        raise Skip()
    raise Report(f"release {cfg.folder}: " + "; ".join(events))
