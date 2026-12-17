"""Analyst poller: a new GitHub issue -> user stories -> hand off to the developer.

A Kiro Crew script cron (no model turn), first in an assembly line. Its part of
the job message is JSON:

  {"issue_repo": "owner/tracker", "code_repos": ["owner/api"], "name": "Iris",
   "approvers": ["login"], "agent": "", "model": "", "workspace": "/abs/path",
   "folder": "My line", "steering": "", "guardrails": ["..."]}

Issue labels it owns (see squad_common.py for the whole flow):
  (none), opened by an approver  -> agent: analyzing      analysis prompt sent to the analyst's session
  agent: analyzing               -> agent: ready-for-dev  once a stories comment is newer than every
                                                          approver comment (the agent moves it itself;
                                                          this is the fallback)
  any                            -> agent: stopped        on `/stop` from an approver

`@analyst` in an approver's issue comment gets an answer-only reply at any stage.
The analyst has one session per issue, `<issue-repo-name>-issue-<n>-analyst`.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

from kiro_crew.cron_script import Report, Skip


def _load_common():
    spec = importlib.util.spec_from_file_location("_delivery_squad_common", Path(__file__).resolve().parent / "squad_common.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


squad = _load_common()


class Cfg(squad.Cfg):
    role = "Analyst"
    default_name = "Analyst"


def session_for(cfg: Cfg, n: int) -> str:
    return f"{cfg.name}-issue-{n}-analyst"


def analysis_prompt(cfg: Cfg, n: int, title: str) -> str:
    return f"""[squad-analyst] Analyse GitHub issue #{n} in {cfg.issue_repo}: "{title}".

You are the first step of an assembly line. A developer agent plans and builds from what
you write, so make the requirement complete and testable.

1. Read the issue and all comments: `gh issue view {n} --repo {cfg.issue_repo} --comments`.
   Skim the code repositories (read only) so the stories fit what exists.
2. Evaluate it: what is unclear, missing or contradictory (users, edge cases, error
   states, data, permissions, non-functional needs), and what you must assume.
3. Post ONE comment on the issue whose first line is exactly `{squad.STORIES_MARK}`. Thank the
   issue's author by @login, then in plain words:
   - one or two sentences on what you understand they need;
   - the user stories as a numbered list, each one sentence ("As a <user>, I want <goal>,
     so that <value>.") followed by "Done when:" and the testable outcomes, on the same
     line or the next;
   - each gap you found as a short line saying what you assumed ("I assumed X. Tell me if
     that's wrong.");
   - one line on what is out of scope, if anything;
   - a last line saying the developer picks it up next.
4. Immediately after the comment posts, run {squad.relabel(cfg.issue_repo, "issue", n, squad.I_ANALYZE, squad.I_READY)}.
5. Do not write code, create branches or plan the implementation. Stop after step 4.

Rules:
{squad.comment_rules(cfg)}
{squad.repos_block(cfg)}{squad.owner_guidance(cfg.steering, cfg.guardrails)}"""


def run(ctx) -> None:
    cfg = Cfg(ctx.message)
    events: list[str] = []
    squad.ensure(cfg, cfg.issue_repo, squad.ISSUE_LABELS)
    issues = squad.scoped(cfg, squad.open_issues(cfg.issue_repo))

    for issue in sorted(issues, key=lambda i: i["number"]):
        n = issue["number"]
        labels = squad.labels_of(issue)
        state = squad.state_of(labels, squad.ISSUE_STATES)
        facts = squad.facts(issue)
        if state not in (None, squad.I_ANALYZE):
            squad.decide(f"#{n}", "skip", f"labelled `{state}`: past the analyst's stage, or stopped", **facts)
            continue  # past the analyst, or stopped
        author = (issue.get("user") or {}).get("login")
        if state is None and author not in cfg.approvers:
            squad.decide(f"#{n}", "skip", f"opened by @{author}, who is not an approver "
                         f"({', '.join(sorted(cfg.approvers))}); only approvers' issues start work", **facts)
            continue  # only approvers' issues start work

        cs = squad.comments(cfg.issue_repo, n) if issue.get("comments") else []
        stage = squad.latest(cs, lambda c: squad.is_stage_comment(cfg, c))
        if stage and squad.first_line(stage).startswith("/stop"):
            squad.decide(f"#{n}", "act", "an approver wrote /stop: stopping", **facts)
            squad.set_label(cfg, cfg.issue_repo, n, labels, squad.I_STOP, squad.ISSUE_STATES)
            events.append(f"#{n} stopped")
            continue

        if state is None:
            squad.decide(f"#{n}", "act", "new issue from an approver with no squad label yet: starting analysis", **facts)
            squad.set_label(cfg, cfg.issue_repo, n, labels, squad.I_ANALYZE, squad.ISSUE_STATES)
            squad.send(ctx, cfg, session_for(cfg, n), analysis_prompt(cfg, n, issue["title"]))
            events.append(f"#{n} new issue, analysing")
        else:
            stories = squad.latest(cs, lambda c: squad.STORIES_MARK in squad.body(c))
            if stories and (stage is None or stories["created_at"] > stage["created_at"]):
                squad.decide(f"#{n}", "act", "user stories posted: handing to the developer", **facts)
                squad.set_label(cfg, cfg.issue_repo, n, labels, squad.I_READY, squad.ISSUE_STATES)
                events.append(f"#{n} user stories posted, ready for the developer")
            else:
                squad.decide(f"#{n}", "wait", "analysis in progress: no user stories comment newer than "
                             "the last approver comment yet", **facts)

    squad.handle_mentions(ctx, cfg, "analyst", cfg.issue_repo, squad.live_issue_numbers(issues),
                          lambda n: session_for(cfg, n), events)

    if not events:
        raise Skip()
    raise Report(f"analyst {cfg.folder}: " + "; ".join(events))
