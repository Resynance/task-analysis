#!/usr/bin/env python3
"""
PM (program / project board) production task export — thin wrapper around
``projects/openclaw/trace-exports/export_openclaw_production_tasks.py``.

The Fleet + Supabase mechanics are identical to OpenClaw; only defaults differ.
Optional ``pm_portal_defaults.json`` (copy from ``pm_portal_defaults.example.json``)
in this directory sets ``OPENCLAW_PORTAL_PROJECT_ID``, ``OPENCLAW_TEAM_ID``, and
optional Supabase URL/anon when those env vars are not already set.

This script ensures ``--out-dir`` defaults to **this** folder so PM exports do not
land under ``projects/openclaw/trace-exports/`` unless you override.

Usage (from repo root)::

    python3 projects/pm/trace-exports/export_pm_production_tasks.py \\
      --fetch-api --har ~/Downloads/pmtrace.har \\
      --portal-cookie-file ~/.fleet_cookie.txt \\
      --lifecycle production

See README.md in this directory for PM-specific notes from ``pmtrace.har``.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# …/projects/pm/trace-exports → repo ``projects/`` is two levels up from HERE
PROJECTS_DIR = HERE.parent.parent
OPENCLAW_EXPORTER = (
    PROJECTS_DIR / "openclaw" / "trace-exports" / "export_openclaw_production_tasks.py"
)
PM_DEFAULTS_JSON = HERE / "pm_portal_defaults.json"


def _apply_pm_defaults_env() -> None:
    if not PM_DEFAULTS_JSON.is_file():
        return
    try:
        raw = json.loads(PM_DEFAULTS_JSON.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return
    if not isinstance(raw, dict):
        return
    mapping = (
        ("portal_project_id", "OPENCLAW_PORTAL_PROJECT_ID"),
        ("team_id", "OPENCLAW_TEAM_ID"),
        ("supabase_url", "OPENCLAW_SUPABASE_URL"),
        ("supabase_anon_key", "OPENCLAW_SUPABASE_ANON_KEY"),
    )
    for json_key, env_key in mapping:
        v = raw.get(json_key)
        if not isinstance(v, str) or not v.strip():
            continue
        os.environ.setdefault(env_key, v.strip())


def _argv_has_out_dir(argv: list[str]) -> bool:
    for i, a in enumerate(argv):
        if a == "--out-dir" or a.startswith("--out-dir="):
            return True
    return False


def main() -> None:
    if not OPENCLAW_EXPORTER.is_file():
        print(f"Missing upstream exporter: {OPENCLAW_EXPORTER}", file=sys.stderr)
        raise SystemExit(2)

    _apply_pm_defaults_env()

    forwarded = sys.argv[1:]
    if not _argv_has_out_dir(forwarded):
        forwarded = ["--out-dir", str(HERE), *forwarded]

    cmd = [sys.executable, str(OPENCLAW_EXPORTER), *forwarded]
    raise SystemExit(subprocess.call(cmd))


if __name__ == "__main__":
    main()
