"""Squads (stored as "lines"): defaults, validation, and the JSON each script receives."""

from __future__ import annotations

import json
import re
import secrets
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

APP_NAME = "delivery-squad"
ROLES = ("analyst", "developer", "reviewer", "release", "tpm")
LIMITS = {"developer": ("max_builds", "Max concurrent builds", 1), "reviewer": ("max_rounds", "Max review rounds", 3)}
LABELS = {"analyst": "Analyst", "developer": "Developer", "reviewer": "Reviewer", "release": "Release Manager",
          "tpm": "Technical Product Manager"}
# Human gates a line can bypass, and which persona acts instead of the human.
GATES = {"auto_build": "Bypass human approval", "auto_merge": "Bypass human merge", "auto_release": "Bypass human release"}
GATE_OWNER = {"auto_build": "developer", "auto_merge": "reviewer", "auto_release": "release"}
# Only act on issues and PRs that carry this label (workers/squad_common.py SQUAD_LABEL).
SQUAD_LABEL = "Delivery Squad"
SCRIPT = "workers/line_tick.py:run"
DEFAULT_INTERVAL = 120
SCHEMA = 2

MIN_INTERVAL = 60
MAX_INTERVAL = 86400
MAX_CODE_REPOS = 10
MAX_STEERING = 4000
MAX_GUARDRAILS = 30
MAX_GUARDRAIL_LEN = 500

_REPO = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_LOGIN = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$")
_AGENT = re.compile(r"^[A-Za-z0-9_.-]{0,64}$")
_MODEL = re.compile(r"^[A-Za-z0-9_.:/-]{0,80}$")
_LINE_ID = re.compile(r"^al-[0-9a-f]{8}$")


class ValidationError(ValueError):
    code = "invalid_request"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def new_line_id() -> str:
    return f"al-{secrets.token_hex(4)}"


def validate_line_id(value: Any) -> str:
    if not isinstance(value, str) or not _LINE_ID.fullmatch(value):
        raise ValidationError("unknown squad id")
    return value


def job_name(line_id: str) -> str:
    """One schedule per squad."""
    return f"{APP_NAME}:{line_id}"


def is_legacy_job_name(name: str) -> bool:
    """Per-member job names from before one schedule per line: ``<app>:<role>`` and
    ``<app>:<line>:<role>``."""
    parts = name.split(":")
    return len(parts) >= 2 and parts[0] == APP_NAME and parts[-1] in ("builder", "reviewer")


# Each line gets its own folder for clones and worktrees, outside Kiro Crew's workspace.
WORKSPACE_ROOT = Path.home() / "delivery-squad"
LEGACY_WORKSPACE = str(Path.home() / ".kiro" / "crew" / "workspace")
# "owner": clones at <workspace>/<owner>__<repo>. "name": <workspace>/<repo>, which lines
# created before v0.8 keep so their existing clones and worktrees stay in use.
CLONE_LAYOUTS = ("owner", "name")


def default_workspace(line_id: str) -> str:
    return str(WORKSPACE_ROOT / line_id)


