"""Squad storage (as "lines"), schedule control, GitHub and model lookups."""

from __future__ import annotations

import asyncio
import logging
import json
import os
import shutil
import subprocess
import threading
import time
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .errors import recent_failures, summarize as summarize_error
from . import debug as debug_mode
from . import updates
from .about import about as read_about
from .events import EventLog
from .config import (
    ROLES,
    SCRIPT,
    SQUAD_LABEL,
    WORKSPACE_ROOT,
    ValidationError,
    check_conflicts,
    default_engineer,
    default_workspace,
    is_legacy_job_name,
    job_name,
    load_document,
    new_line,
    script_message,
    utc_now,
    validate_line,
    validate_line_id,
    validate_name,
    validate_repo,
)

logger = logging.getLogger("kirocrew.app.delivery-squad")
_KEY = "lines"
_LEGACY_KEY = "settings"
_LOCK = threading.Lock()

# One tick runs the analyst's, developer's and reviewer's polls, each several gh
# calls (25 s timeout each); the default 30 s script budget is far too tight.
SCRIPT_TIMEOUT = 360
WAKE_TIMEOUT = 480


class CronUnavailable(PermissionError):
    """Cron access is not granted to this app yet."""


class GitHubError(RuntimeError):
    pass


class NotFound(KeyError):
    pass


# ── storage ──────────────────────────────────────────────────────────────────


class Store:
    def __init__(self, storage: Any):
        if storage is None:
            raise RuntimeError("app storage is unavailable")
        self.storage = storage

    def _read(self) -> dict[str, Any]:
        raw = self.storage.get(_KEY)
        doc = load_document(raw, None if raw else self.storage.get(_LEGACY_KEY))
        if raw is None and doc["lines"]:
            self.storage.set(_KEY, doc)  # persist the v0.1 migration once
        return doc

    def read(self) -> dict[str, Any]:
        with _LOCK:
            return self._read()

    def lines(self) -> list[dict[str, Any]]:
        doc = self.read()
        return sorted(doc["lines"].values(), key=lambda l: l["created_at"])

    def get(self, line_id: str) -> dict[str, Any]:
        line = self.read()["lines"].get(validate_line_id(line_id))
        if line is None:
            raise NotFound(line_id)
        return line

    def create(self, fields: dict[str, Any]) -> dict[str, Any]:
        with _LOCK:
            doc = self._read()
            line = new_line(fields)
            check_conflicts(line["id"], line, list(doc["lines"].values()))
            doc["lines"][line["id"]] = line
            self.storage.set(_KEY, doc)
            return deepcopy(line)

    def update(self, line_id: str, fields: dict[str, Any]) -> dict[str, Any]:
        with _LOCK:
            doc = self._read()
            line = doc["lines"].get(validate_line_id(line_id))
            if line is None:
                raise NotFound(line_id)
            check_conflicts(line_id, fields, list(doc["lines"].values()))
            fields = deepcopy(fields)
            fields["workspace"] = fields.get("workspace") or default_workspace(line_id)
            # A new folder starts empty, so it gets the collision-free <owner>__<repo> layout.
            fields["clone_layout"] = line.get("clone_layout", "owner") if fields["workspace"] == line.get("workspace") else "owner"
            line.update(fields)
            line["updated_at"] = utc_now()
            self.storage.set(_KEY, doc)
            return deepcopy(line)

    def rename(self, line_id: str, name: str) -> dict[str, Any]:
        with _LOCK:
            doc = self._read()
            line = doc["lines"].get(validate_line_id(line_id))
            if line is None:
                raise NotFound(line_id)
            check_conflicts(line_id, {**line, "name": name}, list(doc["lines"].values()))
            line["name"] = name
            line["updated_at"] = utc_now()
            self.storage.set(_KEY, doc)
            return deepcopy(line)

    def set_running(self, line_id: str, running: bool) -> None:
        with _LOCK:
            doc = self._read()
            if line_id in doc["lines"]:
                doc["lines"][line_id]["running"] = running
                self.storage.set(_KEY, doc)

    def delete(self, line_id: str) -> None:
        with _LOCK:
            doc = self._read()
            doc["lines"].pop(line_id, None)
            if doc.get("legacy_line") == line_id:
                doc["legacy_line"] = None
            self.storage.set(_KEY, doc)

    def clear_legacy(self) -> None:
        with _LOCK:
            doc = self._read()
            doc["legacy_line"] = None
            self.storage.set(_KEY, doc)


