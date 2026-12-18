"""Owner-gated routes under /api/apps/delivery-squad."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from typing import Any, Awaitable, Callable

from .config import ValidationError
from .lines import CronUnavailable, GitHubError, NotFound, LineService

logger = logging.getLogger("kirocrew.app.delivery-squad")
_MAX_BODY = 64 * 1024
_RESTORE_DELAY_SECS = 15.0
# Kiro Crew's run history keeps 100 runs per schedule (a few hours at a 2-minute
# interval), and an app reload replaces the schedules, so copy new runs into the
# event log regularly rather than only when the Logs page is open.
_INGEST_EVERY_SECS = 300.0
_FIRST_PASS_SECS = 60.0
_tasks: set[Any] = set()


@dataclass(frozen=True)
class Route:
    method: str
    path: str
    handler: Callable[[Any, Any], Awaitable[Any]]


def _json(body: dict[str, Any], status: int = 200):
    from aiohttp import web

    return web.json_response(body, status=status)


def _error(code: str, message: str, status: int):
    return _json({"error": message, "code": code}, status)


def _route(op: str):
    async def handler(request: Any, ctx: Any):
        gate = getattr(ctx, "require_owner", None)
        if not callable(gate):
            return _error("owner_only", "owner authorization is unavailable", 403)
        denied = await gate(request, f"delivery_squad_{op}")
        if denied is not None:
            return denied
        try:
            if isinstance(getattr(request, "content_length", None), int) and request.content_length > _MAX_BODY:
                raise ValidationError("request body is too large")
            try:
                body = await request.json()
            except Exception:
                body = {}
            if not isinstance(body, dict):
                raise ValidationError("request body must be a JSON object")
            return _json(await getattr(LineService(ctx), op)(body))
        except ValidationError as exc:
            return _error(exc.code, str(exc), 400)
        except NotFound:
            return _error("not_found", "That squad no longer exists. Reload the page.", 404)
        except (CronUnavailable, PermissionError):
            return _error(
                "cron_permission_required",
                "Cron access is not approved for Delivery Squad. Approve the app's pending "
                "permissions on its app details page, then retry.",
                403,
            )
        except GitHubError as exc:
            return _error("github_unavailable", str(exc), 502)
        except Exception as exc:  # fail closed without host details
            logger.exception("delivery-squad %s failed", op)
            return _error("backend_failure", f"{op} failed ({type(exc).__name__}): {exc}"[:300], 500)

    handler.__name__ = f"handle_{op}"
    return handler


def _schedule_restore(ctx: Any) -> None:
    """Kiro Crew removes app-owned jobs while it reloads an app, so recreate
    the ones the owner had started once the reload settles."""
    if getattr(ctx, "cron", None) is None or getattr(ctx, "storage", None) is None:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return

    async def restore() -> None:
        await asyncio.sleep(_RESTORE_DELAY_SECS)
        try:
            restored = await LineService(ctx).restore()
            if restored:
                logger.info("delivery-squad restored schedules: %s", ", ".join(restored))
        except Exception:
            logger.exception("delivery-squad restore failed")

    task = loop.create_task(restore())
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


def _schedule_ingest(ctx: Any) -> None:
    if getattr(ctx, "cron", None) is None or not getattr(ctx, "data_dir", None):
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return

    async def ingest() -> None:
        first = True
        while True:
            # The first pass comes a minute after start, so a new version is noticed soon.
            await asyncio.sleep(_FIRST_PASS_SECS if first else _INGEST_EVERY_SECS)
            first = False
            try:
                service = LineService(ctx)
                await service.ingest_events()
                await service.prune_debug()
                await service.background_update_check()
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.debug("delivery-squad event ingest failed", exc_info=True)

    task = loop.create_task(ingest())
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


def register_routes(ctx: Any) -> list[Route]:
    _schedule_restore(ctx)
    _schedule_ingest(ctx)
    return [
        Route("POST", "/state", _route("state")),
        Route("POST", "/repos", _route("repos")),
        Route("POST", "/models", _route("models")),
        Route("POST", "/create", _route("create")),
        Route("POST", "/edit", _route("update")),
        Route("POST", "/rename", _route("rename")),
        Route("POST", "/tasks", _route("tasks")),
        Route("POST", "/errors", _route("errors")),
        Route("POST", "/logs", _route("logs")),
        Route("POST", "/about", _route("about")),
        Route("POST", "/version_check", _route("version_check")),
        Route("POST", "/self_update", _route("self_update")),
        Route("POST", "/update_status", _route("update_status")),
        Route("POST", "/update_notify", _route("update_notify")),
        Route("POST", "/debug", _route("debug")),
        Route("POST", "/debug_log", _route("debug_log")),
        Route("POST", "/delete", _route("delete")),
        Route("POST", "/start", _route("start")),
        Route("POST", "/stop", _route("stop")),
        Route("POST", "/run_now", _route("run_now")),
    ]