def validate_workspace(value: Any) -> str:
    """An absolute folder for a line's clones; ``~`` is expanded. Empty means the default."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return ""
    path = str(Path(value.strip()).expanduser()) if isinstance(value, str) else ""
    if not path.startswith("/") or len(path) > 500 or any(c in path for c in "\r\n\0"):
        raise ValidationError("workspace must be an absolute folder path, such as ~/delivery-squad/my-squad")
    return path.rstrip("/") or "/"


# Who can get the squad to work (start an issue, /approve, /stop, feedback, @mentions):
#   owners  - the repository's owner; for an organization's repository, its admins
#   anyone  - anyone who can open issues on the issue repository
#   list    - the owners, plus the GitHub logins in "allowlist"
ACCESS = ("owners", "anyone", "list")
MAX_ALLOWLIST = 50


def default_engineer(role: str) -> dict[str, Any]:
    common = {
        "agent": "",
        "steering": "",
        "guardrails": [],
    }
    if role in ("analyst", "release", "tpm"):
        return {**common, "name": LABELS[role], "model": ""}
    if role == "developer":
        return {**common, "name": LABELS[role], "model": "", "max_builds": 1}
    return {**common, "name": LABELS[role], "model": "", "max_rounds": 3}


def validate_repo(value: Any) -> str:
    repo = value.strip() if isinstance(value, str) else ""
    if not _REPO.fullmatch(repo) or ".." in repo or len(repo) > 140:
        raise ValidationError(f'repository "{str(value)[:60]}" must look like owner/name')
    return repo


def _int(value: Any, field: str, lo: int, hi: int) -> int:
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value.strip())
    if isinstance(value, bool) or not isinstance(value, int) or not lo <= value <= hi:
        raise ValidationError(f"{field} must be a whole number from {lo} to {hi}")
    return value


def _bool(value: Any, field: str) -> bool:
    if not isinstance(value, bool):
        raise ValidationError(f"{field} must be true or false")
    return value


def _str(value: Any, field: str, pattern: re.Pattern[str]) -> str:
    if not isinstance(value, str) or not pattern.fullmatch(value.strip()):
        raise ValidationError(f"{field} has invalid characters")
    return value.strip()


def _lines(value: Any, field: str) -> list[str]:
    if isinstance(value, str):
        value = value.splitlines()
    if not isinstance(value, list):
        raise ValidationError(f"{field} must be a list")
    out = []
    for item in value:
        if not isinstance(item, str):
            raise ValidationError(f"{field} entries must be text")
        item = item.strip().lstrip("-•* ").strip()
        if item:
            if len(item) > MAX_GUARDRAIL_LEN or "\0" in item:
                raise ValidationError(f"each {field} entry must be at most {MAX_GUARDRAIL_LEN} characters")
            out.append(item)
    if len(out) > MAX_GUARDRAILS:
        raise ValidationError(f"{field} can have at most {MAX_GUARDRAILS} entries")
    return list(dict.fromkeys(out))


def validate_allowlist(value: Any) -> list[str]:
    if isinstance(value, str):
        value = [a for a in re.split(r"[\s,]+", value) if a]
    if not isinstance(value, list) or len(value) > MAX_ALLOWLIST:
        raise ValidationError(f"whitelist users must be up to {MAX_ALLOWLIST} GitHub logins")
    out = []
    for login in value:
        login = login.strip().lstrip("@") if isinstance(login, str) else login
        if not isinstance(login, str) or not _LOGIN.fullmatch(login):
            raise ValidationError(f"“{login}” is not a GitHub login")
        if login.lower() not in {o.lower() for o in out}:  # GitHub logins ignore case
            out.append(login)
    return out


def validate_engineer(raw: Any, role: str, base: dict[str, Any] | None = None) -> dict[str, Any]:
    base = base or default_engineer(role)
    if not isinstance(raw, dict):
        raise ValidationError(f"{role} must be an object")
    # ``dry_run`` (v0.6.4), the per-member ``workspace`` (v0.8, now per line) and the
    # per-member ``approvers`` (v1.10, now the squad's ``access``) were removed; a stored
    # or submitted value is dropped.
    merged = {**base, **{k: v for k, v in raw.items() if k not in ("dry_run", "workspace", "approvers")}}
    unknown = set(merged) - set(base)
    if unknown:
        raise ValidationError(f"{role} has unknown fields: {', '.join(sorted(unknown))}")
    label = LABELS[role]

    # Builders are called by their role (Analyst, Developer, Reviewer). A stored or
    # submitted custom name from v0.5 and earlier is accepted and replaced.
    name = label


    steering = merged["steering"]
    if not isinstance(steering, str) or len(steering) > MAX_STEERING or "\0" in steering:
        raise ValidationError(f"{label} steering must be at most {MAX_STEERING} characters")

    out = {
        "name": name,
        "model": _str(merged["model"], f"{label} model", _MODEL),
        "agent": _str(merged["agent"], f"{label} agent", _AGENT),
        "steering": steering.strip(),
        "guardrails": _lines(merged["guardrails"], f"{label} guardrails"),
    }
    if role in LIMITS:
        key, title, _default = LIMITS[role]
        out[key] = _int(merged[key], title, 1, 10)
    return out


def validate_line(raw: Any, base: dict[str, Any] | None = None) -> dict[str, Any]:
    """Validate the user-editable fields of a line. Identity and state are not editable."""
    if not isinstance(raw, dict):
        raise ValidationError("squad must be an object")
    allowed = {"name", "code_repos", "issue_repo", "interval_secs", "workspace", "clone_layout", "require_label",
               "steering", "guardrails", "access", "allowlist", *GATES, *ROLES}
    unknown = set(raw) - allowed
    if unknown:
        raise ValidationError(f"unknown fields: {', '.join(sorted(unknown))}")
    base = base or {}

    code = raw.get("code_repos", base.get("code_repos"))
    if not isinstance(code, list) or not code:
        raise ValidationError("select at least one code repository")
    code = list(dict.fromkeys(validate_repo(r) for r in code))
    if len(code) > MAX_CODE_REPOS:
        raise ValidationError(f"select at most {MAX_CODE_REPOS} code repositories")
    layout = raw.get("clone_layout", base.get("clone_layout", "owner"))
    if layout not in CLONE_LAYOUTS:
        raise ValidationError("unknown clone layout")
    short = [r.split("/")[1].casefold() for r in code]
    if layout == "name" and len(set(short)) != len(short):
        raise ValidationError("two code repositories share a name; their clones would collide in the workspace")

    issue = raw.get("issue_repo", base.get("issue_repo")) or code[0]
    issue = validate_repo(issue)

    name = validate_name(raw.get("name", base.get("name")) or issue.split("/")[1])

    interval = raw.get("interval_secs", base.get("interval_secs", DEFAULT_INTERVAL))
    # Steering and guardrails for every worker; each worker can add its own.
    steering = raw.get("steering", base.get("steering", ""))
    if not isinstance(steering, str) or len(steering) > MAX_STEERING or "\0" in steering:
        raise ValidationError(f"steering for all workers must be at most {MAX_STEERING} characters")
    out = {
        "name": name,
        "code_repos": code,
        "issue_repo": issue,
        "interval_secs": _int(interval, "Check interval", MIN_INTERVAL, MAX_INTERVAL),
        "workspace": validate_workspace(raw.get("workspace", base.get("workspace", ""))),
        "clone_layout": layout,
        "require_label": _bool(raw.get("require_label", base.get("require_label", False)), "Label filter"),
        **{gate: _bool(raw.get(gate, base.get(gate, False)), title) for gate, title in GATES.items()},
        "steering": steering.strip(),
        "guardrails": _lines(raw.get("guardrails", base.get("guardrails", [])), "guardrails for all workers"),
        "access": raw.get("access", base.get("access", "owners")),
        "allowlist": validate_allowlist(raw.get("allowlist", base.get("allowlist", []))),
    }
    if out["access"] not in ACCESS:
        raise ValidationError("choose who can get the squad to work")
    for role in ROLES:
        out[role] = validate_engineer(raw.get(role, {}), role, base.get(role))
    return out


def validate_name(value: Any) -> str:
    """A line's display name. It also names the dashboard folder its sessions go in."""
    name = " ".join(value.split()) if isinstance(value, str) else ""
    if not name or len(name) > 60 or any(c in name for c in "<>`"):
        raise ValidationError("squad name must be 1-60 plain characters")
    return name