# ── schedule rows ────────────────────────────────────────────────────────────


def _active(job: Any) -> bool:
    return bool(getattr(job, "enabled", False)) and not (
        getattr(job, "user_paused", False) or getattr(job, "auto_paused", False)
    )


def _iso(ts: Any) -> str | None:
    if isinstance(ts, bool) or not isinstance(ts, (int, float)):
        return None
    try:
        return datetime.fromtimestamp(ts, timezone.utc).isoformat().replace("+00:00", "Z")
    except (OSError, OverflowError, ValueError):
        return None


def _next_run(job: Any) -> str | None:
    if not _active(job):
        return None
    ts: Any = None
    try:
        from kiro_crew.cron_service.schedule import compute_next_run_ts

        ts = compute_next_run_ts(job)
    except Exception:
        ts = None
    if ts is None:
        last = getattr(job, "last_run_ts", None)
        every = getattr(getattr(job, "schedule", None), "every_secs", None)
        if isinstance(last, (int, float)) and isinstance(every, (int, float)):
            ts = last + every
    return _iso(ts)


def describe(job: Any | None) -> dict[str, Any]:
    """The squad's schedule: status, countdown target and last result."""
    if job is None:
        return {"status": "stopped", "job_id": None, "next_run_at": None,
                "last_run_at": None, "last_status": None, "last_error": None, "error_summary": None}
    if _active(job):
        status = "running"
    elif getattr(job, "auto_paused", False):
        status = "auto_paused"
    else:
        status = "stopped"
    err = getattr(job, "last_error", None)
    err = err if isinstance(err, str) and err.strip() else None
    last_status = getattr(job, "last_status", None)
    return {
        "status": status,
        "job_id": str(getattr(job, "id", "")),
        "next_run_at": _next_run(job),
        "last_run_at": _iso(getattr(job, "last_run_ts", None)),
        "last_status": last_status if isinstance(last_status, str) else None,
        "last_error": err[:8000] if err else None,
        "error_summary": summarize_error(err, auto_paused=status == "auto_paused") if err else None,
    }


# ── schedules ────────────────────────────────────────────────────────────────


