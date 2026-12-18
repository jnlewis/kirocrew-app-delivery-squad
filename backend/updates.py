"""More > About: check for a newer Delivery Squad, and update to it.

Kiro Crew records where an app was installed from (``installed.json`` beside
``app.json``). Three cases:

- **A git install** (``kirocrew app install <git url>``): the source is a folder
  inside Kiro Crew's own clone, ``<data home>/app-git-checkouts/<repo>-<id>/``.
  Checking fetches the clone's branch and reads ``app.json`` there; after a
  ``--ref <tag>`` install it reads the newest version tag instead. Updating pulls
  that branch (fast-forward only) or checks out the newer tag.
- **A folder install** (``kirocrew app install /path``): checking reads the
  folder's ``app.json``; updating copies the folder as it is. Its git state is
  the owner's own work and is never touched.
- Anything else (a registry install, say) is updated from the App Store.

Updating then runs ``kirocrew app update delivery-squad``, the command the
Update button on the app's page runs. It is started detached because the update
stops and restarts this app, request handler included; the page follows it
through ``status``.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

APP_DIR = Path(__file__).resolve().parents[1]
APP_NAME = "delivery-squad"
GIT_TIMEOUT = 90
UPDATE_STATE = "update-state.json"
UPDATE_LOG = "update.log"
# The last check's result, kept for the badge, the About page and the bell note.
CHECK_CACHE = "update-check.json"
# The version the bell note last announced (written by workers/update_notify.py).
NOTIFY_LEDGER = "update-notified.json"
CHECK_EVERY_SECS = 6 * 3600
NOTIFY_KEY = "update_notify"
NOTIFY_JOB = "delivery-squad:update-notify"
NOTIFY_SCRIPT = "workers/update_notify.py:run"
NOTIFY_EVERY_SECS = 3600
# Kiro Crew's clones run nothing the repository supplies; neither do these git calls.
_GIT_SAFE = ["-c", "core.hooksPath=/dev/null", "-c", "protocol.allow=never",
             "-c", "protocol.https.allow=always", "-c", "protocol.ssh.allow=always"]
_VERSION_TAG = re.compile(r"^v?(\d+(?:\.\d+){0,3})$")


class UpdateError(RuntimeError):
    pass


# ── versions ─────────────────────────────────────────────────────────────────


def version_key(v: str) -> tuple[int, ...] | None:
    m = _VERSION_TAG.match(str(v or "").strip())
    return tuple(int(p) for p in m.group(1).split(".")) if m else None


def is_newer(candidate: str, installed: str) -> bool:
    a, b = version_key(candidate), version_key(installed)
    if a is None or b is None:
        return False
    width = max(len(a), len(b))
    return a + (0,) * (width - len(a)) > b + (0,) * (width - len(b))


def _manifest_version(text: str) -> str:
    try:
        data = json.loads(text)
    except ValueError as exc:
        raise UpdateError("the newer app.json is not valid JSON") from exc
    version = data.get("version") if isinstance(data, dict) else None
    if not isinstance(version, str) or not version.strip():
        raise UpdateError("the newer app.json has no version")
    return version.strip()


# ── where this copy came from ────────────────────────────────────────────────


def _data_home() -> Path:
    try:
        from kiro_crew.config.paths import config_dir

        return Path(config_dir())
    except Exception:
        return Path.home() / ".kiro" / "crew"


def installed_record(app_dir: Path = APP_DIR) -> dict[str, Any]:
    try:
        data = json.loads((app_dir / "installed.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def installed_version(app_dir: Path = APP_DIR) -> str:
    try:
        data = json.loads((app_dir / "app.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    v = data.get("version") if isinstance(data, dict) else ""
    return v if isinstance(v, str) else ""


def _git(cwd: Path, *args: str, timeout: int = GIT_TIMEOUT) -> str:
    git = shutil.which("git")
    if not git:
        raise UpdateError("git is not installed on this computer")
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    try:
        proc = subprocess.run([git, *_GIT_SAFE, "-C", str(cwd), *args], capture_output=True,
                              text=True, timeout=timeout, env=env)
    except subprocess.TimeoutExpired as exc:
        raise UpdateError(f"git {args[0]} took longer than {timeout}s") from exc
    if proc.returncode != 0:
        raise UpdateError(f"git {args[0]} failed: {(proc.stderr or proc.stdout).strip()[:400]}")
    return proc.stdout.strip()


def source_info(app_dir: Path = APP_DIR, data_home: Path | None = None) -> dict[str, Any]:
    """What kind of install this is: ``git`` (Kiro Crew's clone), ``folder`` or ``other``."""
    record = installed_record(app_dir)
    source = str(record.get("source") or "")
    path = Path(source) if source.startswith("/") else None
    if path is None or not path.is_dir():
        return {"kind": "other", "source": source, "origin": record.get("origin") or ""}
    checkouts = (data_home or _data_home()) / "app-git-checkouts"
    try:
        managed = path.resolve().is_relative_to(checkouts.resolve())
    except OSError:
        managed = False
    if not managed:
        return {"kind": "folder", "source": str(path)}
    info: dict[str, Any] = {"kind": "git", "source": str(path)}
    try:
        info["remote"] = _git(path, "remote", "get-url", "origin")
        branch = _git(path, "rev-parse", "--abbrev-ref", "HEAD")
        info["branch"] = "" if branch == "HEAD" else branch
        info["tag"] = "" if info["branch"] else _git(path, "describe", "--tags", "--exact-match", "HEAD")
    except UpdateError as exc:
        info["error"] = str(exc)
    return info


def _app_json_path(source: Path) -> str:
    """app.json's path from the repository root (an app may live in a subfolder)."""
    prefix = _git(source, "rev-parse", "--show-prefix")
    return f"{prefix}app.json"


def _newest_tag(source: Path) -> str:
    rows = _git(source, "ls-remote", "--tags", "--refs", "origin").splitlines()
    tags = [r.split("refs/tags/", 1)[1] for r in rows if "refs/tags/" in r]
    versioned = [t for t in tags if version_key(t)]
    return max(versioned, key=lambda t: version_key(t) + (0,) * (4 - len(version_key(t))), default="")


# ── check ────────────────────────────────────────────────────────────────────


def check(app_dir: Path = APP_DIR, data_home: Path | None = None) -> dict[str, Any]:
    installed = installed_version(app_dir)
    info = source_info(app_dir, data_home)
    out: dict[str, Any] = {"installed": installed, "latest": None, "update_available": False,
                           "source": info, "checked_at": time.time(), "error": None}
    try:
        if info["kind"] == "folder":
            out["latest"] = _manifest_version((Path(info["source"]) / "app.json").read_text(encoding="utf-8"))
        elif info["kind"] == "git":
            if info.get("error"):
                raise UpdateError(info["error"])
            source = Path(info["source"])
            if info.get("branch"):
                _git(source, "fetch", "--quiet", "origin", info["branch"])
                out["latest"] = _manifest_version(_git(source, "show", f"FETCH_HEAD:{_app_json_path(source)}"))
            else:
                tag = _newest_tag(source)
                if not tag:
                    raise UpdateError("the repository has no version tags to compare with")
                out["latest"] = tag.lstrip("v")
                out["tag"] = tag
        else:
            raise UpdateError("this copy was not installed from a git repository or a folder; "
                              "update it from the App Store")
    except (UpdateError, OSError) as exc:
        out["error"] = str(exc)
        return out
    out["update_available"] = is_newer(out["latest"], installed)
    return out


# ── saved result, background checks, bell notes ──────────────────────────────


def _write(path: Path, data: dict[str, Any]) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(data, fh)
    os.replace(tmp, path)


def check_and_save(data_dir: Any, app_dir: Path = APP_DIR, data_home: Path | None = None) -> dict[str, Any]:
    """Check now and save the result, so the badge and the bell note can read it."""
    result = check(app_dir, data_home)
    if data_dir:
        folder = Path(data_dir)
        folder.mkdir(parents=True, exist_ok=True)
        _write(folder / CHECK_CACHE, result)
    return result


def saved(data_dir: Any, app_dir: Path = APP_DIR) -> dict[str, Any] | None:
    """The last saved check, compared with the version installed now (an update
    since that check means the newer version may already be here)."""
    try:
        data = json.loads((Path(data_dir) / CHECK_CACHE).read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return None
    if not isinstance(data, dict):
        return None
    installed = installed_version(app_dir)
    latest = data.get("latest") if isinstance(data.get("latest"), str) else None
    return {**data, "installed": installed,
            "update_available": bool(latest and not data.get("error") and is_newer(latest, installed))}


def check_due(data_dir: Any, now: float | None = None) -> bool:
    last = (saved(data_dir) or {}).get("checked_at")
    if isinstance(last, bool) or not isinstance(last, (int, float)):
        return True
    return (now or time.time()) - last >= CHECK_EVERY_SECS


def notify_on(storage: Any) -> bool:
    """Bell notes about new versions are on unless the owner turned them off."""
    raw = storage.get(NOTIFY_KEY) if storage is not None else None
    return not (isinstance(raw, dict) and raw.get("on") is False)


def set_notify(storage: Any, on: bool) -> None:
    storage.set(NOTIFY_KEY, {"on": bool(on)})


def notify_message(data_dir: Any) -> str:
    """The update-notify job's message: where the saved check and the ledger live."""
    folder = Path(data_dir)
    return json.dumps({"cache": str(folder / CHECK_CACHE), "ledger": str(folder / NOTIFY_LEDGER)})


# ── update ───────────────────────────────────────────────────────────────────


def _cli() -> list[str]:
    """The kirocrew command: this gateway's own Python, else the launcher on PATH."""
    exe = sys.executable
    if exe and Path(exe).is_file():
        return [exe, "-m", "kiro_crew"]
    found = shutil.which("kirocrew")
    if found:
        return [found]
    raise UpdateError("could not find the kirocrew command")


def _read_state(data_dir: Path) -> dict[str, Any]:
    try:
        state = json.loads((data_dir / UPDATE_STATE).read_text(encoding="utf-8"))
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def _alive(pid: Any) -> bool:
    if not isinstance(pid, int) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    try:  # a finished child we started stays a zombie until reaped
        done, _ = os.waitpid(pid, os.WNOHANG)
        return done == 0
    except ChildProcessError:
        return True


def start(data_dir: Any, app_dir: Path = APP_DIR, data_home: Path | None = None) -> dict[str, Any]:
    """Bring the source up to date, then start ``kirocrew app update`` detached."""
    if not data_dir:
        raise UpdateError("the app data folder is unavailable")
    data = Path(data_dir)
    data.mkdir(parents=True, exist_ok=True)
    running = _read_state(data)
    if running.get("finished_at") is None and _alive(running.get("pid")):
        raise UpdateError("an update is already running")

    found = check(app_dir, data_home)
    if found["error"]:
        raise UpdateError(found["error"])
    if not found["update_available"]:
        raise UpdateError(f"Delivery Squad {found['installed']} is already the latest version")
    info = found["source"]
    steps = []
    if info["kind"] == "git":
        source = Path(info["source"])
        if info.get("branch"):
            _git(source, "pull", "--ff-only", "--quiet", "origin", info["branch"], timeout=180)
            steps.append(f"git pull {info['branch']}")
        else:
            tag = found["tag"]
            _git(source, "fetch", "--quiet", "--depth", "1", "origin", "tag", tag, timeout=180)
            _git(source, "checkout", "--quiet", "--detach", tag)
            steps.append(f"git checkout {tag}")

    cmd = [*_cli(), "app", "update", APP_NAME]
    log = data / UPDATE_LOG
    with open(log, "w", encoding="utf-8") as fh:
        fh.write(f"$ kirocrew app update {APP_NAME}\n")
        fh.flush()
        proc = subprocess.Popen(cmd, stdout=fh, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                cwd=str(data), start_new_session=True, close_fds=True)
    state = {"pid": proc.pid, "from": found["installed"], "to": found["latest"], "steps": steps,
             "started_at": time.time(), "finished_at": None}
    (data / UPDATE_STATE).write_text(json.dumps(state), encoding="utf-8")
    return status(data, app_dir)


def status(data_dir: Any, app_dir: Path = APP_DIR) -> dict[str, Any]:
    data = Path(data_dir) if data_dir else None
    state = _read_state(data) if data else {}
    installed = installed_version(app_dir)
    try:
        log = (data / UPDATE_LOG).read_text(encoding="utf-8", errors="replace")[-6000:] if data else ""
    except OSError:
        log = ""
    if not state:
        return {"state": "idle", "installed": installed, "log": ""}
    running = state.get("finished_at") is None and _alive(state.get("pid"))
    if running:
        phase = "running"
    elif is_newer(installed, state.get("from", "")) or installed == state.get("to"):
        phase = "updated"
    else:
        phase = "failed"
    if not running and state.get("finished_at") is None and data:
        state["finished_at"] = time.time()
        try:
            (data / UPDATE_STATE).write_text(json.dumps(state), encoding="utf-8")
        except OSError:
            pass
    return {"state": phase, "installed": installed, "from": state.get("from"), "to": state.get("to"),
            "steps": state.get("steps", []), "started_at": state.get("started_at"), "log": log}