def check_conflicts(line_id: str, line: dict[str, Any], others: list[dict[str, Any]]) -> None:
    """Two lines on one repository would double-process its issues or PRs, and two
    lines with one name would share a session folder."""
    for other in others:
        if other["id"] == line_id:
            continue
        if other["name"].casefold() == line["name"].casefold():
            raise ValidationError(f"another squad is already called “{other['name']}”")
        if other["issue_repo"].casefold() == line["issue_repo"].casefold():
            raise ValidationError(
                f"{line['issue_repo']} is already the issue tracker for “{other['name']}”"
            )
        shared = {r.casefold() for r in other["code_repos"]} & {r.casefold() for r in line["code_repos"]}
        if shared:
            raise ValidationError(
                f"{sorted(shared)[0]} is already a code repository of “{other['name']}”"
            )


def new_line(fields: dict[str, Any]) -> dict[str, Any]:
    now = utc_now()
    line_id = new_line_id()
    fields = {**deepcopy(fields), "clone_layout": "owner"}
    fields["workspace"] = fields.get("workspace") or default_workspace(line_id)
    return {"id": line_id, **fields, "running": False, "created_at": now, "updated_at": now}


def _upgrade_record(rec: dict[str, Any]) -> dict[str, Any]:
    """Accept a v0.2/v0.3 record: interval per engineer, ``builder`` for the developer, no analyst."""
    out = {k: rec[k] for k in ("name", "code_repos", "issue_repo", "interval_secs", "workspace", "clone_layout",
                               "require_label", "steering", "guardrails", "access", "allowlist", *GATES) if k in rec}
    rec = {**rec, "developer": rec.get("developer") or rec.get("builder") or {}}
    if "workspace" not in out:
        # Before v0.8 each member had its own workspace and clones sat at <workspace>/<repo>.
        # Keep the developer's, so the clones and worktrees already there stay in use.
        old = next((rec[r].get("workspace") for r in ("developer", "reviewer", "analyst")
                    if isinstance(rec.get(r), dict) and rec[r].get("workspace")), None)
        out["workspace"] = old or LEGACY_WORKSPACE
        out["clone_layout"] = "name"
    if "access" not in out:
        # Before v1.10 each member had its own approvers, blank meaning the repo owner.
        # Their union becomes the squad's whitelist, which always includes the owners.
        legacy = [a for r in ROLES if isinstance(rec.get(r), dict)
                  for a in (rec[r].get("approvers") or []) if isinstance(a, str)]
        out["access"] = "list" if legacy else "owners"
        out["allowlist"] = list(dict.fromkeys(legacy))
    for role in ROLES:
        eng = dict(rec.get(role) or {})
        old = eng.pop("interval_secs", None)
        if "interval_secs" not in out and old is not None:
            out["interval_secs"] = old
        out[role] = {k: v for k, v in eng.items() if k in default_engineer(role)}
    return out


