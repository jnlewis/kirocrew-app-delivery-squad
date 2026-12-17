"""Turn a squad tick's error text into a short sentence, and read its recent failures.

A failed tick raises one error that names each member that failed, as
``analyst: RuntimeError: ...; developer: RuntimeError: ...`` (see
``workers/line_tick.py``). The squads page shows a plain summary of it, and
"View error" shows the full text of the recent failed checks.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MEMBERS = ("analyst", "developer", "reviewer")
_PART = re.compile(r"(?:^|;\s*)(analyst|developer|reviewer):\s*", re.IGNORECASE)
_EXC = re.compile(r"^(?:[A-Z][A-Za-z]*(?:Error|Exception)):\s*")

# Checked in order; the first group whose words appear in a member's message wins.
_KINDS = (
    ("network", ("error connecting to", "could not resolve host", "name resolution", "network is unreachable",
                 "connection refused", "connection reset", "timed out", "tls handshake", "no route to host")),
    ("cli", ("gh cli not found",)),
    ("auth", ("bad credentials", "http 401", "gh auth login", "not logged in", "authentication")),
    ("rate", ("rate limit",)),
    ("permission", ("http 403", "resource not accessible", "must have admin", "permission")),
    ("not_found", ("http 404", "not found")),
)
_SENTENCES = {
    "network": "Couldn't reach GitHub. Check this machine's internet connection.",
    "cli": "The GitHub CLI isn't installed on the machine running Kiro Crew.",
    "auth": "GitHub sign-in failed. Run gh auth login on the machine running Kiro Crew.",
    "rate": "GitHub's API rate limit was reached. It resets within the hour.",
    "permission": "The gh account doesn't have permission for something the squad needed.",
    "not_found": "A repository wasn't found, or the gh account can't see it.",
}


def _clean(message: str) -> str:
    message = message.strip()
    while _EXC.match(message):
        message = _EXC.sub("", message, count=1).strip()
    return message


def split_error(text: str | None) -> list[dict[str, str]]:
    """One entry per member that failed: ``{"member": "analyst", "message": ...}``.
    Text that names no member comes back as a single entry with member ``""``."""
    text = _clean(text or "")
    if not text:
        return []
    # The tick appends what other members did, after " (also: ...)"; that is not an error.
    text = text.split(" (also: ", 1)[0]
    starts = list(_PART.finditer(text))
    if not starts:
        return [{"member": "", "message": text}]
    parts = []
    for i, m in enumerate(starts):
        end = starts[i + 1].start() if i + 1 < len(starts) else len(text)
        parts.append({"member": m.group(1).lower(), "message": _clean(text[m.end():end].rstrip("; "))})
    return parts


def kind_of(message: str) -> str:
    low = message.lower()
    for kind, words in _KINDS:
        if any(w in low for w in words):
            return kind
    return "other"


def summarize(text: str | None, *, auto_paused: bool = False) -> str | None:
    """A plain sentence for the squads page, or None when there is no error."""
    parts = split_error(text)
    if not parts:
        return None
    sentences: list[str] = []
    for part in parts:
        kind = kind_of(part["message"])
        if kind in _SENTENCES:
            sentence = _SENTENCES[kind]
        else:
            who = part["member"].capitalize() or "The check"
            first = re.split(r"(?<=[.!?])\s|\n", part["message"], maxsplit=1)[0][:140]
            sentence = f"{who} failed: {first}"
        if sentence not in sentences:
            sentences.append(sentence)
    summary = " ".join(sentences[:2]) + (" There were other errors too." if len(sentences) > 2 else "")
    if auto_paused:
        return f"{summary} Press Start to resume."  # the page already says it auto-paused
    return f"The last check failed. {summary}"


# ── recent failures ──────────────────────────────────────────────────────────

MAX_FAILURES = 10
_SCAN_RUNS = 200


def _history_file(job_id: str) -> Path | None:
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", job_id or ""):
        return None
    try:
        from kiro_crew.config.paths import config_dir

        base = Path(config_dir())
    except Exception:
        base = Path.home() / ".kiro" / "crew"
    return base / "cron-history" / f"{job_id}.jsonl"


def _iso(ts: Any) -> str | None:
    if isinstance(ts, bool) or not isinstance(ts, (int, float)):
        return None
    return datetime.fromtimestamp(ts, timezone.utc).isoformat().replace("+00:00", "Z")


def recent_failures(job_id: str | None) -> dict[str, Any]:
    """The squad's recent failed checks, newest first, read from Kiro Crew's run history
    (read-only). Also says when the last successful check after them ran, if any."""
    path = _history_file(job_id or "")
    if path is None or not path.is_file():
        return {"failures": [], "recovered_at": None, "available": False}
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()[-_SCAN_RUNS:]
    except OSError:
        return {"failures": [], "recovered_at": None, "available": False}
    runs = []
    for line in lines:
        try:
            row = json.loads(line)
        except ValueError:
            continue  # a run being written right now
        if isinstance(row, dict):
            runs.append(row)
    runs.reverse()
    recovered_at = None
    failures = []
    for row in runs:
        failed = row.get("status") not in ("success", "skipped", "skip", "running")
        if not failed:
            if not failures and recovered_at is None:
                recovered_at = _iso(row.get("finished_at") or row.get("started_at"))
            continue
        error = str(row.get("error") or row.get("summary") or "").strip()
        failures.append({
            "at": _iso(row.get("started_at")),
            "error": error[:8000],
            "parts": split_error(error),
            "summary": summarize(error),
        })
        if len(failures) >= MAX_FAILURES:
            break
    return {"failures": failures, "recovered_at": recovered_at, "available": True}