class Schedules:
    """One app-owned job per line, ``delivery-squad:<line>``, running workers/line_tick.py."""

    def __init__(self, cron: Any, debug_for: Any = None):
        self.cron = cron
        # line -> the job message's debug part, or None (see backend/debug.py)
        self.debug_for = debug_for or (lambda _line: None)

    def message(self, line: dict[str, Any]) -> str:
        return script_message(line, self.debug_for(line))

    def _require(self, attr: str) -> Any:
        fn = getattr(self.cron, attr, None) if self.cron is not None else None
        if not callable(fn):
            raise CronUnavailable()
        return fn

    def all_jobs(self) -> list[Any]:
        try:
            return list(self._require("list_jobs")() or [])
        except PermissionError as exc:
            raise CronUnavailable() from exc

    def by_name(self) -> dict[str, Any]:
        found: dict[str, Any] = {}
        for job in self.all_jobs():
            found.setdefault(getattr(job, "name", ""), job)
        return found

    async def _sync(self, job: Any, line: dict[str, Any]) -> None:
        await self._require("update_job_async")(
            job.id,
            message=self.message(line),
            every_secs=line["interval_secs"],
            persistent_session=False,
            minimal_context=True,
            hide_in_chat=True,
        )

    async def start(self, line: dict[str, Any]) -> None:
        name = job_name(line["id"])
        job = (await asyncio.to_thread(self.by_name)).get(name)
        if job is None:
            job = await self._require("add_job_if_absent_async")(
                name,
                self.message(line),
                every_secs=line["interval_secs"],
                script=SCRIPT,
                persistent_session=False,
                silent=False,
                enabled=False,
                timeout=SCRIPT_TIMEOUT,
                timeout_secs=WAKE_TIMEOUT,
            )
            if job is None:  # created concurrently
                job = (await asyncio.to_thread(self.by_name)).get(name)
            if job is None:
                raise RuntimeError("the schedule could not be created")
        await self._sync(job, line)
        if not await self._require("set_enabled_async")(job.id, True):
            raise RuntimeError("the schedule could not be started")

    async def stop(self, line_id: str) -> None:
        job = (await asyncio.to_thread(self.by_name)).get(job_name(line_id))
        if job is not None:
            await self._require("set_enabled_async")(job.id, False)

    async def run_now(self, line_id: str) -> None:
        """Run the squad's check now. Kiro Crew counts the next scheduled check from
        this run, so the countdown starts again at the squad's interval."""
        job = (await asyncio.to_thread(self.by_name)).get(job_name(line_id))
        if job is None or not _active(job):
            raise ValidationError("start the squad before running a check")
        if not await self._require("run_job_async")(job.id):
            raise ValidationError("a check is already running; its result shows here when it finishes")

    async def sync_existing(self, line: dict[str, Any]) -> None:
        job = (await asyncio.to_thread(self.by_name)).get(job_name(line["id"]))
        if job is not None:
            await self._sync(job, line)

    async def remove(self, line_id: str) -> None:
        job = (await asyncio.to_thread(self.by_name)).get(job_name(line_id))
        if job is not None:
            await self._require("remove_job_async")(job.id)

    async def ensure_update_notify(self, on: bool, message: str) -> None:
        """The hourly bell-note job (workers/update_notify.py): present when on, gone when off."""
        job = (await asyncio.to_thread(self.by_name)).get(updates.NOTIFY_JOB)
        if not on:
            if job is not None:
                await self._require("remove_job_async")(job.id)
            return
        if job is None:
            job = await self._require("add_job_if_absent_async")(
                updates.NOTIFY_JOB, message, every_secs=updates.NOTIFY_EVERY_SECS,
                script=updates.NOTIFY_SCRIPT, persistent_session=False, silent=False, enabled=True,
            )
            if job is None:
                return  # created concurrently
        elif getattr(job, "message", message) != message:
            await self._require("update_job_async")(job.id, message=message, every_secs=updates.NOTIFY_EVERY_SECS)

    async def remove_legacy(self) -> None:
        """Remove v0.1/v0.2 per-engineer jobs; each line now has one job."""
        remove = self._require("remove_job_async")
        for job in await asyncio.to_thread(self.all_jobs):
            if is_legacy_job_name(str(getattr(job, "name", ""))):
                await remove(job.id)


# ── GitHub and models ────────────────────────────────────────────────────────


def _which(name: str, *extra: str) -> str | None:
    for cand in (shutil.which(name), *extra):
        if cand and os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return None


def _gh() -> str:
    found = _which("gh", str(Path.home() / ".local/bin/gh"), "/opt/homebrew/bin/gh",
                   "/usr/local/bin/gh", "/usr/bin/gh")
    if not found:
        raise GitHubError("gh CLI not found. Install GitHub CLI and run `gh auth login`.")
    return found


def _gh_json(args: list[str]) -> Any:
    try:
        proc = subprocess.run([_gh(), *args], capture_output=True, text=True, timeout=30)
    except subprocess.TimeoutExpired as exc:
        raise GitHubError("gh timed out") from exc
    if proc.returncode != 0:
        raise GitHubError((proc.stderr or "gh failed").strip()[:300])
    return json.loads(proc.stdout or "null")


def gh_status() -> dict[str, Any]:
    """Whether the GitHub CLI is installed and signed in, and as whom.

    The squad does all of its GitHub work as this account, so the wizard shows it
    and refuses to go on without it.
    """
    try:
        binary = _gh()
    except GitHubError:
        return {"state": "missing", "login": None}
    try:
        proc = subprocess.run([binary, "api", "user", "--jq", ".login"],
                              capture_output=True, text=True, timeout=20)
    except (subprocess.TimeoutExpired, OSError):
        return {"state": "signed_out", "login": None}
    login = (proc.stdout or "").strip()
    if proc.returncode != 0 or not login:
        return {"state": "signed_out", "login": None}
    return {"state": "ok", "login": login[:80]}


REPO_LIST_LIMIT = 500
_REPO_FIELDS = '.[] | {full_name, private, description, updated_at, has_issues, archived}'