def load_document(raw: Any, legacy: Any = None) -> dict[str, Any]:
    """Read the stored document. A v0.1 single-repo settings record becomes one line."""
    if isinstance(raw, dict) and raw.get("version") == SCHEMA and isinstance(raw.get("lines"), dict):
        lines: dict[str, Any] = {}
        for key, rec in raw["lines"].items():
            if not isinstance(rec, dict) or not _LINE_ID.fullmatch(str(key)):
                continue
            try:
                fields = validate_line(_upgrade_record(rec))
            except (ValidationError, KeyError):
                continue
            lines[key] = {
                "id": key, **fields,
                "running": bool(rec.get("running")),
                "created_at": str(rec.get("created_at") or ""),
                "updated_at": str(rec.get("updated_at") or ""),
            }
        return {"version": SCHEMA, "lines": lines, "legacy_line": raw.get("legacy_line") if raw.get("legacy_line") in lines else None}

    doc: dict[str, Any] = {"version": SCHEMA, "lines": {}, "legacy_line": None}
    if isinstance(legacy, dict) and legacy.get("version") == 1 and legacy.get("repo"):
        try:
            repo = validate_repo(legacy["repo"])
            engineers = {}
            legacy = {**legacy, "developer": legacy.get("builder")}
            for role in ROLES:
                old = legacy.get(role) if isinstance(legacy.get(role), dict) else {}
                known = {k: v for k, v in old.items() if k in default_engineer(role) and k != "running"}
                engineers[role] = known
            b = legacy.get("developer") if isinstance(legacy.get("developer"), dict) else {}
            line = new_line(validate_line({"code_repos": [repo], "issue_repo": repo,
                                           "interval_secs": b.get("interval_secs", DEFAULT_INTERVAL), **engineers}))
            line.update(workspace=b.get("workspace") or LEGACY_WORKSPACE, clone_layout="name")
            doc["lines"][line["id"]] = line
            doc["legacy_line"] = line["id"]
        except ValidationError:
            pass
    return doc


def _part(line: dict[str, Any], role: str) -> dict[str, Any]:
    """One engineer's message: the JSON contract at the top of its script."""
    e = line[role]
    msg: dict[str, Any] = {
        "issue_repo": line["issue_repo"],
        "code_repos": line["code_repos"],
        "folder": line["name"],
        "name": e["name"],
        "access": line.get("access", "owners"),
        "allowlist": line.get("allowlist", []),
        "agent": e["agent"],
        "model": e["model"],
        "workspace": line["workspace"],
        "clone_layout": line["clone_layout"],
        "require_label": line["require_label"],
        "poll_secs": line["interval_secs"],
        "steering": e["steering"],
        "guardrails": e["guardrails"],
        # Who is in the squad and which people's steps are bypassed: every worker's roster.
        "squad": {"workers": list(ROLES), **{gate: bool(line.get(gate)) for gate in GATES}},
        "shared_steering": line.get("steering", ""),
        "shared_guardrails": line.get("guardrails", []),
    }
    if role in LIMITS:
        key = LIMITS[role][0]
        msg[key] = e[key]
    for gate, owner in GATE_OWNER.items():
        if owner == role:
            msg[gate] = line[gate]
    return msg


def script_message(line: dict[str, Any], debug: dict[str, Any] | None = None) -> str:
    """The job message line_tick.py reads: each persona's own message.

    *debug* (see backend/debug.py) is added to every part while debug mode is on."""
    parts = {role: _part(line, role) for role in ROLES}
    if debug:
        for part in parts.values():
            part["debug"] = debug
    return json.dumps(parts, sort_keys=True)
