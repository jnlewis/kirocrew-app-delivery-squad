"""One tick of an assembly line: the analyst's poll, the developer's, the reviewer's, the release
manager's, then the technical product manager's.

A Kiro Crew script cron (no model turn). The job message carries each persona's
own message, the JSON each persona script reads:

  {"analyst": {...}, "developer": {...}, "reviewer": {...}}

They run in flow order, so a hand-off made in one part (stories ready, a PR marked
`agent: needs-review`) is picked up by the next part in the same tick. Each script
only reads GitHub and sends prompts to dashboard sessions; agent work runs on the
gateway and never blocks a tick.

A failure in one part does not skip the others. When any part fails the tick
raises, so Kiro Crew records the error (prefixed with the persona) and counts it
toward its auto-pause; what the other parts did is included in the error text.
A message from v0.3 (`builder` instead of `developer`, no `analyst`) still runs.
"""

from __future__ import annotations

import importlib.util
import json
import sys
import time
from pathlib import Path

from kiro_crew.cron_script import Report, Skip

_HERE = Path(__file__).resolve().parent


def _load(stem: str):
    """Load a sibling script by path. The launcher loads this file by path too,
    so a relative import has no package to resolve against."""
    spec = importlib.util.spec_from_file_location(f"_delivery_squad_{stem}", _HERE / f"{stem}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


PARTS = (
    ("analyst", _load("gh_analyst")),
    ("developer", _load("gh_developer")),
    ("reviewer", _load("gh_reviewer")),
    ("release", _load("gh_release")),
    # Last, so a ticket another worker asked for in this tick is raised in the same tick.
    ("tpm", _load("gh_tpm")),
)
REQUIRED = ("developer", "reviewer")


def run(ctx) -> None:
    try:
        parts = json.loads(ctx.message or "{}")
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"job message is not JSON: {exc}") from exc
    if isinstance(parts, dict) and "developer" not in parts and isinstance(parts.get("builder"), dict):
        parts["developer"] = parts["builder"]
    if not isinstance(parts, dict) or not all(isinstance(parts.get(r), dict) for r in REQUIRED):
        raise RuntimeError('job message needs "developer" and "reviewer" objects')

    reports: list[str] = []
    errors: list[str] = []
    for role, module in PARTS:
        if not isinstance(parts.get(role), dict):
            continue
        started = time.monotonic()
        outcome, detail = "idle", ""
        try:
            module.run(_PartContext(ctx, json.dumps(parts[role])))
        except Skip:
            pass
        except Report as rep:
            detail = str(getattr(rep, "message", rep))
            reports.append(detail)
            outcome = "acted"
        except Exception as exc:  # one persona's failure must not skip the others
            detail = f"{type(exc).__name__}: {str(exc)[:400]}"
            errors.append(f"{role}: {detail}")
            outcome = "failed"
        _event(role, outcome, detail, round((time.monotonic() - started) * 1000))

    if errors:
        done = f" (also: {'; '.join(reports)})" if reports else ""
        raise RuntimeError("; ".join(errors) + done)
    if not reports:
        raise Skip()
    raise Report("\n".join(reports))


def _event(member: str, outcome: str, detail: str, ms: int) -> None:
    record = {"t": round(time.time(), 3), "kind": "member", "member": member,
              "outcome": outcome, "detail": detail[:600], "ms": ms}
    try:
        sys.stdout.write("DSQ-EVENT " + json.dumps(record, separators=(",", ":")) + "\n")
        sys.stdout.flush()
    except Exception:
        pass


class _PartContext:
    """The real script context with ``message`` replaced by one persona's part."""

    def __init__(self, ctx, message: str):
        self._ctx = ctx
        self.message = message

    def __getattr__(self, name):
        return getattr(self._ctx, name)
