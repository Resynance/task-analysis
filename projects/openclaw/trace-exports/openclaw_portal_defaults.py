"""Optional static config for export scripts (see openclaw_portal_defaults.example.json)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple

DEFAULTS_BASENAME = "openclaw_portal_defaults.json"


@dataclass(frozen=True)
class OpenclawExportDefaults:
    portal_project_id: Optional[str]
    team_id: Optional[str]
    supabase_url: Optional[str]
    supabase_anon_key: Optional[str]


def read_openclaw_export_defaults(script_file: str) -> OpenclawExportDefaults:
    """
    Load optional keys from JSON next to the calling script.
    Used as fallback when CLI flags and process env omit values (e.g. Next.js subprocess
    without shell profile–injected OPENCLAW_*).
    """
    empty = OpenclawExportDefaults(None, None, None, None)
    path = Path(script_file).resolve().parent / DEFAULTS_BASENAME
    if not path.is_file():
        return empty
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return empty
    if not isinstance(raw, dict):
        return empty

    def _str_field(key: str) -> Optional[str]:
        v = raw.get(key)
        if v is None:
            return None
        if not isinstance(v, str):
            return None
        s = v.strip()
        return s or None

    return OpenclawExportDefaults(
        portal_project_id=_str_field("portal_project_id"),
        team_id=_str_field("team_id"),
        supabase_url=_str_field("supabase_url"),
        supabase_anon_key=_str_field("supabase_anon_key"),
    )


def read_openclaw_portal_defaults(script_file: str) -> Tuple[Optional[str], Optional[str]]:
    """Backward-compatible: portal_project_id and team_id only."""
    d = read_openclaw_export_defaults(script_file)
    return d.portal_project_id, d.team_id
