"""The event log behind the More > Logs page.

Each squad check is one Kiro Crew run of ``workers/line_tick.py``. Kiro Crew keeps
the last 100 runs per schedule in its run history, with the end of each run's
output (redacted). The scripts write one ``DSQ-EVENT <json>`` line per GitHub
call, session message and member result, so this module copies new runs from
that history into the app's own log (``data_dir/events.jsonl``), where they
outlive the history's 100-run window, and answers the Logs page's queries.

Nothing here writes to GitHub or to Kiro Crew; it only reads the run history.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .errors import _history_file, split_error, summarize

EVENT_PREFIX = "DSQ-EVENT "
LOG_NAME = "events.jsonl"
STATE_NAME = "events-state.json"
KEEP_DAYS = 14
KEEP_CHECKS = 5000
_LOCK = threading.Lock()


def _iso(ts: Any) -> str | None:
    if isinstance(ts, bool) or not isinstance(ts, (int, float)):
        return None
    return datetime.fromtimestamp(ts, timezone.utc).isoformat().replace("+00:00", "Z")


def parse_events(trace: str) -> list[dict[str, Any]]:
    """The event lines in a run's captured output, in the order they were written."""
    events = []
    for line in (trace or "").splitlines():
        line = line.strip()
        if not line.startswith(EVENT_PREFIX):
            continue
        try:
            row = json.loads(line[len(EVENT_PREFIX):])
        except ValueError:
            continue  # cut off by the output limit
        if isinstance(row, dict) and isinstance(row.get("kind"), str):
            events.append(row)
    return events


def _outcome(row: dict[str, Any], events: list[dict[str, Any]]) -> str:
    if row.get("status") != "success":
        return "failed"
    if any(e.get("kind") == "member" and e.get("outcome") == "failed" for e in events):
        return "failed"
    if row.get("summary") or any(e.get("kind") == "member" and e.get("outcome") == "acted" for e in events):
        return "acted"
    return "idle"


def check_from_run(row: dict[str, Any], squad_id: str, squad_name: str) -> dict[str, Any]:
    events = parse_events(str(row.get("trace") or ""))
    error = str(row.get("error") or "").strip()
    outcome = _outcome(row, events)
    return {
        "run_id": str(row.get("run_id") or ""),
        "squad_id": squad_id,
        "squad_name": squad_name,
        "at": _iso(row.get("started_at")),
        "ts": row.get("started_at") if isinstance(row.get("started_at"), (int, float)) else 0,
        "duration_ms": row.get("duration_ms") if isinstance(row.get("duration_ms"), int) else None,
        "trigger": str(row.get("trigger") or ""),
        "outcome": outcome,
        "summary": str(row.get("summary") or "").strip()[:600],
        "error": error[:8000],
        "error_summary": summarize(error) if error else None,
        "error_parts": split_error(error) if error else [],
        "events": [
            {**{k: v for k, v in e.items() if k != "t"}, "at": _iso(e.get("t"))}
            for e in events
        ],
        # Runs from before v1.4 carry no event lines; the page says so.
        "has_events": bool(events),
        # Kiro Crew keeps only the end of a long output and marks the cut with "...".
        "truncated": str(row.get("trace") or "").startswith("...\n"),
    }


class EventLog:
    def __init__(self, data_dir: Any):
        if not data_dir:
            raise RuntimeError("app data directory is unavailable")
        self.dir = Path(data_dir)
        self.path = self.dir / LOG_NAME
        self.state_path = self.dir / STATE_NAME

    # ── storage ──

    def _state(self) -> dict[str, Any]:
        try:
            state = json.loads(self.state_path.read_text(encoding="utf-8"))
            return state if isinstance(state, dict) else {}
        except (OSError, ValueError):
            return {}

    def _write_owner_only(self, path: Path, text: str) -> None:
        tmp = path.with_suffix(path.suffix + ".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp, path)

    def _read_checks(self) -> list[dict[str, Any]]:
        try:
            lines = self.path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return []
        out = []
        for line in lines:
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if isinstance(row, dict):
                out.append(row)
        return out

    # ── ingest ──

    def ingest(self, squads: list[dict[str, Any]]) -> int:
        """Copy runs that are new since the last call from Kiro Crew's run history.

        ``squads`` is ``[{"id", "name", "job_id"}]`` for every squad with a schedule.
        Returns the number of checks added.
        """
        with _LOCK:
            self.dir.mkdir(parents=True, exist_ok=True)
            state = self._state()
            seen: dict[str, float] = state.get("last_ts") if isinstance(state.get("last_ts"), dict) else {}
            added: list[dict[str, Any]] = []
            for squad in squads:
                job_id = squad.get("job_id")
                path = _history_file(job_id or "")
                if not path or not path.is_file():
                    continue
                since = float(seen.get(job_id, 0) or 0)
                newest = since
                try:
                    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
                except OSError:
                    continue
                for line in lines:
                    try:
                        row = json.loads(line)
                    except ValueError:
                        continue  # a run still being written
                    ts = row.get("started_at") if isinstance(row, dict) else None
                    if not isinstance(ts, (int, float)) or ts <= since or row.get("status") == "running":
                        continue
                    added.append(check_from_run(row, squad["id"], squad["name"]))
                    newest = max(newest, ts)
                seen[job_id] = newest
            if added:
                added.sort(key=lambda c: c["ts"])
                with open(self.path, "a", encoding="utf-8", opener=lambda p, f: os.open(p, f, 0o600)) as fh:
                    for check in added:
                        fh.write(json.dumps(check, separators=(",", ":")) + "\n")
                self._prune_unlocked()
            self._write_owner_only(self.state_path, json.dumps({"last_ts": seen, "ingested_at": time.time()}))
            return len(added)

    def _prune_unlocked(self) -> None:
        checks = self._read_checks()
        cutoff = time.time() - KEEP_DAYS * 86400
        kept = [c for c in checks if (c.get("ts") or 0) >= cutoff][-KEEP_CHECKS:]
        if len(kept) != len(checks):
            self._write_owner_only(self.path, "".join(json.dumps(c, separators=(",", ":")) + "\n" for c in kept))

    # ── query ──

    def query(self, *, squad_id: str = "", show: str = "all", q: str = "",
              before: float | None = None, limit: int = 50) -> dict[str, Any]:
        with _LOCK:
            checks = self._read_checks()
            state = self._state()
        needle = q.strip().lower()
        rows = []
        for check in reversed(checks):
            if before is not None and (check.get("ts") or 0) >= before:
                continue
            if squad_id and check.get("squad_id") != squad_id:
                continue
            if show == "activity" and check.get("outcome") == "idle":
                continue
            if show == "failed" and check.get("outcome") != "failed":
                continue
            if needle and needle not in json.dumps(check).lower():
                continue
            rows.append(check)
            if len(rows) > limit:
                break
        more = len(rows) > limit
        rows = rows[:limit]
        return {
            "checks": rows,
            "next_before": rows[-1]["ts"] if more and rows else None,
            "ingested_at": _iso(state.get("ingested_at")),
            "total": len(checks),
            "keep_days": KEEP_DAYS,
        }


