#!/usr/bin/env python3
"""
Export per-task ``tool_use_workflow`` JSON for **PM** tasks listed in the repo’s
``prompts/pm.json`` (array of eval_task-shaped objects with ``key``, ``id``, ``team_id``).

Delegates to ``projects/openclaw/trace-exports/export_openclaw_task_workflow_steps.py``.
That script’s ``--tasks-json`` loader accepts a top-level JSON array (same shape as
``prompts/pm.json``).

Defaults (override with CLI flags):
  --tasks-json  →  <repo>/prompts/pm.json
  --out-dir     →  this directory / workflow-steps-by-task

Optional ``pm_portal_defaults.json`` (next to this file) sets ``OPENCLAW_TEAM_ID`` etc.
when unset, same as ``export_pm_production_tasks.py``.

Example::

    python3 projects/pm/trace-exports/export_pm_workflow_steps.py \\
      --portal-cookie-file ~/.fleet_cookie.txt \\
      --derive-fleet-headers \\
      --from-har ~/Downloads/pmtrace.har
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent.parent
PROJECTS_DIR = HERE.parent.parent
WORKFLOW_EXPORTER = (
    PROJECTS_DIR / "openclaw" / "trace-exports" / "export_openclaw_task_workflow_steps.py"
)
DEFAULT_TASKS_JSON = REPO_ROOT / "prompts" / "pm.json"
DEFAULT_OUT_DIR = HERE / "workflow-steps-by-task"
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


def _argv_has_flag(argv: list[str], flag: str) -> bool:
    for a in argv:
        if a == flag or a.startswith(f"{flag}="):
            return True
    return False


def main() -> None:
    if not WORKFLOW_EXPORTER.is_file():
        print(f"Missing workflow exporter: {WORKFLOW_EXPORTER}", file=sys.stderr)
        raise SystemExit(2)
    if not DEFAULT_TASKS_JSON.is_file():
        print(f"Missing tasks file: {DEFAULT_TASKS_JSON}", file=sys.stderr)
        raise SystemExit(2)

    _apply_pm_defaults_env()

    forwarded = sys.argv[1:]
    if not _argv_has_flag(forwarded, "--tasks-json"):
        forwarded = ["--tasks-json", str(DEFAULT_TASKS_JSON), *forwarded]
    if not _argv_has_flag(forwarded, "--out-dir"):
        forwarded = ["--out-dir", str(DEFAULT_OUT_DIR), *forwarded]

    cmd = [sys.executable, str(WORKFLOW_EXPORTER), *forwarded]
    raise SystemExit(subprocess.call(cmd))


if __name__ == "__main__":
    main()
