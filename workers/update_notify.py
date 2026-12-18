"""Bell note when a newer Delivery Squad is available, once per version.

A Kiro Crew script cron (no model turn, no network), ``delivery-squad:update-notify``.
The app's backend checks for a new version every 6 hours and saves the result;
this job reads that file every hour. Its message is JSON:

  {"cache": "<data>/update-check.json", "ledger": "<data>/update-notified.json"}

When the saved check names a version newer than the one installed, and the
ledger has not announced that version yet, it records the version in the
ledger FIRST and only then reports, so a ledger it cannot write never turns into
the same note on every run. A later version announces again; nothing repeats.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

from kiro_crew.cron_script import Report, Skip

APP_JSON = Path(__file__).resolve().parents[1] / "app.json"
_VERSION = re.compile(r"^v?(\d+(?:\.\d+){0,3})$")


def _key(v) -> tuple[int, ...] | None:
    m = _VERSION.match(str(v or "").strip())
    if not m:
        return None
    parts = tuple(int(p) for p in m.group(1).split("."))
    return parts + (0,) * (4 - len(parts))


def _read(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def run(ctx) -> None:
    try:
        spec = json.loads(ctx.message)
    except ValueError as exc:
        raise RuntimeError(f"job message is not JSON: {exc}") from exc
    cache, ledger = Path(str(spec.get("cache") or "")), Path(str(spec.get("ledger") or ""))
    if not cache.name or not ledger.name:
        raise RuntimeError('job message needs "cache" and "ledger" paths')

    latest = _read(cache).get("latest")
    installed = _read(APP_JSON).get("version")
    new, have = _key(latest), _key(installed)
    if new is None or have is None or new <= have:
        raise Skip()  # nothing newer, or nothing checked yet
    if _read(ledger).get("announced") == latest:
        raise Skip()  # already told the owner about this one

    try:
        tmp = ledger.with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump({"announced": latest}, fh)
        os.replace(tmp, ledger)
    except OSError:
        raise Skip()  # no note rather than the same note every hour

    raise Report(f"Delivery Squad {latest} is available (you have {installed}). "
                 "Open Delivery Squad, then More > About, to update.")