def list_repos() -> list[dict[str, Any]]:
    """Every repository the signed-in account can work in: its own, ones it collaborates
    on, and those of organisations it belongs to. Archived repositories are left out."""
    try:
        proc = subprocess.run(
            [_gh(), "api", "--paginate", "--jq", _REPO_FIELDS,
             "user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=100"],
            capture_output=True, text=True, timeout=60)
    except subprocess.TimeoutExpired as exc:
        raise GitHubError("gh timed out") from exc
    if proc.returncode != 0:
        raise GitHubError((proc.stderr or "gh failed").strip()[:300])
    rows = [json.loads(line) for line in (proc.stdout or "").splitlines() if line.strip()]
    rows = [r for r in rows if isinstance(r, dict) and r.get("full_name") and not r.get("archived")]
    rows.sort(key=lambda r: r.get("updated_at") or "", reverse=True)
    return [
        {"repo": r["full_name"], "private": bool(r.get("private")),
         "description": (r.get("description") or "")[:200],
         "issues": bool(r.get("has_issues", True))}
        for r in rows[:REPO_LIST_LIMIT]
    ]


def verify_repo(repo: str, *, issues: bool = False) -> str:
    repo = validate_repo(repo)
    try:
        row = _gh_json(["repo", "view", repo, "--json", "nameWithOwner,hasIssuesEnabled"])
    except GitHubError as exc:
        raise ValidationError(f"{repo} was not found or gh cannot read it") from exc
    name = (row or {}).get("nameWithOwner")
    if not isinstance(name, str):
        raise ValidationError(f"{repo} was not found or gh cannot read it")
    if issues and row.get("hasIssuesEnabled") is False:
        raise ValidationError(f"{name} has GitHub Issues turned off")
    return name


_MODELS_CACHE: dict[str, Any] = {"at": 0.0, "models": []}
_MODELS_TTL = 600


def list_models() -> list[dict[str, Any]]:
    if time.time() - _MODELS_CACHE["at"] < _MODELS_TTL and _MODELS_CACHE["models"]:
        return _MODELS_CACHE["models"]
    cli = _which("kiro-cli", str(Path.home() / ".local/bin/kiro-cli"),
                 "/opt/homebrew/bin/kiro-cli", "/usr/local/bin/kiro-cli")
    if not cli:
        return []
    try:
        proc = subprocess.run([cli, "chat", "--list-models", "--format", "json"],
                              capture_output=True, text=True, timeout=30)
        rows = json.loads(proc.stdout or "{}").get("models", []) if proc.returncode == 0 else []
    except (subprocess.TimeoutExpired, OSError, ValueError):
        rows = []
    models = [
        {"id": str(m["model_id"]), "name": str(m.get("model_name") or m["model_id"]),
         "description": str(m.get("description") or "")[:200],
         "rate": m.get("rate_multiplier") if isinstance(m.get("rate_multiplier"), (int, float)) else None}
        for m in rows if isinstance(m, dict) and m.get("model_id")
    ]
    if models:
        _MODELS_CACHE.update(at=time.time(), models=models)
    return models


# ── task counts ──────────────────────────────────────────────────────────────

# Which labels mean a persona holds the work ("active") or is waiting on a human.
# Mirrors the flow in workers/squad_common.py.
ISSUE_TASKS = {
    "agent: analyzing": ("analyst", "active"),
    "agent: ready-for-dev": ("developer", "active"),
    "agent: planning": ("developer", "active"),
    "agent: awaiting-approval": ("developer", "waiting"),
    "agent: building": ("developer", "active"),
    "agent: in-staging": ("release", "waiting"),
    "agent: releasing": ("release", "active"),
}
PR_TASKS = {
    "agent: changes-requested": ("developer", "active"),
    "agent: addressing-review": ("developer", "active"),
    "agent: needs-review": ("reviewer", "active"),
    "agent: under-review": ("reviewer", "active"),
    "agent: needs-human": ("reviewer", "waiting"),
}
_TASK_CACHE: dict[str, tuple[float, str, dict[str, Any]]] = {}
_TASK_TTL = 60


def _label_names(item: dict[str, Any]) -> set[str]:
    return {l.get("name", "") for l in item.get("labels") or [] if isinstance(l, dict)}


