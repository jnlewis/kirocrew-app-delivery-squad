"""Debug mode: full records of what each check did, for troubleshooting.

While debug mode is on, each squad's job message carries
``{"debug": {"until": <unix time>, "dirs": [...]}}`` and the member scripts append
full records to ``<dir>/<UTC date>.jsonl`` (see ``workers/squad_common.py``):
every gh command with its input and whole response, each issue and PR a member
looked at with why it acted, waited or skipped, and each prompt it sent.

The first folder is the app's data folder. The squad's workspace is the
fallback for a host whose sandbox does not let scripts write there.
Debug mode turns itself off after ``DEBUG_HOURS``; files older than
``KEEP_DAYS`` are deleted.
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

KEY = "debug"
DEBUG_HOURS = 24
KEEP_DAYS = 3
SUBDIR = ".delivery-squad-debug"
MAX_RECORDS = 2000
MAX_RESPONSE_BYTES = 6 * 1024 * 1024


def _iso(ts: float | None) -> str | None:
    if ts is None:
        return None
    return datetime.fromtimestamp(ts, timezone.utc).isoformat().replace("+00:00", "Z")


def until(storage: Any, now: float | None = None) -> float | None:
    """When debug mode ends, or None when it is off."""
    raw = storage.get(KEY) if storage is not None else None
    end = raw.get("until") if isinstance(raw, dict) else None
    if isinstance(end, bool) or not isinstance(end, (int, float)):
        return None
    return float(end) if end > (now or time.time()) else None


def set_mode(storage: Any, on: bool, now: float | None = None) -> float | None:
    end = (now or time.time()) + DEBUG_HOURS * 3600 if on else None
    storage.set(KEY, {"until": end})
    return end


def dirs(data_dir: Any, line: dict[str, Any]) -> list[str]:
    out = []
    if data_dir:
        out.append(str(Path(data_dir) / "debug" / line["id"]))
    if line.get("workspace"):
        out.append(str(Path(str(line["workspace"])).expanduser() / SUBDIR))
    return out


def spec(storage: Any, data_dir: Any, line: dict[str, Any]) -> dict[str, Any] | None:
    """The ``debug`` part of a squad's job message, or None when debug mode is off."""
    end = until(storage)
    return {"until": round(end), "dirs": dirs(data_dir, line)} if end else None


def state(storage: Any) -> dict[str, Any]:
    end = until(storage)
    return {"on": end is not None, "until": _iso(end), "hours": DEBUG_HOURS, "keep_days": KEEP_DAYS}


def _day_files(folders: list[str], start: float, end: float) -> list[Path]:
    days = set()
    d = datetime.fromtimestamp(start, timezone.utc).date()
    last = datetime.fromtimestamp(end, timezone.utc).date()
    while d <= last:
        days.add(d.isoformat())
        d += timedelta(days=1)
    return [Path(f) / f"{day}.jsonl" for f in folders for day in sorted(days)]


def read(folders: list[str], start: float, end: float) -> dict[str, Any]:
    """Debug records written between *start* and *end* (unix seconds), oldest first."""
    records: list[dict[str, Any]] = []
    size = 0
    cut = False
    for path in _day_files(folders, start, end):
        try:
            lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            continue
        for line in lines:
            try:
                row = json.loads(line)
            except ValueError:
                continue
            t = row.get("t") if isinstance(row, dict) else None
            if not isinstance(t, (int, float)) or not (start <= t <= end):
                continue
            size += len(line)
            if len(records) >= MAX_RECORDS or size > MAX_RESPONSE_BYTES:
                cut = True
                break
            row["at"] = _iso(t)
            records.append(row)
    records.sort(key=lambda r: r["t"])
    return {"records": records, "cut": cut}


def prune(folders: list[str], now: float | None = None) -> int:
    """Delete debug files older than KEEP_DAYS. Returns how many went."""
    cutoff = (datetime.fromtimestamp(now or time.time(), timezone.utc) - timedelta(days=KEEP_DAYS)).date().isoformat()
    gone = 0
    for folder in folders:
        try:
            files = list(Path(folder).glob("????-??-??.jsonl"))
        except OSError:
            continue
        for f in files:
            if f.stem < cutoff:
                try:
                    f.unlink()
                    gone += 1
                except OSError:
                    pass
    return gone
