"""The More > About page: the app's name and version, read from its manifest.

The manifest is read on every request, so the page shows whatever version is
installed rather than a number copied into the code.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

MANIFEST = Path(__file__).resolve().parents[1] / "app.json"


def about(manifest: Path = MANIFEST) -> dict[str, Any]:
    try:
        data = json.loads(manifest.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise RuntimeError(f"could not read the app manifest ({type(exc).__name__})") from exc
    if not isinstance(data, dict):
        raise RuntimeError("the app manifest is not a JSON object")

    def text(key: str) -> str:
        value = data.get(key)
        return value.strip()[:500] if isinstance(value, str) else ""

    return {
        "name": text("name"),
        "display_name": text("displayName") or text("name"),
        "version": text("version"),
        "description": text("description"),
        "author": text("author"),
    }