def task_counts(line: dict[str, Any]) -> dict[str, Any]:
    counts = {r: {"active": 0, "waiting": 0} for r in ROLES}
    issues = _gh_json(["api", f"repos/{line['issue_repo']}/issues?state=open&per_page=100"]) or []
    scoped = (lambda labels: SQUAD_LABEL in labels) if line.get("require_label") else (lambda labels: True)
    for issue in issues:
        if "pull_request" in issue or not scoped(_label_names(issue)):
            continue
        if "<!-- kc-agent:tpm key=" in str(issue.get("body") or ""):
            counts["tpm"]["active"] += 1  # an open ticket the technical product manager raised
        for label in _label_names(issue):
            if label in ISSUE_TASKS:
                role, kind = ISSUE_TASKS[label]
                counts[role][kind] += 1
    for repo in line["code_repos"]:
        for pr in _gh_json(["api", f"repos/{repo}/pulls?state=open&per_page=100"]) or []:
            if not str((pr.get("head") or {}).get("ref", "")).startswith("agent/issue-") or not scoped(_label_names(pr)):
                continue
            for label in _label_names(pr):
                if label in PR_TASKS:
                    role, kind = PR_TASKS[label]
                    counts[role][kind] += 1
    return {"counts": counts, "checked_at": _iso(time.time()), "error": None}


def cached_task_counts(line: dict[str, Any], force: bool = False) -> dict[str, Any]:
    key = json.dumps([line["issue_repo"], line["code_repos"], line.get("require_label", False)])
    hit = _TASK_CACHE.get(line["id"])
    if hit and not force and hit[1] == key and time.time() - hit[0] < _TASK_TTL:
        return hit[2]
    try:
        result = task_counts(line)
    except (GitHubError, ValueError) as exc:
        result = {"counts": None, "checked_at": _iso(time.time()), "error": str(exc)[:200]}
    _TASK_CACHE[line["id"]] = (time.time(), key, result)
    return result


# ── operations ───────────────────────────────────────────────────────────────


class LineService:
    def __init__(self, ctx: Any):
        self.data_dir = getattr(ctx, "data_dir", None)
        self.storage = getattr(ctx, "storage", None)
        self.store = Store(self.storage)
        self.schedules = Schedules(getattr(ctx, "cron", None),
                                   lambda line: debug_mode.spec(self.storage, self.data_dir, line))

    async def state(self, _body: dict[str, Any] | None = None) -> dict[str, Any]:
        lines = await asyncio.to_thread(self.store.lines)
        error = None
        try:
            jobs = await asyncio.to_thread(self.schedules.by_name)
        except CronUnavailable:
            jobs, error = {}, "cron_permission_required"
        out = []
        for line in lines:
            schedule = describe(jobs.get(job_name(line["id"])))
            out.append({**line, "schedule": schedule, "status": schedule["status"]})
        return {
            "lines": out,
            "schedule_error": error,
            "defaults": {
                "interval_secs": 120,
                "workspace_root": str(WORKSPACE_ROOT),
                **{r: default_engineer(r) for r in ROLES},
            },
            "server_time": _iso(datetime.now(timezone.utc).timestamp()),
            "debug": debug_mode.state(self.storage),
            "update": await asyncio.to_thread(self._update_badge),
        }

    def _update_badge(self) -> dict[str, Any] | None:
        found = updates.saved(self.data_dir) if self.data_dir else None
        if not found or not found.get("update_available"):
            return None
        return {"latest": found.get("latest"), "installed": found.get("installed")}

    async def repos(self, _body: dict[str, Any]) -> dict[str, Any]:
        github = await asyncio.to_thread(gh_status)
        if github["state"] != "ok":
            return {"github": github, "repos": [], "list_error": None}
        try:
            return {"github": github, "repos": await asyncio.to_thread(list_repos), "list_error": None}
        except GitHubError as exc:
            # gh works but the list did not come back: typing owner/name still works.
            return {"github": github, "repos": [], "list_error": str(exc)[:200]}

    async def models(self, _body: dict[str, Any]) -> dict[str, Any]:
        return {"models": await asyncio.to_thread(list_models)}

    async def _verified(self, raw: Any, base: dict[str, Any] | None = None) -> dict[str, Any]:
        fields = validate_line(raw, base)
        code = await asyncio.gather(*(asyncio.to_thread(verify_repo, r) for r in fields["code_repos"]))
        issue = await asyncio.to_thread(verify_repo, fields["issue_repo"], issues=True)
        return validate_line({**raw, "code_repos": list(code), "issue_repo": issue}, base)

    async def create(self, body: dict[str, Any]) -> dict[str, Any]:
        fields = await self._verified(body.get("line"))
        line = await asyncio.to_thread(self.store.create, fields)
        return {**await self.state(), "created": line["id"]}

    async def update(self, body: dict[str, Any]) -> dict[str, Any]:
        current = await asyncio.to_thread(self.store.get, body.get("id"))
        fields = await self._verified(body.get("line"), current)
        line = await asyncio.to_thread(self.store.update, current["id"], fields)
        await self.schedules.sync_existing(line)
        return await self.state()

    async def rename(self, body: dict[str, Any]) -> dict[str, Any]:
        current = await asyncio.to_thread(self.store.get, body.get("id"))
        line = await asyncio.to_thread(self.store.rename, current["id"], validate_name(body.get("name")))
        await self.schedules.sync_existing(line)
        return await self.state()

    async def tasks(self, body: dict[str, Any]) -> dict[str, Any]:
        """Work each persona holds now, read from GitHub labels (cached briefly)."""
        lines = await asyncio.to_thread(self.store.lines)
        force = body.get("refresh") is True
        results = await asyncio.gather(*(asyncio.to_thread(cached_task_counts, l, force) for l in lines))
        return {"tasks": {l["id"]: r for l, r in zip(lines, results)}}

    async def ingest_events(self) -> int:
        """Copy new squad checks from Kiro Crew's run history into the event log."""
        lines = await asyncio.to_thread(self.store.lines)
        jobs = await asyncio.to_thread(self.schedules.by_name)
        squads = [{"id": l["id"], "name": l["name"], "job_id": str(getattr(jobs[job_name(l["id"])], "id", ""))}
                  for l in lines if job_name(l["id"]) in jobs]
        return await asyncio.to_thread(EventLog(self.data_dir).ingest, squads)

    async def logs(self, body: dict[str, Any]) -> dict[str, Any]:
        """The More > Logs page: squad checks, newest first, with their GitHub calls."""
        squad_id = body.get("squad") or ""
        if squad_id:
            squad_id = validate_line_id(squad_id)
        show = body.get("show") if body.get("show") in ("all", "activity", "failed") else "all"
        q = str(body.get("q") or "")[:200]
        before = body.get("before")
        before = float(before) if isinstance(before, (int, float)) and not isinstance(before, bool) else None
        limit = body.get("limit") if isinstance(body.get("limit"), int) and 1 <= body["limit"] <= 200 else 50
        try:
            await self.ingest_events()
        except CronUnavailable:
            pass  # still show what was collected before
        result = await asyncio.to_thread(EventLog(self.data_dir).query, squad_id=squad_id, show=show,
                                         q=q, before=before, limit=limit)
        lines = await asyncio.to_thread(self.store.lines)
        return {**result, "squads": [{"id": l["id"], "name": l["name"]} for l in lines],
                "debug": debug_mode.state(self.storage)}

    async def debug(self, body: dict[str, Any]) -> dict[str, Any]:
        """Turn debug mode on or off, and update every squad's schedule to match."""
        if not isinstance(body.get("on"), bool):
            raise ValidationError('"on" must be true or false')
        await asyncio.to_thread(debug_mode.set_mode, self.storage, body["on"])
        lines = await asyncio.to_thread(self.store.lines)
        try:
            for line in lines:
                await self.schedules.sync_existing(line)
        except CronUnavailable:
            pass  # nothing is scheduled yet; start() writes the setting in
        return debug_mode.state(self.storage)

    async def debug_log(self, body: dict[str, Any]) -> dict[str, Any]:
        """Debug records for one check: squad id and the check's start and end time."""
        line = await asyncio.to_thread(self.store.get, body.get("squad"))
        start, end = body.get("start"), body.get("end")
        if not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (start, end)) or end < start:
            raise ValidationError('"start" and "end" must be unix times, start first')
        end = min(end, start + 3600)
        # A little slack each side: the scripts' clock reads and the run's own times differ slightly.
        return await asyncio.to_thread(debug_mode.read, debug_mode.dirs(self.data_dir, line), start - 2, end + 5)

    async def prune_debug(self) -> int:
        lines = await asyncio.to_thread(self.store.lines)
        folders = [f for l in lines for f in debug_mode.dirs(self.data_dir, l)]
        return await asyncio.to_thread(debug_mode.prune, folders)

    async def about(self, _body: dict[str, Any]) -> dict[str, Any]:
        """The More > About page: name and version from the installed manifest."""
        return await asyncio.to_thread(read_about)

    async def version_check(self, body: dict[str, Any]) -> dict[str, Any]:
        """More > About: is a newer version published where this copy came from?

        ``refresh`` checks now and saves the result; otherwise the last saved check
        (``null`` when there is none yet) is returned."""
        if body.get("refresh") is True:
            found = await asyncio.to_thread(updates.check_and_save, self.data_dir)
        else:
            found = await asyncio.to_thread(updates.saved, self.data_dir) if self.data_dir else None
        return {"check": found, "notify": updates.notify_on(self.storage),
                "every_hours": updates.CHECK_EVERY_SECS // 3600}

    async def update_notify(self, body: dict[str, Any]) -> dict[str, Any]:
        """Turn the bell note about new versions on or off."""
        if not isinstance(body.get("on"), bool):
            raise ValidationError('"on" must be true or false')
        await asyncio.to_thread(updates.set_notify, self.storage, body["on"])
        await self.sync_update_notify()
        return await self.version_check({})

    async def sync_update_notify(self) -> None:
        if not self.data_dir:
            return
        await self.schedules.ensure_update_notify(updates.notify_on(self.storage), updates.notify_message(self.data_dir))

    async def background_update_check(self) -> bool:
        """Every few minutes from the hooks: check for a new version once it is due."""
        if not self.data_dir or not await asyncio.to_thread(updates.check_due, self.data_dir):
            return False
        await asyncio.to_thread(updates.check_and_save, self.data_dir)
        return True

    async def self_update(self, _body: dict[str, Any]) -> dict[str, Any]:
        """More > About: update to the newer version (runs `kirocrew app update`)."""
        try:
            return await asyncio.to_thread(updates.start, self.data_dir)
        except updates.UpdateError as exc:
            raise ValidationError(str(exc)) from exc

    async def update_status(self, _body: dict[str, Any]) -> dict[str, Any]:
        return await asyncio.to_thread(updates.status, self.data_dir)

    async def errors(self, body: dict[str, Any]) -> dict[str, Any]:
        """The squad's recent failed checks, for "View error"."""
        line = await asyncio.to_thread(self.store.get, body.get("id"))
        job = (await asyncio.to_thread(self.schedules.by_name)).get(job_name(line["id"]))
        history = await asyncio.to_thread(recent_failures, str(getattr(job, "id", "")) if job else None)
        current = describe(job)
        return {**history, "last_error": current["last_error"], "error_summary": current["error_summary"],
                "last_run_at": current["last_run_at"], "status": current["status"]}

    async def delete(self, body: dict[str, Any]) -> dict[str, Any]:
        line = await asyncio.to_thread(self.store.get, body.get("id"))
        job = (await asyncio.to_thread(self.schedules.by_name)).get(job_name(line["id"]))
        if job is not None and _active(job):
            raise ValidationError("stop the squad before deleting it")
        await self.schedules.remove(line["id"])
        await asyncio.to_thread(self.store.delete, line["id"])
        return await self.state()

    async def start(self, body: dict[str, Any]) -> dict[str, Any]:
        line = await asyncio.to_thread(self.store.get, body.get("id"))
        await self.schedules.start(line)
        await asyncio.to_thread(self.store.set_running, line["id"], True)
        return await self.state()

    async def run_now(self, body: dict[str, Any]) -> dict[str, Any]:
        line = await asyncio.to_thread(self.store.get, body.get("id"))
        await self.schedules.run_now(line["id"])
        return await self.state()

    async def stop(self, body: dict[str, Any]) -> dict[str, Any]:
        line = await asyncio.to_thread(self.store.get, body.get("id"))
        await self.schedules.stop(line["id"])
        await asyncio.to_thread(self.store.set_running, line["id"], False)
        return await self.state()

    async def restore(self) -> list[str]:
        """After Kiro Crew reloads the app: drop older per-engineer jobs, then
        recreate the job of each line the owner had started. A stopped or
        auto-paused job is left alone."""
        await self.schedules.remove_legacy()
        try:
            await self.sync_update_notify()
        except Exception:  # the bell note must never keep squads from coming back
            logger.exception("delivery-squad update-notify job sync failed")
        doc = await asyncio.to_thread(self.store.read)
        jobs = await asyncio.to_thread(self.schedules.by_name)
        restored = []
        for line in doc["lines"].values():
            if line["running"] and job_name(line["id"]) not in jobs:
                await self.schedules.start(line)
                restored.append(line["id"])
        return restored
