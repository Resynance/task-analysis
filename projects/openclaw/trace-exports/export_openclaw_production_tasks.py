#!/usr/bin/env python3
"""
Export OpenClaw eval_tasks to JSON using **live API calls** (PostgREST + optional portal page-data).

**Task list** scope (how we choose which rows to load from ``eval_tasks``):

- **Default:** merge ``task_project_target_id`` from portal page-data (when authenticated),
  ``--project-target-ids``, and ``task_project_target_id=in.(…)`` parsed from ``--har``
  ``eval_tasks`` URLs — then paginate with that ``in.(…)`` filter (matches many dashboard list queries).
- **`--list-by-team`:** paginate with PostgREST ``team_id=eq.…`` instead. Use when the HAR only
  captured a **subset** of targets, or you want **all** team tasks regardless of target membership.
  Needs ``--team-id`` / env / ``openclaw_portal_defaults.json``.

Task list (`task_project_target_id` values) must come from:

1. **Portal** — GET …/api/orchestrator-private/v1/projects/{id}/page-data with X-Team-ID and an
   authenticated Cookie (`--portal-cookie`, `--portal-cookie-file`, or OPENCLAW_PORTAL_COOKIE).
   Project and team UUIDs default from `openclaw_portal_defaults.json` next to this script when
   present; `--portal-project-id`, `--team-id`, `OPENCLAW_PORTAL_PROJECT_ID`, and `OPENCLAW_TEAM_ID`
   override that file.
2. **Explicit IDs** — `--project-target-ids`, `--project-target-ids-file`, or
   OPENCLAW_TASK_PROJECT_TARGET_IDS.

By default only **staging** and **production** `task_lifecycle_status` values are exported
(PostgREST `in.(staging,production)`). Use `--lifecycle any` for all statuses, `--lifecycle not-null`
to mirror many dashboard ``eval_tasks`` list calls (``not.is.null``), or a comma list /
`OPENCLAW_TASK_LIFECYCLE` for other sets.

Supabase (required for listing):

- **URL** — `--supabase-url` / env, **`supabase_url` in openclaw_portal_defaults.json**, JWT `iss`
  (when the session JWT is known — including decoded from the portal cookie), page-data scrape,
  or `--har` template. With **only** a portal cookie, URL/ref can still be inferred from the user
  JWT `iss` after decoding `sb-*-auth-token` chunks (no defaults/env/HAR required for that step).
- **Anon key** — `--anon-key` / env, **`supabase_anon_key` in that JSON**, page-data scrape
  (when page-data runs), or `--har` template. The JSON path helps subprocesses that do not inherit
  your shell profile (e.g. Next.js `pnpm dev`).
- **User JWT** — `--access-token` / OPENCLAW_SUPABASE_ACCESS_TOKEN, `--supabase-cookie-file`, or
  **automatic**: when the **portal Cookie** already contains `sb-<projectRef>-auth-token` chunks
  (same as the Fleet UI), the script decodes the Supabase session `access_token` if the REST URL
  / project ref is known (`supabase_url` in defaults, `OPENCLAW_SUPABASE_URL`, `--har`, etc.), or
  **auto**: scan cookie key names for `sb-<ref>-auth-token` and decode each candidate until the
  session JWT's `iss` identifies a `*.supabase.co` host (same outcome as typing the URL).

**Replicating the browser (same as in a HAR)**

1. **Page-data** — `GET /api/orchestrator-private/v1/projects/{id}/page-data` with `X-Team-ID` and
   session cookie; JSON embeds Supabase URL + anon for `createBrowserClient`. Use
   `fetch_supabase_credentials_via_page_data()` or the normal export with portal project + team.
2. **PostgREST** — Subsequent `GET https://{ref}.supabase.co/rest/v1/{table}?…` with an `apikey`
   header (anon JWT). Use `extract_supabase_credentials_from_har()` or `--har`; outbound fetch
   headers default to the same `accept` / `x-client-info` as the captured browser.

**HAR** (`--har`) supplies (2) when env/CLI omit URL/anon; see `extract_supabase_postgrest_template`.

Before each run, the previous **tasks_created_after_export.json** in ``--out-dir`` is removed when
cleanup is enabled (default). Use ``--no-clean-output`` or ``OPENCLAW_CLEAN_EXPORT_OUTPUT=0`` to keep it.

After a successful tasks JSON write, this script **runs** ``export_openclaw_task_workflow_steps.py``
by default when a **portal Cookie** is available (CLI file / ``OPENCLAW_PORTAL_COOKIE`` / inline),
writing per-task files under ``<out-dir>/workflow-steps-by-task/``. Skip with ``--no-workflow-steps-export``
or ``OPENCLAW_SKIP_WORKFLOW_STEPS_EXPORT=1``. The chained invocation **always** passes ``--derive-fleet-headers``
(probes Next-Action when needed and POSTs without router tree in cookie-only mode). The workflow exporter
loads ``fleet_task_rsc_defaults.json`` next to that script when present (no HAR path on each run); generate
it once with ``export_openclaw_task_workflow_steps.py --dump-rsc-defaults-from-har capture.har``.
Optional: ``OPENCLAW_WORKFLOW_FROM_HAR=1`` adds ``--from-har`` using this script's ``--har`` path when you
want live header defaults from that capture instead of (or ahead of) the bundled JSON.
Set ``OPENCLAW_SKIP_WORKFLOW_DERIVE_FLEET_HEADERS=1`` only if you must disable the default probe/POST path.

**Task writer** — After tasks are fetched, the script loads matching rows from the Supabase
``profiles`` table (PostgREST ``GET …/rest/v1/profiles?id=in.(…)``) using the same headers as
``eval_tasks``. Each task gets ``task_writer`` (display label), ``task_writer_name``,
``task_writer_email``, and ``created_by_name`` / ``created_by_email`` when those were empty.
Override the table name with ``OPENCLAW_PROFILES_TABLE`` if your schema differs.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from urllib.parse import parse_qs, urlparse

from openclaw_portal_defaults import read_openclaw_export_defaults

EVAL_TASK_SELECT = (
    "id,key,created_at,created_by,task_lifecycle_status,task_modality,team_id,"
    "task_project_target_id,"
    "eval_task_versions!eval_tasks_current_version_fk"
    "(id,prompt,env_key,version_no,metadata,factual_answer)"
)

# PostgREST table for eval_tasks.created_by → profile row (override with OPENCLAW_PROFILES_TABLE).
_PROFILES_TABLE = (os.environ.get("OPENCLAW_PROFILES_TABLE") or "profiles").strip() or "profiles"
_PROFILE_SELECT = "id,full_name,email,username"

# Default export: all lifecycle statuses (narrow with --lifecycle when needed).
DEFAULT_TASK_LIFECYCLE_STATUSES: Tuple[str, ...] = ()

PRODUCTION_TASKS_EXPORT_FILENAME = "tasks_created_after_export.json"


def _workflow_steps_exporter_script() -> Path:
    return Path(__file__).resolve().parent / "export_openclaw_task_workflow_steps.py"


def run_workflow_steps_exporter_subprocess(
    *,
    tasks_export_path: Path,
    workflow_steps_out_dir: Path,
    portal_cookie: Optional[str],
    har_path: Optional[Path],
    clean_workflow_output: bool,
    portal_base_url: Optional[str],
    team_id: Optional[str],
    tasks_export_count: int,
) -> Dict[str, Any]:
    """
    Invoke export_openclaw_task_workflow_steps.py after tasks JSON is written.
    Requires a non-empty portal Cookie (Fleet session).
    """
    ck = (portal_cookie or "").strip()
    if tasks_export_count <= 0:
        return {"ran": False, "skipped": True, "reason": "no_tasks_exported"}
    if not ck:
        return {"ran": False, "skipped": True, "reason": "no_portal_cookie"}

    script = _workflow_steps_exporter_script()
    if not script.is_file():
        return {"ran": False, "skipped": True, "reason": f"missing_exporter:{script}"}

    wf_out_dir = workflow_steps_out_dir
    tmp_path: Optional[Path] = None
    try:
        fd, tmp_cookie = tempfile.mkstemp(prefix="openclaw_wf_", suffix=".cookie.txt")
        tmp_path = Path(tmp_cookie)
        os.chmod(tmp_cookie, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(ck)

        cmd: List[str] = [
            sys.executable,
            str(script),
            "--tasks-json",
            str(tasks_export_path.resolve()),
            "--out-dir",
            str(wf_out_dir),
            "--portal-cookie-file",
            str(tmp_path),
        ]
        wf_from_har = (
            har_path is not None
            and har_path.is_file()
            and (os.environ.get("OPENCLAW_WORKFLOW_FROM_HAR") or "")
            .strip()
            .lower()
            in ("1", "true", "yes", "on")
        )
        if wf_from_har:
            cmd.extend(["--from-har", str(har_path.resolve())])
        skip_derive = (
            (os.environ.get("OPENCLAW_SKIP_WORKFLOW_DERIVE_FLEET_HEADERS") or "")
            .strip()
            .lower()
            in ("1", "true", "yes", "on")
        )
        if not skip_derive:
            cmd.append("--derive-fleet-headers")
        if not clean_workflow_output:
            cmd.append("--no-clean-output")
        pbu = (portal_base_url or "").strip()
        if pbu:
            cmd.extend(["--portal-base-url", pbu])
        tid = (team_id or "").strip()
        if tid:
            cmd.extend(["--team-id", tid])

        proc = subprocess.run(cmd, cwd=str(script.parent))
        return {
            "ran": True,
            "exit_code": proc.returncode,
            "exporter_script": str(script),
            "workflow_out_dir": str(wf_out_dir),
            "from_har": str(har_path.resolve())
            if wf_from_har
            else None,
        }
    except OSError as e:
        return {"ran": True, "skipped": False, "error": str(e), "exit_code": None}
    finally:
        if tmp_path is not None:
            try:
                tmp_path.unlink(missing_ok=True)
            except OSError:
                pass


def should_clean_export_output(cli_no_clean: bool) -> bool:
    if cli_no_clean:
        return False
    env = (os.environ.get("OPENCLAW_CLEAN_EXPORT_OUTPUT") or "1").strip().lower()
    if env in ("0", "false", "no", "off"):
        return False
    return True


def clean_production_export_output_dir(out_dir: Path) -> int:
    """Remove prior tasks export JSON in ``out_dir`` if present. Returns number of files deleted."""
    target = out_dir / PRODUCTION_TASKS_EXPORT_FILENAME
    if target.is_file():
        target.unlink()
        return 1
    return 0

# Optional hardcoded user/session JWT (not the anon key).
HAR_SUPABASE_USER_ACCESS_TOKEN: Optional[str] = None


def parse_iso_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def parse_task_lifecycle_allowlist(raw: str) -> Optional[List[str]]:
    """
    \"any\" or empty after trim → no lifecycle filter (all statuses).
    \"\"not-null\"\" / \"\"not.is.null\"\" → PostgREST ``task_lifecycle_status=not.is.null`` (matches many
    project-board list queries in HAR); client keeps rows with a non-empty status string.
    Comma-separated → lowercase unique order-preserving list for ``in.(…)`` / ``eq.``.
    """
    s = (raw or "").strip()
    if not s or s.lower() == "any":
        return None
    norm = s.lower().replace(" ", "")
    if norm in ("not-null", "not_null", "not.is.null"):
        return ["__postgrest_not_is_null__"]
    out: List[str] = []
    seen: set = set()
    for part in s.split(","):
        t = part.strip().lower()
        if not t:
            continue
        if t not in seen:
            seen.add(t)
            out.append(t)
    return out if out else None


def task_lifecycle_postgrest_filter(allowlist: Optional[List[str]]) -> Optional[str]:
    """PostgREST query value for task_lifecycle_status, or None when unfiltered."""
    if not allowlist:
        return None
    if allowlist == ["__postgrest_not_is_null__"]:
        return "not.is.null"
    if len(allowlist) == 1:
        return f"eq.{allowlist[0]}"
    return f"in.({','.join(allowlist)})"


def task_matches_lifecycle_allowlist(
    task: Dict[str, Any],
    allowlist: Optional[List[str]],
) -> bool:
    if allowlist is None:
        return True
    if allowlist == ["__postgrest_not_is_null__"]:
        st = task.get("task_lifecycle_status")
        return isinstance(st, str) and bool(st.strip())
    st = task.get("task_lifecycle_status")
    if not isinstance(st, str) or not st.strip():
        return False
    allowed = {x.lower() for x in allowlist}
    return st.strip().lower() in allowed


def task_has_workflow_export_heuristic(task: Dict[str, Any]) -> bool:
    """
    Best-effort signal that an eval task has tool-use workflow data worth exporting.
    Full ``tool_use_workflow`` is only on the task RSC payload; PostgREST rows expose modality/metadata.
    """
    mod = task.get("task_modality")
    if isinstance(mod, str) and mod.strip().lower() == "tool_use":
        return True
    meta = task.get("metadata")
    if isinstance(meta, dict):
        if meta.get("tool_use_workflow") is not None:
            return True
        steps = meta.get("tool_use_workflow_steps")
        if isinstance(steps, list) and len(steps) > 0:
            return True
    return False


def task_matches_export_inclusion(
    task: Dict[str, Any],
    lifecycle_allowlist: Optional[List[str]],
    include_development_with_workflow: bool,
) -> bool:
    """Final export filter: primary lifecycle allowlist, plus optional development + workflow heuristic."""
    st = (task.get("task_lifecycle_status") or "").strip().lower()
    if include_development_with_workflow and st == "development":
        return task_has_workflow_export_heuristic(task)
    return task_matches_lifecycle_allowlist(task, lifecycle_allowlist)


def parse_cutoff_date(value: str) -> datetime:
    for fmt in ("%Y-%m-%d", "%m-%d-%Y", "%m-%d-%y"):
        try:
            dt = datetime.strptime(value, fmt)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    raise ValueError(f"Unsupported cutoff format: {value}")


def maybe_json(text: Any) -> Optional[Any]:
    if not isinstance(text, str):
        return None
    s = text.strip()
    if not s or s[0] not in "[{":
        return None
    try:
        return json.loads(s)
    except Exception:
        return None


def extract_embedded_task_wrapper(text: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(text, str):
        return None
    marker = '{"task":'
    idx = text.find(marker)
    if idx == -1:
        return None
    decoder = json.JSONDecoder()
    try:
        obj, _ = decoder.raw_decode(text[idx:])
    except Exception:
        return None
    if isinstance(obj, dict) and isinstance(obj.get("task"), dict):
        return obj
    return None


def walk_dicts(node: Any) -> Iterable[Dict[str, Any]]:
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from walk_dicts(value)
    elif isinstance(node, list):
        for item in node:
            yield from walk_dicts(item)


def extract_candidate_tasks(payload: Any) -> List[Dict[str, Any]]:
    candidates: List[Dict[str, Any]] = []
    for d in walk_dicts(payload):
        if not isinstance(d.get("id"), str):
            continue
        if "task_lifecycle_status" in d and "created_at" in d:
            candidates.append(d)
            continue
        inner = d.get("task")
        if isinstance(inner, dict) and "task_lifecycle_status" in inner and "created_at" in inner:
            candidates.append(inner)
    return candidates


def _metadata_keys_preview(metadata: Any) -> Optional[List[str]]:
    if isinstance(metadata, dict):
        return sorted(str(k) for k in metadata.keys())
    return None


def apply_derived_eval_fields(task: Dict[str, Any]) -> None:
    """In-place: prompt_char_length, has_factual_answer, metadata_keys from current fields."""
    prompt = task.get("prompt")
    if isinstance(prompt, str):
        task["prompt_char_length"] = len(prompt)
    else:
        task["prompt_char_length"] = None
    fa = task.get("factual_answer")
    if fa is None:
        has_fa = False
    elif isinstance(fa, str):
        has_fa = bool(fa.strip())
    elif isinstance(fa, (list, dict)):
        has_fa = len(fa) > 0
    else:
        has_fa = True
    task["has_factual_answer"] = has_fa
    task["metadata_keys"] = _metadata_keys_preview(task.get("metadata"))


def compact_task(task: Dict[str, Any]) -> Dict[str, Any]:
    out = {
        "id": task.get("id"),
        "key": task.get("key"),
        "created_at": task.get("created_at"),
        "task_lifecycle_status": task.get("task_lifecycle_status"),
        "prompt": task.get("prompt"),
        "created_by_id": task.get("created_by_id") or task.get("created_by"),
        "created_by_name": task.get("created_by_name"),
        "created_by_email": task.get("created_by_email"),
        "task_writer": task.get("task_writer"),
        "task_writer_name": task.get("task_writer_name"),
        "task_writer_email": task.get("task_writer_email"),
        "team_id": task.get("team_id"),
        "project_id": task.get("project_id"),
        "project_name": task.get("project_name"),
        "scenario_name": task.get("scenario_name"),
        "task_modality": task.get("task_modality"),
        "task_project_target_id": task.get("task_project_target_id"),
        "current_version_id": task.get("current_version_id"),
        "env_key": task.get("env_key"),
        "version_no": task.get("version_no"),
        "metadata": task.get("metadata"),
        "factual_answer": task.get("factual_answer"),
    }
    apply_derived_eval_fields(out)
    return out


def supabase_project_ref_from_rest_base(rest_base: str) -> Optional[str]:
    try:
        host = urlparse(rest_base).netloc or ""
        if not host or "." not in host:
            return None
        return host.split(".")[0]
    except Exception:
        return None


def resolve_cli_supabase_rest_base(
    supabase_url_arg: Optional[str],
    static_supabase_url: Optional[str],
    har_p: Optional[Path],
) -> str:
    """Same URL resolution as --supabase-cookie-file / export_tasks (CLI + env + defaults + HAR)."""
    pref = (
        (supabase_url_arg or "").strip()
        or (os.environ.get("OPENCLAW_SUPABASE_URL") or "").strip()
        or (os.environ.get("SUPABASE_URL") or "").strip()
        or (static_supabase_url or "").strip()
    )
    har_base: Optional[str] = None
    if not pref and har_p is not None and har_p.exists():
        har_loaded = json.loads(har_p.read_text(encoding="utf-8"))
        hb, _, _ = extract_eval_tasks_rest_template(har_loaded)
        har_base = hb
    return _normalize_supabase_rest_base(pref or har_base or "")


def extract_access_token_from_portal_cookie(cookie: str, project_ref: str) -> Optional[str]:
    """Decode Next.js chunked `sb-{ref}-auth-token.*` cookies into a Supabase session JWT."""
    chunks_by_pref: Dict[str, Dict[str, str]] = {}
    for m in re.finditer(r"(sb-[^=;]+-auth-token)\.(\d+)=([^;]+)", cookie):
        pref, idx, val = m.group(1), m.group(2), m.group(3).strip()
        chunks_by_pref.setdefault(pref, {})[idx] = val
    want = f"sb-{project_ref}-auth-token"
    parts = chunks_by_pref.get(want)
    if not parts:
        return None
    joined = "".join(parts[i] for i in sorted(parts.keys(), key=int))
    if joined.startswith("base64-"):
        joined = joined[7:]
    pad = "=" * (-len(joined) % 4)
    try:
        raw = base64.urlsafe_b64decode(joined + pad)
        sess = json.loads(raw.decode("utf-8"))
    except Exception:
        return None
    tok = sess.get("access_token")
    return tok if isinstance(tok, str) and tok.strip() else None


_MERGE_FALLBACK_KEYS = (
    "current_version_id",
    "env_key",
    "version_no",
    "metadata",
    "factual_answer",
    "project_id",
    "project_name",
    "scenario_name",
    "task_modality",
    "team_id",
    "task_project_target_id",
    "task_writer",
    "task_writer_name",
    "task_writer_email",
)


def pick_better(existing: Dict[str, Any], new: Dict[str, Any]) -> Dict[str, Any]:
    """Prefer richer prompt/creator fields, but never regress created_at to an older timestamp."""
    _rich = ("prompt", "created_by_name", "created_by_email", "task_writer")
    existing_score = sum(bool(existing.get(k)) for k in _rich)
    new_score = sum(bool(new.get(k)) for k in _rich)
    if new_score > existing_score:
        base, other = new, existing
    else:
        base, other = existing, new
    chosen = dict(base)
    dt_b = parse_iso_datetime(base.get("created_at"))
    dt_o = parse_iso_datetime(other.get("created_at"))
    if dt_b and dt_o:
        chosen["created_at"] = base["created_at"] if dt_b >= dt_o else other["created_at"]
    elif dt_o:
        chosen["created_at"] = other["created_at"]
    else:
        chosen["created_at"] = base.get("created_at")
    for k in _MERGE_FALLBACK_KEYS:
        if chosen.get(k) in (None, "", [], {}) and other.get(k) not in (None, "", [], {}):
            chosen[k] = other[k]
    if not chosen.get("prompt") and other.get("prompt"):
        chosen["prompt"] = other["prompt"]
    apply_derived_eval_fields(chosen)
    return chosen


def row_passes_cutoff(
    created_at_raw: Optional[str],
    cutoff: datetime,
    mode: str,
) -> bool:
    """
    mode:
      gt_instant — created_at > cutoff (cutoff = start of that calendar day in UTC)
      on_or_after_utc_date — date(created_at UTC) >= date(cutoff)
      after_utc_date — date(created_at UTC) > date(cutoff)  (exclude entire cutoff calendar day)
    """
    dt = parse_iso_datetime(created_at_raw)
    if dt is None:
        return False
    if mode == "on_or_after_utc_date":
        return dt.date() >= cutoff.date()
    if mode == "after_utc_date":
        return dt.date() > cutoff.date()
    return dt > cutoff


def task_passes_cutoff(task: Dict[str, Any], cutoff: datetime, mode: str) -> bool:
    return row_passes_cutoff(task.get("created_at"), cutoff, mode)


def normalize_eval_tasks_api_row(row: Dict[str, Any]) -> Dict[str, Any]:
    version = row.get("eval_task_versions")
    if isinstance(version, list) and version:
        version = version[0]
    if not isinstance(version, dict):
        version = {}
    prompt = row.get("prompt")
    if not prompt:
        prompt = version.get("prompt")
    out = {
        "id": row.get("id"),
        "key": row.get("key"),
        "created_at": row.get("created_at"),
        "task_lifecycle_status": row.get("task_lifecycle_status"),
        "prompt": prompt,
        "created_by_id": row.get("created_by"),
        "created_by_name": None,
        "created_by_email": None,
        "team_id": row.get("team_id"),
        "project_id": None,
        "project_name": None,
        "scenario_name": None,
        "task_modality": row.get("task_modality"),
        "task_project_target_id": row.get("task_project_target_id"),
        "current_version_id": version.get("id"),
        "env_key": version.get("env_key"),
        "version_no": version.get("version_no"),
        "metadata": version.get("metadata"),
        "factual_answer": version.get("factual_answer"),
    }
    apply_derived_eval_fields(out)
    return out


def _request_header_map(req: dict) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for h in req.get("headers", []):
        name = h.get("name", "")
        if name.startswith(":"):
            continue
        out[name.lower()] = h.get("value", "")
    return out


def _bearer_header(raw: str) -> str:
    t = raw.strip()
    if t.lower().startswith("bearer "):
        return t
    return f"Bearer {t}"


def _normalize_supabase_rest_base(url: str) -> str:
    u = url.strip().rstrip("/")
    if u and not u.startswith("http"):
        u = f"https://{u}"
    return u


def _decode_jwt_payload_segment(jwt: str) -> Optional[dict]:
    parts = jwt.split(".")
    if len(parts) != 3:
        return None
    try:
        payload_b64 = parts[1] + "=" * (-len(parts[1]) % 4)
        raw = json.loads(base64.urlsafe_b64decode(payload_b64).decode("utf-8"))
        return raw if isinstance(raw, dict) else None
    except Exception:
        return None


def supabase_rest_base_from_jwt(access_token: str) -> Optional[str]:
    """Map GoTrue user JWT `iss` (…/auth/v1) to PostgREST base https://{ref}.supabase.co."""
    body = _decode_jwt_payload_segment((access_token or "").strip())
    if not body:
        return None
    iss = body.get("iss")
    if not isinstance(iss, str):
        return None
    iss = iss.rstrip("/")
    suf = "/auth/v1"
    if not iss.endswith(suf):
        return None
    base = iss[: -len(suf)]
    if base.startswith("https://") and ".supabase.co" in base:
        return _normalize_supabase_rest_base(base)
    return None


def extract_access_token_from_portal_cookie_any_ref(cookie: str) -> Optional[str]:
    """
    Decode a Supabase session JWT from chunked sb-<ref>-auth-token.* cookies without knowing ref
    up front (reads refs from cookie key names). Skips chunks whose access_token is not a hosted
    Supabase user JWT (iss …/auth/v1), so unrelated keys like sb-api-auth-token are ignored when
    they decode to something else.
    """
    refs_found: set[str] = set()
    for m in re.finditer(r"sb-([^=;]+)-auth-token\.\d+=", cookie):
        r = (m.group(1) or "").strip()
        if r:
            refs_found.add(r)
    for ref in sorted(refs_found):
        tok = extract_access_token_from_portal_cookie(cookie, ref)
        if tok and supabase_rest_base_from_jwt(tok):
            return tok
    return None


def _rest_base_from_supabase_url_string(value: str) -> Optional[str]:
    raw = (value or "").strip()
    if not raw:
        return None
    s = raw.split()[0]
    if not s.startswith("http"):
        return None
    try:
        p = urlparse(s)
        host = (p.netloc or "").lower()
        if host.endswith(".supabase.co") and host.count(".") >= 2:
            return _normalize_supabase_rest_base(f"{p.scheme}://{p.netloc}")
    except Exception:
        return None
    return None


def extract_supabase_url_and_anon_from_page_data(
    payload: dict,
) -> Tuple[Optional[str], Optional[str]]:
    """
    Scan portal page-data JSON for embedded client Supabase REST URL and anon (publishable) key.
    Shape varies by app version; this is best-effort.
    """
    url_out: Optional[str] = None
    anon_out: Optional[str] = None
    url_key_hints = (
        "supabase_url",
        "next_public_supabase_url",
        "public_supabase_url",
    )
    anon_key_hints = (
        "supabase_anon_key",
        "next_public_supabase_anon_key",
        "public_supabase_anon_key",
    )
    for d in walk_dicts(payload):
        for k, v in d.items():
            if not isinstance(k, str) or not isinstance(v, str):
                continue
            kl = k.lower()
            rb = _rest_base_from_supabase_url_string(v)
            if rb and url_out is None:
                if kl in url_key_hints or (
                    "supabase" in kl and ("url" in kl or "host" in kl) and "auth" not in kl
                ):
                    url_out = rb
            if (
                anon_out is None
                and v.startswith("eyJ")
                and len(v) > 100
                and len(v.split(".")) == 3
            ):
                body = _decode_jwt_payload_segment(v)
                if not body or body.get("role") != "anon":
                    continue
                if kl in anon_key_hints or (
                    "anon" in kl and "supabase" in kl and "key" in kl
                ):
                    anon_out = v
        if url_out and anon_out:
            break
    if anon_out is None:
        for d in walk_dicts(payload):
            for v in d.values():
                if (
                    not isinstance(v, str)
                    or not v.startswith("eyJ")
                    or len(v) < 80
                    or len(v.split(".")) != 3
                ):
                    continue
                body = _decode_jwt_payload_segment(v)
                if (
                    body
                    and body.get("role") == "anon"
                    and body.get("iss") == "supabase"
                ):
                    anon_out = v
                    break
            if anon_out:
                break
    return url_out, anon_out


def _har_apikey_is_client_publishable(apikey: str) -> bool:
    """Reject service_role keys from HAR; allow anon or undecodable tokens."""
    body = _decode_jwt_payload_segment((apikey or "").strip())
    if not body:
        return True
    return body.get("role") != "service_role"


def extract_supabase_postgrest_template(
    har: dict,
) -> Tuple[Optional[str], str, Dict[str, str], Optional[str]]:
    """
    Find PostgREST template: Supabase REST base URL, anon apikey, and request headers.

    Prefers ``/rest/v1/eval_tasks`` (matches dashboard list queries); otherwise any
    ``*.supabase.co/rest/v1/…`` GET/HEAD with an ``apikey`` header (e.g. task_project_targets).

    Returns (rest_base, apikey, header_map, match_tag) where match_tag is ``eval_tasks``,
    ``rest_v1``, or None.
    """
    best_eval: Optional[Tuple[str, str, Dict[str, str]]] = None
    best_any: Optional[Tuple[str, str, Dict[str, str]]] = None

    for entry in har.get("log", {}).get("entries", []):
        req = entry.get("request", {})
        if req.get("method") not in ("GET", "HEAD"):
            continue
        url = req.get("url", "")
        if not isinstance(url, str) or "/rest/v1/" not in url:
            continue
        try:
            parsed = urlparse(url)
        except Exception:
            continue
        host = (parsed.netloc or "").lower()
        if not host.endswith(".supabase.co"):
            continue
        hm = _request_header_map(req)
        apikey = (hm.get("apikey") or "").strip()
        if not apikey or not _har_apikey_is_client_publishable(apikey):
            continue
        base = f"{parsed.scheme}://{parsed.netloc}"
        tpl = (base, apikey, hm)
        path = parsed.path or ""
        if "/rest/v1/eval_tasks" in path:
            best_eval = tpl
        elif best_any is None:
            best_any = tpl

    if best_eval is not None:
        b, k, h = best_eval
        return b, k, h, "eval_tasks"
    if best_any is not None:
        b, k, h = best_any
        return b, k, h, "rest_v1"
    return None, "", {}, None


def extract_eval_tasks_rest_template(har: dict) -> Tuple[Optional[str], str, Dict[str, str]]:
    """Backward-compatible wrapper; prefers eval_tasks, else any PostgREST v1 call."""
    base, key, hm, _ = extract_supabase_postgrest_template(har)
    return base, key, hm


def find_distinct_authorization_on_host(har: dict, host: str, apikey: str) -> Optional[str]:
    anon_bearer = _bearer_header(apikey)
    for entry in har.get("log", {}).get("entries", []):
        req = entry.get("request", {})
        url = req.get("url", "")
        try:
            parsed = urlparse(url)
        except Exception:
            continue
        if parsed.netloc != host:
            continue
        hm = _request_header_map(req)
        auth = hm.get("authorization")
        if not auth:
            continue
        if auth.strip() == anon_bearer:
            continue
        return auth.strip()
    return None


_JWT_IN_HEADERS_RE = re.compile(
    r"\b(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b"
)


def find_supabase_session_jwt_in_har(har: dict, rest_base: str) -> Optional[str]:
    """
    Chrome DevTools HAR exports often omit ``Authorization`` on ``*.supabase.co`` requests, but the
    same GoTrue user JWT may appear elsewhere — for example ``x-jwt-token`` on Fleet API hosts.

    Returns the raw JWT string when payload ``iss`` matches this REST base's ``/auth/v1`` and
    ``role`` is ``authenticated`` (never the publishable anon key).
    """
    host = (urlparse(rest_base).netloc or "").lower()
    if not host or ".supabase.co" not in host:
        return None
    want_iss = f"https://{host}/auth/v1"
    for entry in har.get("log", {}).get("entries", []):
        req = entry.get("request", {})
        for h in req.get("headers", []):
            raw = h.get("value") or ""
            if not raw:
                continue
            for m in _JWT_IN_HEADERS_RE.finditer(raw):
                tok = m.group(1)
                body = _decode_jwt_payload_segment(tok)
                if not body:
                    continue
                if body.get("role") != "authenticated":
                    continue
                iss = body.get("iss")
                if not isinstance(iss, str):
                    continue
                if iss.rstrip("/") != want_iss:
                    continue
                return tok.strip()
    return None


def resolve_supabase_fetch_headers(
    har: Optional[dict],
    access_token_cli: Optional[str],
    supabase_url_cli: Optional[str],
    anon_key_cli: Optional[str],
) -> Tuple[Optional[str], Dict[str, str], Dict[str, Any]]:
    meta: Dict[str, Any] = {
        "authorization_source": None,
        "har_distinct_user_authorization_found": False,
        "rest_base_source": None,
        "apikey_source": None,
    }

    har_base, har_apikey, hm_template = (None, "", {})
    har_match: Optional[str] = None
    if har is not None:
        hb, hk, hm, ht, herr = extract_supabase_credentials_from_har(har)
        if herr:
            meta["har_supabase_parse_note"] = herr
        else:
            har_base, har_apikey, hm_template, har_match = hb, hk, hm, ht
            if har_match:
                meta["har_supabase_postgrest_match"] = har_match

    rest_base = _normalize_supabase_rest_base(
        (supabase_url_cli or "").strip()
        or (os.environ.get("OPENCLAW_SUPABASE_URL") or "").strip()
        or (os.environ.get("SUPABASE_URL") or "").strip()
        or (har_base or "")
    )
    if har_base and rest_base == _normalize_supabase_rest_base(har_base):
        meta["rest_base_source"] = meta.get("rest_base_source") or "har_or_flag"
    elif supabase_url_cli and supabase_url_cli.strip():
        meta["rest_base_source"] = "cli_flag"
    elif (os.environ.get("OPENCLAW_SUPABASE_URL") or "").strip():
        meta["rest_base_source"] = "env_OPENCLAW_SUPABASE_URL"
    elif (os.environ.get("SUPABASE_URL") or "").strip():
        meta["rest_base_source"] = "env_SUPABASE_URL"
    elif har_base:
        meta["rest_base_source"] = "har"

    apikey = (
        (anon_key_cli or "").strip()
        or (os.environ.get("OPENCLAW_SUPABASE_ANON_KEY") or "").strip()
        or (os.environ.get("SUPABASE_ANON_KEY") or "").strip()
        or har_apikey
    )
    if anon_key_cli and anon_key_cli.strip():
        meta["apikey_source"] = "cli_flag"
    elif (os.environ.get("OPENCLAW_SUPABASE_ANON_KEY") or "").strip():
        meta["apikey_source"] = "env_OPENCLAW_SUPABASE_ANON_KEY"
    elif (os.environ.get("SUPABASE_ANON_KEY") or "").strip():
        meta["apikey_source"] = "env_SUPABASE_ANON_KEY"
    elif har_apikey:
        meta["apikey_source"] = "har"

    token_raw = (
        (access_token_cli or "").strip()
        or (os.environ.get("OPENCLAW_SUPABASE_ACCESS_TOKEN") or "").strip()
        or (HAR_SUPABASE_USER_ACCESS_TOKEN or "").strip()
    )

    if not rest_base or not apikey:
        if rest_base and not apikey:
            if token_raw:
                meta["supabase_auth_note"] = (
                    "You supplied a session JWT (and the REST URL is set), but PostgREST "
                    "still requires the publishable anon key in the apikey header—it is not "
                    "the same as the user JWT. Add --anon-key, OPENCLAW_SUPABASE_ANON_KEY, "
                    "supabase_anon_key in openclaw_portal_defaults.json next to this script, "
                    "pull it from portal page-data when embedded, or use --har (any PostgREST /rest/v1 capture)."
                )
            else:
                meta["supabase_auth_note"] = (
                    "REST URL is set but the anon (publishable) key is missing. "
                    "Add --anon-key, OPENCLAW_SUPABASE_ANON_KEY, supabase_anon_key in "
                    "openclaw_portal_defaults.json, or use --har."
                )
        elif apikey and not rest_base:
            meta["supabase_auth_note"] = (
                "Anon key is set but the Supabase REST base URL is missing. "
                "Set --supabase-url, OPENCLAW_SUPABASE_URL, supabase_url in "
                "openclaw_portal_defaults.json, a session JWT whose iss is "
                "https://<ref>.supabase.co/auth/v1, or --har."
            )
        elif token_raw and not rest_base and not apikey:
            meta["supabase_auth_note"] = (
                "Session JWT is set but neither REST URL nor anon key could be resolved. "
                "JWT iss must be https://<project-ref>.supabase.co/auth/v1 to derive the URL; "
                "add the publishable anon key via env, supabase_anon_key in "
                "openclaw_portal_defaults.json, or --har with a PostgREST /rest/v1 request."
            )
        return None, {}, meta

    har_user_auth: Optional[str] = None
    if har is not None:
        host = urlparse(rest_base).netloc
        har_user_auth = find_distinct_authorization_on_host(har, host, apikey)
        meta["har_distinct_user_authorization_found"] = har_user_auth is not None

    har_embedded_session: Optional[str] = None
    if har is not None and not token_raw and not har_user_auth:
        har_embedded_session = find_supabase_session_jwt_in_har(har, rest_base)
        if har_embedded_session:
            meta["har_embedded_supabase_session_jwt_found"] = True

    if token_raw:
        authorization = _bearer_header(token_raw)
        if (access_token_cli or "").strip():
            meta["authorization_source"] = "cli_flag"
        elif (os.environ.get("OPENCLAW_SUPABASE_ACCESS_TOKEN") or "").strip():
            meta["authorization_source"] = "env_OPENCLAW_SUPABASE_ACCESS_TOKEN"
        else:
            meta["authorization_source"] = "HAR_SUPABASE_USER_ACCESS_TOKEN_constant"
    elif har_user_auth:
        authorization = har_user_auth
        meta["authorization_source"] = "har_host_authorization_header"
    elif har_embedded_session:
        authorization = _bearer_header(har_embedded_session)
        meta["authorization_source"] = "har_embedded_supabase_session_jwt"
    else:
        authorization = _bearer_header(apikey)
        meta["authorization_source"] = "anon_apikey_mirror"
        meta["supabase_auth_note"] = (
            "Using Bearer(anon apikey) for Authorization. RLS usually returns zero rows for "
            "protected tables. Set --access-token or OPENCLAW_SUPABASE_ACCESS_TOKEN "
            "(session JWT), or capture Authorization in an optional HAR."
        )

    # Match Fleet HAR PostgREST requests when no template: */* and supabase-ssr createBrowserClient.
    accept_cap = (
        ((hm_template.get("accept") or "").strip()) if hm_template else ""
    ) or "*/*"
    if "vnd.pgrst.object" in accept_cap.lower():
        # Object+json expects exactly one row; list exports use filters that may return 0 rows → 406.
        accept_cap = "*/*"
    x_client_cap = (
        ((hm_template.get("x-client-info") or "").strip()) if hm_template else ""
    ) or "supabase-ssr/0.9.0 createBrowserClient"
    headers = {
        "apikey": apikey,
        "Authorization": authorization,
        "accept-profile": (hm_template.get("accept-profile") if hm_template else None) or "public",
        "x-client-info": x_client_cap,
        "accept": accept_cap,
        "accept-encoding": "gzip",
    }
    return rest_base, headers, meta


def _decompress_response_body(raw: bytes, content_encoding: Optional[str]) -> bytes:
    if not content_encoding:
        return raw
    enc = content_encoding.lower()
    if "gzip" in enc:
        return gzip.decompress(raw)
    if "br" in enc:
        try:
            import brotli  # type: ignore[import-not-found]

            return brotli.decompress(raw)
        except ImportError:
            raise RuntimeError(
                "Response is Brotli-compressed; install brotli (pip install brotli) "
                "or the server may honor Accept-Encoding: gzip only."
            ) from None
    return raw


def _http_get_json(url: str, headers: Dict[str, str]) -> Tuple[Any, Optional[str]]:
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            raw = resp.read()
            raw = _decompress_response_body(raw, resp.headers.get("Content-Encoding"))
            return json.loads(raw.decode("utf-8")), None
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            raw = _decompress_response_body(raw, e.headers.get("Content-Encoding"))
        except Exception:
            pass
        body = raw.decode("utf-8", errors="replace")[:2000]
        return None, f"HTTP {e.code}: {body}"
    except RuntimeError as e:
        return None, str(e)
    except Exception as e:
        return None, str(e)


def _normalize_portal_base(url: str) -> str:
    u = url.strip().rstrip("/")
    if u and not u.startswith("http"):
        u = f"https://{u}"
    return u


def fetch_portal_page_data(
    portal_base: str,
    project_id: str,
    team_id: str,
    cookie: Optional[str],
) -> Tuple[Optional[dict], Optional[str]]:
    """
    Orchestrator project page-data — matches Fleet HAR: GET with X-Team-ID, Accept */*, optional Cookie.
    """
    base = _normalize_portal_base(portal_base)
    enc_pid = urllib.parse.quote(project_id, safe="")
    url = f"{base}/api/orchestrator-private/v1/projects/{enc_pid}/page-data"
    headers = {
        "accept": "*/*",
        "accept-encoding": "gzip, deflate, br",
        "x-team-id": team_id,
        "referer": f"{base}/dashboard/data/projects/{enc_pid}",
        "user-agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        ),
    }
    if cookie and cookie.strip():
        headers["Cookie"] = cookie.strip()
    data, err = _http_get_json(url, headers)
    if err:
        return None, err
    if not isinstance(data, dict):
        return None, f"page-data JSON must be an object, got {type(data)}"
    return data, None


def fetch_supabase_credentials_via_page_data(
    portal_base: str,
    project_id: str,
    team_id: str,
    cookie: Optional[str],
) -> Tuple[Optional[str], Optional[str], Optional[dict], Optional[str]]:
    """
    Obtain Supabase REST base + anon key the same way the web app does **before** PostgREST calls:
    load project page-data, then scan JSON for embedded client config (see
    ``extract_supabase_url_and_anon_from_page_data``).

    Returns ``(rest_base, anon_key, page_data_dict, error)``.
    """
    pdata, err = fetch_portal_page_data(portal_base, project_id, team_id, cookie)
    if err:
        return None, None, None, err
    assert pdata is not None
    url, anon = extract_supabase_url_and_anon_from_page_data(pdata)
    return url, anon, pdata, None


def extract_supabase_credentials_from_har(
    har: dict,
) -> Tuple[Optional[str], Optional[str], Dict[str, str], Optional[str], Optional[str]]:
    """
    Obtain REST base + anon key from a HAR the same way the browser sends them on PostgREST:
    first ``GET``/``HEAD`` to ``*.supabase.co/rest/v1/…`` with an ``apikey`` header (prefers
    ``eval_tasks``). Also returns the captured request header map to reuse for outbound calls.

    Returns ``(rest_base, anon_key, request_header_map, match_tag, error)`` where ``match_tag`` is
    ``eval_tasks`` or ``rest_v1``, and ``error`` is set when no suitable entry exists.
    """
    base, key, hm, tag = extract_supabase_postgrest_template(har)
    if not base or not key:
        return (
            None,
            None,
            {},
            None,
            "HAR has no GET/HEAD to *.supabase.co/rest/v1/ with a publishable apikey header.",
        )
    return base, key, hm, tag, None


def extract_task_project_target_ids_from_page_data(payload: dict) -> List[str]:
    """Collect task_project_target UUIDs from portal page-data (active + inactive targets)."""
    out: List[str] = []
    for key in ("activeTargets", "inactiveTargets"):
        arr = payload.get(key)
        if not isinstance(arr, list):
            continue
        for t in arr:
            if not isinstance(t, dict):
                continue
            tid = t.get("task_project_target_id") or t.get("id")
            if isinstance(tid, str) and tid:
                out.append(tid)
    seen: set = set()
    unique: List[str] = []
    for u in out:
        if u not in seen:
            seen.add(u)
            unique.append(u)
    return unique


def extract_task_project_targets_by_id_from_page_data(payload: dict) -> Dict[str, Dict[str, Any]]:
    """
    Map task_project_target_id -> target row from page-data (inactive entries overwrite active
    if both lists contain the same id — uncommon).
    """
    out: Dict[str, Dict[str, Any]] = {}
    for key in ("activeTargets", "inactiveTargets"):
        arr = payload.get(key)
        if not isinstance(arr, list):
            continue
        for t in arr:
            if not isinstance(t, dict):
                continue
            tid = t.get("task_project_target_id") or t.get("id")
            if not isinstance(tid, str) or not tid:
                continue
            row = dict(t)
            row["_page_data_bucket"] = key
            out[tid] = row
    return out


def merge_id_lists(*lists: List[str]) -> List[str]:
    seen: set = set()
    out: List[str] = []
    for lst in lists:
        for x in lst:
            if x not in seen:
                seen.add(x)
                out.append(x)
    return out


def extract_task_project_target_ids_from_har_eval_tasks_urls(har: dict) -> List[str]:
    """
    Parse ``task_project_target_id=in.(…)`` from captured ``GET …/rest/v1/eval_tasks`` URLs.
    Used when page-data is unavailable but the HAR includes list queries from the dashboard.
    """
    seen: set = set()
    out: List[str] = []
    for entry in har.get("log", {}).get("entries", []):
        url = entry.get("request", {}).get("url", "")
        if not isinstance(url, str) or "/rest/v1/eval_tasks" not in url:
            continue
        try:
            parsed = urlparse(url)
            if ".supabase.co" not in ((parsed.netloc or "").lower()):
                continue
            qs = urllib.parse.parse_qs(parsed.query)
            for raw in qs.get("task_project_target_id") or []:
                v = urllib.parse.unquote(raw).strip()
                if v.startswith("in.(") and v.endswith(")"):
                    inner = v[4:-1]
                    for part in inner.split(","):
                        u = part.strip()
                        if len(u) == 36 and u.count("-") == 4 and u not in seen:
                            seen.add(u)
                            out.append(u)
        except Exception:
            continue
    return out


def _profile_display_fields(row: Dict[str, Any]) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    """
    From a PostgREST profiles row, return (display_name, email, task_writer label).
    Label prefers name, then email, then None (caller may fall back to user id).
    """
    email: Optional[str] = None
    raw_e = row.get("email")
    if isinstance(raw_e, str) and raw_e.strip():
        email = raw_e.strip()
    name: Optional[str] = None
    for k in ("full_name", "username", "display_name", "name"):
        v = row.get(k)
        if isinstance(v, str) and v.strip():
            name = v.strip()
            break
    label = name or email
    return name, email, label


def _metadata_writer_hint(task: Dict[str, Any]) -> Tuple[Optional[str], Optional[str]]:
    """Optional writer name/email stored on eval_task_versions.metadata (best-effort)."""
    meta = task.get("metadata")
    if not isinstance(meta, dict):
        return None, None
    email = meta.get("writer_email") or meta.get("task_writer_email")
    name = meta.get("writer_name") or meta.get("task_writer_name")
    out_e = email.strip() if isinstance(email, str) and email.strip() else None
    out_n = name.strip() if isinstance(name, str) and name.strip() else None
    return out_n, out_e


def fetch_profiles_by_ids(
    rest_base: str,
    headers: Dict[str, str],
    user_ids: Iterable[str],
    *,
    chunk_size: int = 80,
) -> Tuple[Dict[str, Dict[str, Any]], Optional[str]]:
    """
    Load public.profiles (or OPENCLAW_PROFILES_TABLE) rows for writer display.
    Returns (id → row, last_error_if_any).
    """
    uniq: List[str] = []
    seen: set = set()
    for u in user_ids:
        if isinstance(u, str):
            t = u.strip()
            if t and t not in seen:
                seen.add(t)
                uniq.append(t)
    if not uniq:
        return {}, None

    out: Dict[str, Dict[str, Any]] = {}
    last_err: Optional[str] = None
    table = urllib.parse.quote(_PROFILES_TABLE, safe="")
    for i in range(0, len(uniq), max(1, chunk_size)):
        chunk = uniq[i : i + chunk_size]
        id_csv = ",".join(chunk)
        params = urllib.parse.urlencode(
            {"select": _PROFILE_SELECT, "id": f"in.({id_csv})"},
            safe="()," ,
        )
        url = f"{rest_base.rstrip('/')}/rest/v1/{table}?{params}"
        data, err = _http_get_json(url, headers)
        if err:
            last_err = err
            continue
        if isinstance(data, list):
            for row in data:
                if isinstance(row, dict):
                    rid = row.get("id")
                    if rid is not None:
                        out[str(rid)] = row
    return out, last_err


def enrich_tasks_with_writers(
    tasks: List[Dict[str, Any]],
    profile_map: Dict[str, Dict[str, Any]],
) -> None:
    """Fill task_writer*, and created_by_name/email when still empty (in-place)."""
    for t in tasks:
        uid = t.get("created_by_id")
        uid_s = uid.strip() if isinstance(uid, str) else ""
        row = profile_map.get(uid_s) if uid_s else None
        if row:
            name, email, label = _profile_display_fields(row)
            if name and not t.get("created_by_name"):
                t["created_by_name"] = name
            if email and not t.get("created_by_email"):
                t["created_by_email"] = email
            t["task_writer_name"] = name
            t["task_writer_email"] = email
            t["task_writer"] = label or uid_s or None
            continue

        mn, me = _metadata_writer_hint(t)
        if mn or me:
            if mn and not t.get("created_by_name"):
                t["created_by_name"] = mn
            if me and not t.get("created_by_email"):
                t["created_by_email"] = me
            t["task_writer_name"] = mn
            t["task_writer_email"] = me
            t["task_writer"] = mn or me or uid_s or None
        else:
            t["task_writer_name"] = None
            t["task_writer_email"] = None
            t["task_writer"] = uid_s or None


def fetch_eval_tasks_batch(
    rest_base: str,
    headers: Dict[str, str],
    task_ids: List[str],
    lifecycle_allowlist: Optional[List[str]],
) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    if not task_ids:
        return [], None
    id_list = ",".join(task_ids)
    params = {
        "select": EVAL_TASK_SELECT,
        "id": f"in.({id_list})",
        "order": "created_at.desc",
    }
    lf = task_lifecycle_postgrest_filter(lifecycle_allowlist)
    if lf:
        params["task_lifecycle_status"] = lf
    q = urllib.parse.urlencode(params, safe="(),")
    url = f"{rest_base}/rest/v1/eval_tasks?{q}"
    data, err = _http_get_json(url, headers)
    if err:
        return [], err
    if isinstance(data, list):
        return data, None
    return [], f"unexpected JSON type: {type(data)}"


def fetch_eval_tasks_by_keys(
    rest_base: str,
    headers: Dict[str, str],
    keys: List[str],
    lifecycle_allowlist: Optional[List[str]],
) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    """Fetch eval_tasks rows when HAR only exposes human-readable keys (…/tasks/task_… in URLs)."""
    if not keys:
        return [], None
    key_csv = ",".join(keys)
    params = {
        "select": EVAL_TASK_SELECT,
        "key": f"in.({key_csv})",
        "order": "created_at.desc",
    }
    lf = task_lifecycle_postgrest_filter(lifecycle_allowlist)
    if lf:
        params["task_lifecycle_status"] = lf
    q = urllib.parse.urlencode(params, safe="(),")
    url = f"{rest_base}/rest/v1/eval_tasks?{q}"
    data, err = _http_get_json(url, headers)
    if err:
        return [], err
    if isinstance(data, list):
        return data, None
    return [], f"unexpected JSON type: {type(data)}"


def fetch_eval_tasks_for_projects_paginated(
    rest_base: str,
    headers: Dict[str, str],
    project_target_ids: List[str],
    lifecycle_allowlist: Optional[List[str]],
    page_size: int,
    project_id_chunk: int,
) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    """Mirror app list: task_project_target_id=in.(...), optional task_lifecycle_status in/eq."""
    if not project_target_ids:
        return [], None

    all_rows: List[Dict[str, Any]] = []
    chunks: List[List[str]] = [
        project_target_ids[i : i + project_id_chunk]
        for i in range(0, len(project_target_ids), project_id_chunk)
    ]

    lf = task_lifecycle_postgrest_filter(lifecycle_allowlist)

    for proj_chunk in chunks:
        id_csv = ",".join(proj_chunk)
        offset = 0
        while True:
            params: Dict[str, str] = {
                "select": EVAL_TASK_SELECT,
                "task_project_target_id": f"in.({id_csv})",
                "order": "created_at.desc",
                "limit": str(page_size),
                "offset": str(offset),
            }
            if lf:
                params["task_lifecycle_status"] = lf

            q = urllib.parse.urlencode(params, safe="(),")
            url = f"{rest_base}/rest/v1/eval_tasks?{q}"
            data, err = _http_get_json(url, headers)
            if err:
                return [], err
            if not isinstance(data, list):
                return [], f"unexpected JSON type: {type(data)}"
            all_rows.extend(data)
            if len(data) < page_size:
                break
            offset += page_size

    return all_rows, None


def fetch_eval_tasks_for_team_paginated(
    rest_base: str,
    headers: Dict[str, str],
    team_uuid: str,
    lifecycle_allowlist: Optional[List[str]],
    page_size: int,
) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    """
    List eval_tasks for a team (``team_id=eq.…``), optionally filtered by lifecycle, paginated.
    Use when ``task_project_target_id=in.(…)`` from a HAR only captured a subset of project targets;
    team scope includes all tasks visible under RLS for that team.
    """
    tid = (team_uuid or "").strip()
    if not tid:
        return [], "team_id is empty"

    all_rows: List[Dict[str, Any]] = []
    lf = task_lifecycle_postgrest_filter(lifecycle_allowlist)
    offset = 0

    while True:
        params: Dict[str, str] = {
            "select": EVAL_TASK_SELECT,
            "team_id": f"eq.{tid}",
            "order": "created_at.desc",
            "limit": str(page_size),
            "offset": str(offset),
        }
        if lf:
            params["task_lifecycle_status"] = lf

        q = urllib.parse.urlencode(params, safe="(),")
        url = f"{rest_base}/rest/v1/eval_tasks?{q}"
        data, err = _http_get_json(url, headers)
        if err:
            return [], err
        if not isinstance(data, list):
            return [], f"unexpected JSON type: {type(data)}"
        all_rows.extend(data)
        if len(data) < page_size:
            break
        offset += page_size

    return all_rows, None


def collect_from_har(
    har_path: Optional[Path],
    cutoff: datetime,
    cutoff_mode: str,
    lifecycle_allowlist: Optional[List[str]],
    include_development_with_workflow: bool = False,
) -> Tuple[
    Dict[str, Dict[str, Any]],
    set,
    int,
    Dict[str, Any],
    Optional[dict],
]:
    if har_path is None:
        empty_diag = {
            "task_keys_seen_in_request_urls": [],
            "task_keys_seen_in_payloads": [],
            "task_ids_seen_in_payloads_count": 0,
            "project_task_ids_seen_count": 0,
            "project_task_ids_seen_sample": [],
            "task_detail_payloads_found_in_har_count": 0,
            "task_related_calls_missing_body_count": 0,
            "task_related_calls_missing_body": [],
        }
        return {}, set(), 0, empty_diag, None

    har = json.loads(har_path.read_text())
    entries = har.get("log", {}).get("entries", [])

    by_id: Dict[str, Dict[str, Any]] = {}
    scanned_payloads = 0
    task_key_url_re = re.compile(r"/dashboard/data/tasks/(task_[A-Za-z0-9_]+)")
    task_keys_seen_in_urls = set()
    task_keys_seen_in_payloads = set()
    task_ids_seen_in_payloads = set()
    project_task_ids_seen = set()
    task_related_calls_missing_body: List[Dict[str, Any]] = []

    for idx, entry in enumerate(entries):
        req = entry.get("request", {})
        req_url = req.get("url", "")
        if isinstance(req_url, str):
            m = task_key_url_re.search(req_url)
            if m:
                task_keys_seen_in_urls.add(m.group(1))

        text = entry.get("response", {}).get("content", {}).get("text")
        payloads: List[Any] = []
        parsed_url = req_url

        if isinstance(parsed_url, str) and (
            "/dashboard/data/tasks/" in parsed_url or "/rest/v1/eval_tasks" in parsed_url
        ):
            if not isinstance(text, str):
                task_related_calls_missing_body.append(
                    {"entry_index": idx, "url": parsed_url, "reason": "missing_response_text"}
                )

        parsed = maybe_json(text)
        if parsed is not None:
            payloads.append(parsed)
        embedded = extract_embedded_task_wrapper(text)
        if embedded is not None:
            payloads.append(embedded)

        if not payloads:
            continue

        scanned_payloads += len(payloads)
        for payload in payloads:
            if isinstance(payload, list):
                for row in payload:
                    if isinstance(row, dict) and isinstance(row.get("eval_task_id"), str):
                        project_task_ids_seen.add(row["eval_task_id"])

            for raw_task in extract_candidate_tasks(payload):
                task_ids_seen_in_payloads.add(raw_task.get("id"))
                key = raw_task.get("key")
                if isinstance(key, str) and key.startswith("task_"):
                    task_keys_seen_in_payloads.add(key)
                if not row_passes_cutoff(raw_task.get("created_at"), cutoff, cutoff_mode):
                    continue
                if not task_matches_export_inclusion(
                    raw_task,
                    lifecycle_allowlist,
                    include_development_with_workflow,
                ):
                    continue
                task = compact_task(raw_task)
                task_id = task["id"]
                if not task_id:
                    continue
                if task_id in by_id:
                    by_id[task_id] = pick_better(by_id[task_id], task)
                else:
                    by_id[task_id] = task

    diagnostics = {
        "task_keys_seen_in_request_urls": sorted(task_keys_seen_in_urls),
        "task_keys_seen_in_payloads": sorted(task_keys_seen_in_payloads),
        "task_ids_seen_in_payloads_count": len(task_ids_seen_in_payloads),
        "project_task_ids_seen_count": len(project_task_ids_seen),
        "project_task_ids_seen_sample": sorted(project_task_ids_seen)[:50],
        "task_detail_payloads_found_in_har_count": len(by_id),
        "task_related_calls_missing_body_count": len(task_related_calls_missing_body),
        "task_related_calls_missing_body": task_related_calls_missing_body,
    }
    return by_id, project_task_ids_seen, scanned_payloads, diagnostics, har


def parse_project_target_ids(
    cli_value: Optional[str],
    file_path: Optional[str],
) -> List[str]:
    out: List[str] = []
    if file_path:
        p = Path(file_path)
        text = p.read_text().strip()
        if p.suffix.lower() == ".json":
            data = json.loads(text)
            if isinstance(data, list):
                out.extend(str(x).strip() for x in data if str(x).strip())
            else:
                raise ValueError("--project-target-ids-file JSON must be a list of UUID strings")
        else:
            for line in text.splitlines():
                line = line.strip()
                if line and not line.startswith("#"):
                    out.append(line)
    if cli_value:
        for part in cli_value.split(","):
            s = part.strip()
            if s:
                out.append(s)
    env_ids = (os.environ.get("OPENCLAW_TASK_PROJECT_TARGET_IDS") or "").strip()
    if env_ids and not out:
        for part in env_ids.split(","):
            s = part.strip()
            if s:
                out.append(s)
    seen = set()
    unique: List[str] = []
    for x in out:
        if x not in seen:
            seen.add(x)
            unique.append(x)
    return unique


def export_tasks(
    har_path: Optional[Path],
    out_dir: Path,
    cutoff: datetime,
    fetch_api: bool,
    batch_size: int,
    access_token: Optional[str],
    explicit_project_target_ids: List[str],
    lifecycle_allowlist: Optional[List[str]],
    list_page_size: int,
    project_id_chunk: int,
    supabase_url: Optional[str],
    anon_key: Optional[str],
    portal_project_id: Optional[str],
    portal_base_url: Optional[str],
    team_id: Optional[str],
    portal_cookie: Optional[str],
    cutoff_mode: str,
    har_collect_legacy: bool = False,
    static_supabase_url: Optional[str] = None,
    static_anon_key: Optional[str] = None,
    clean_output: bool = True,
    list_by_team: bool = False,
    include_development_with_workflow: bool = False,
    workflow_steps_export: bool = True,
) -> Path:
    collect_path = har_path if har_collect_legacy else None
    by_id, project_task_ids_har, scanned_payloads, diagnostics, har = collect_from_har(
        collect_path,
        cutoff,
        cutoff_mode,
        lifecycle_allowlist,
        include_development_with_workflow,
    )

    api_errors: List[Dict[str, Any]] = []
    api_rows_fetched = 0
    list_source = "har_only"
    rest_base: Optional[str] = None
    headers: Dict[str, str] = {}

    pref_url = (
        (supabase_url or "").strip()
        or (os.environ.get("OPENCLAW_SUPABASE_URL") or "").strip()
        or (os.environ.get("SUPABASE_URL") or "").strip()
    )
    if not pref_url and (static_supabase_url or "").strip():
        pref_url = (static_supabase_url or "").strip()
        diagnostics["supabase_url_from_openclaw_portal_defaults_json"] = True

    pref_anon = (
        (anon_key or "").strip()
        or (os.environ.get("OPENCLAW_SUPABASE_ANON_KEY") or "").strip()
        or (os.environ.get("SUPABASE_ANON_KEY") or "").strip()
    )
    if not pref_anon and (static_anon_key or "").strip():
        pref_anon = (static_anon_key or "").strip()
        diagnostics["supabase_anon_key_from_openclaw_portal_defaults_json"] = True
    if not pref_url and access_token:
        ju = supabase_rest_base_from_jwt(access_token)
        if ju:
            pref_url = ju
            diagnostics["supabase_url_derived_from_jwt_iss"] = True

    portal_target_ids: List[str] = []
    targets_by_id: Dict[str, Dict[str, Any]] = {}
    if portal_project_id:
        pbase = (
            (portal_base_url or "").strip()
            or (os.environ.get("OPENCLAW_PORTAL_BASE_URL") or "").strip()
            or "https://fleetai.com"
        )
        diagnostics["portal_base_url"] = _normalize_portal_base(pbase)
        diagnostics["portal_project_id"] = portal_project_id
        if not team_id:
            api_errors.append(
                {
                    "error": "Portal page-data requires --team-id or OPENCLAW_TEAM_ID (X-Team-ID).",
                }
            )
        else:
            diagnostics["portal_team_id_set"] = True
            ck = (portal_cookie or "").strip() or (
                os.environ.get("OPENCLAW_PORTAL_COOKIE") or ""
            ).strip()
            pdata, perr = fetch_portal_page_data(pbase, portal_project_id, team_id, ck or None)
            if perr:
                api_errors.append({"error": f"portal page-data: {perr}"})
            elif pdata:
                portal_target_ids = extract_task_project_target_ids_from_page_data(pdata)
                diagnostics["portal_task_project_target_ids_count"] = len(portal_target_ids)
                targets_by_id = extract_task_project_targets_by_id_from_page_data(pdata)
                diagnostics["task_project_targets_from_page_data_count"] = len(targets_by_id)
                su, sa = extract_supabase_url_and_anon_from_page_data(pdata)
                if su and not pref_url:
                    pref_url = su
                    diagnostics["supabase_url_from_portal_page_data"] = True
                if sa and not pref_anon:
                    pref_anon = sa
                    diagnostics["supabase_anon_key_from_portal_page_data"] = True

    har_disk: Optional[dict] = har
    har_loaded_from_file = False
    if har_disk is None and har_path is not None and har_path.exists():
        har_disk = json.loads(har_path.read_text(encoding="utf-8"))
        har_loaded_from_file = True

    har_pt_ids: List[str] = []
    if har_disk is not None:
        har_pt_ids = extract_task_project_target_ids_from_har_eval_tasks_urls(har_disk)
        if har_pt_ids:
            diagnostics["task_project_target_ids_from_har_eval_tasks_urls_count"] = len(
                har_pt_ids
            )

    project_target_ids = merge_id_lists(
        portal_target_ids, explicit_project_target_ids, har_pt_ids
    )
    diagnostics["task_project_target_ids_total"] = len(project_target_ids)
    diagnostics["eval_task_list_by_team"] = bool(list_by_team and team_id)

    use_api_list = bool(project_target_ids) or (bool(list_by_team) and bool(team_id))
    use_har_id_batch = not use_api_list and bool(project_task_ids_har) and fetch_api

    har_for_resolve: Optional[dict] = har_disk
    if har_loaded_from_file:
        diagnostics["supabase_har_template_loaded"] = True

    needs_network = fetch_api or use_api_list or bool(portal_project_id)
    if needs_network:
        rest_base, headers, auth_meta = resolve_supabase_fetch_headers(
            har_for_resolve,
            access_token,
            pref_url or None,
            pref_anon or None,
        )
        diagnostics["supabase_rest_base"] = rest_base
        diagnostics["supabase_authorization_source"] = auth_meta.get("authorization_source")
        diagnostics["har_distinct_user_authorization_found"] = auth_meta.get(
            "har_distinct_user_authorization_found"
        )
        diagnostics["rest_base_source"] = auth_meta.get("rest_base_source")
        diagnostics["apikey_source"] = auth_meta.get("apikey_source")
        if auth_meta.get("har_supabase_postgrest_match"):
            diagnostics["har_supabase_postgrest_match"] = auth_meta[
                "har_supabase_postgrest_match"
            ]
        if auth_meta.get("supabase_auth_note"):
            diagnostics["supabase_auth_note"] = auth_meta["supabase_auth_note"]

        if not rest_base or not headers.get("apikey"):
            list_source = "api_missing_config"
            gap = diagnostics.get("supabase_auth_note") or auth_meta.get(
                "supabase_auth_note"
            )
            api_errors.append(
                {
                    "error": gap
                    or (
                        "Missing Supabase REST URL or anon key. "
                        "A user JWT sets Authorization and can derive the REST URL from iss, "
                        "but the publishable anon key is still required for the apikey header. "
                        "Use supabase_url / supabase_anon_key in openclaw_portal_defaults.json, "
                        "portal page-data when it embeds keys, OPENCLAW_SUPABASE_* / SUPABASE_* env, "
                        "CLI flags, or --har (PostgREST /rest/v1 request in the capture)."
                    ),
                }
            )
        elif use_api_list:
            if list_by_team and team_id:
                list_source = "supabase_team_id"
            elif portal_project_id and portal_target_ids and explicit_project_target_ids:
                list_source = "portal_page_data+explicit"
            elif portal_project_id and portal_target_ids:
                list_source = "portal_page_data"
            elif portal_project_id and explicit_project_target_ids:
                list_source = "portal_page_data_empty+explicit"
            elif har_pt_ids:
                list_source = "har_eval_tasks_url_project_targets"
            elif portal_project_id:
                list_source = "portal_page_data_empty"
            else:
                list_source = "explicit_project_targets"
            diagnostics["task_project_target_ids_count"] = len(project_target_ids)
            diagnostics["task_lifecycle_allowlist"] = (
                "not-null"
                if lifecycle_allowlist == ["__postgrest_not_is_null__"]
                else (lifecycle_allowlist if lifecycle_allowlist else "any (all statuses)")
            )
            if list_by_team and team_id:
                rows, err = fetch_eval_tasks_for_team_paginated(
                    rest_base,
                    headers,
                    team_id,
                    lifecycle_allowlist,
                    list_page_size,
                )
            else:
                rows, err = fetch_eval_tasks_for_projects_paginated(
                    rest_base,
                    headers,
                    project_target_ids,
                    lifecycle_allowlist,
                    list_page_size,
                    project_id_chunk,
                )
            if err:
                api_errors.append({"error": err})
            else:
                api_rows_fetched = len(rows)
                for row in rows:
                    if not isinstance(row, dict):
                        continue
                    normalized = normalize_eval_tasks_api_row(row)
                    tid = normalized.get("id")
                    if not tid:
                        continue
                    if not row_passes_cutoff(normalized.get("created_at"), cutoff, cutoff_mode):
                        continue
                    compact = compact_task(
                        {**normalized, "created_by": normalized.get("created_by_id")}
                    )
                    if tid in by_id:
                        by_id[tid] = pick_better(by_id[tid], compact)
                    else:
                        by_id[tid] = compact

            if (
                auth_meta.get("authorization_source") == "anon_apikey_mirror"
                and api_rows_fetched == 0
                and project_target_ids
            ):
                api_errors.append(
                    {
                        "warning": diagnostics.get(
                            "supabase_auth_note",
                            "No rows returned; anon Authorization is usually blocked by RLS.",
                        )
                    }
                )
        elif fetch_api and use_har_id_batch:
            list_source = "har_eval_task_ids"
            ids_to_fetch = sorted(project_task_ids_har)
            for i in range(0, len(ids_to_fetch), batch_size):
                batch = ids_to_fetch[i : i + batch_size]
                rows, err = fetch_eval_tasks_batch(
                    rest_base, headers, batch, lifecycle_allowlist
                )
                if err:
                    api_errors.append({"batch_start": i, "batch_size": len(batch), "error": err})
                    continue
                api_rows_fetched += len(rows)
                for row in rows:
                    if not isinstance(row, dict):
                        continue
                    normalized = normalize_eval_tasks_api_row(row)
                    tid = normalized.get("id")
                    if not tid:
                        continue
                    if not row_passes_cutoff(normalized.get("created_at"), cutoff, cutoff_mode):
                        continue
                    compact = compact_task(
                        {**normalized, "created_by": normalized.get("created_by_id")}
                    )
                    if tid in by_id:
                        by_id[tid] = pick_better(by_id[tid], compact)
                    else:
                        by_id[tid] = compact

            if (
                auth_meta.get("authorization_source") == "anon_apikey_mirror"
                and api_rows_fetched == 0
                and ids_to_fetch
            ):
                api_errors.append(
                    {
                        "warning": diagnostics.get(
                            "supabase_auth_note",
                            "No rows returned; anon Authorization is usually blocked by RLS.",
                        )
                    }
                )
        elif (
            fetch_api
            and har_collect_legacy
            and not use_api_list
            and not project_task_ids_har
        ):
            har_task_keys = sorted(set(diagnostics.get("task_keys_seen_in_request_urls") or []))
            if har_task_keys:
                list_source = "har_eval_task_keys"
                diagnostics["har_eval_task_keys_count"] = len(har_task_keys)
                for i in range(0, len(har_task_keys), batch_size):
                    batch = har_task_keys[i : i + batch_size]
                    rows, err = fetch_eval_tasks_by_keys(
                        rest_base, headers, batch, lifecycle_allowlist
                    )
                    if err:
                        api_errors.append(
                            {
                                "batch_start": i,
                                "batch_size": len(batch),
                                "error": err,
                            }
                        )
                        continue
                    api_rows_fetched += len(rows)
                    for row in rows:
                        if not isinstance(row, dict):
                            continue
                        normalized = normalize_eval_tasks_api_row(row)
                        tid = normalized.get("id")
                        if not tid:
                            continue
                        if not row_passes_cutoff(
                            normalized.get("created_at"), cutoff, cutoff_mode
                        ):
                            continue
                        compact = compact_task(
                            {**normalized, "created_by": normalized.get("created_by_id")}
                        )
                        if tid in by_id:
                            by_id[tid] = pick_better(by_id[tid], compact)
                        else:
                            by_id[tid] = compact
                if (
                    auth_meta.get("authorization_source") == "anon_apikey_mirror"
                    and api_rows_fetched == 0
                    and har_task_keys
                ):
                    api_errors.append(
                        {
                            "warning": diagnostics.get(
                                "supabase_auth_note",
                                "No rows returned; anon Authorization is usually blocked by RLS.",
                            )
                        }
                    )
            else:
                list_source = "none"
                api_errors.append(
                    {
                        "error": "No task list source: use --portal-project-id + --team-id "
                        "(portal page-data), or --project-target-ids, or --har with "
                        "--har-legacy-eval-task-ids (task keys or eval_task ids in the capture).",
                    }
                )
        elif fetch_api and not use_api_list and not project_task_ids_har:
            list_source = "none"
            api_errors.append(
                {
                    "error": "No task list source: use --portal-project-id + --team-id "
                    "(portal page-data), or --project-target-ids, or --har with "
                    "--har-legacy-eval-task-ids.",
                }
            )
        else:
            list_source = "har_only_no_fetch"
    else:
        list_source = "har_only"

    if (
        include_development_with_workflow
        and lifecycle_allowlist is not None
        and lifecycle_allowlist != ["__postgrest_not_is_null__"]
        and rest_base
        and headers.get("apikey")
        and fetch_api
        and use_api_list
    ):
        dev_allow = ["development"]
        dr: List[Dict[str, Any]] = []
        derr: Optional[str] = None
        if list_by_team and team_id:
            dr, derr = fetch_eval_tasks_for_team_paginated(
                rest_base,
                headers,
                team_id,
                dev_allow,
                list_page_size,
            )
        elif project_target_ids:
            dr, derr = fetch_eval_tasks_for_projects_paginated(
                rest_base,
                headers,
                project_target_ids,
                dev_allow,
                list_page_size,
                project_id_chunk,
            )
        if derr:
            api_errors.append({"error": f"development (workflow supplement) fetch: {derr}"})
        else:
            api_rows_fetched += len(dr)
            dev_in = 0
            dev_skip_wf = 0
            dev_skip_cut = 0
            for row in dr:
                if not isinstance(row, dict):
                    continue
                normalized = normalize_eval_tasks_api_row(row)
                tid = normalized.get("id")
                if not tid:
                    continue
                if not row_passes_cutoff(normalized.get("created_at"), cutoff, cutoff_mode):
                    dev_skip_cut += 1
                    continue
                compact = compact_task(
                    {**normalized, "created_by": normalized.get("created_by_id")}
                )
                if not task_has_workflow_export_heuristic(compact):
                    dev_skip_wf += 1
                    continue
                dev_in += 1
                if tid in by_id:
                    by_id[tid] = pick_better(by_id[tid], compact)
                else:
                    by_id[tid] = compact
            diagnostics["development_workflow_supplemental_api_rows"] = len(dr)
            diagnostics["development_workflow_supplemental_merged"] = dev_in
            diagnostics["development_workflow_supplemental_skipped_cutoff"] = dev_skip_cut
            diagnostics[
                "development_workflow_supplemental_skipped_no_workflow_heuristic"
            ] = dev_skip_wf

    _pre = len(by_id)
    _after_cutoff = [
        t
        for t in by_id.values()
        if task_passes_cutoff(t, cutoff, cutoff_mode)
    ]
    tasks = [
        t
        for t in _after_cutoff
        if task_matches_export_inclusion(
            t, lifecycle_allowlist, include_development_with_workflow
        )
    ]
    diagnostics["tasks_removed_by_cutoff_sanitize"] = _pre - len(_after_cutoff)
    diagnostics["tasks_removed_by_lifecycle_allowlist"] = len(_after_cutoff) - len(tasks)
    tasks = sorted(tasks, key=lambda t: (t.get("created_at") or "", t.get("id") or ""))
    if rest_base and headers.get("apikey") and tasks:
        pmap, perr = fetch_profiles_by_ids(rest_base, headers, [t.get("created_by_id") for t in tasks])
        enrich_tasks_with_writers(tasks, pmap)
        diagnostics["task_writer_profile_rows_loaded"] = len(pmap)
        if perr:
            diagnostics["task_writer_profiles_fetch_note"] = perr
        if perr and not pmap:
            api_errors.append(
                {
                    "warning": f"Task writer lookup ({_PROFILES_TABLE}): {perr}",
                }
            )
    for t in tasks:
        ptid = t.get("task_project_target_id")
        if isinstance(ptid, str) and ptid in targets_by_id:
            t["project_target"] = targets_by_id[ptid]
    har_entries = (
        len(har_for_resolve.get("log", {}).get("entries", [])) if har_for_resolve else 0
    )
    source_har_recorded: Optional[str] = None
    if har_path is not None and (
        har_collect_legacy
        or diagnostics.get("supabase_har_template_loaded")
        or bool(har_pt_ids)
    ):
        source_har_recorded = str(har_path)

    output = {
        "source_har": source_har_recorded,
        "list_source": list_source,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "filter": {
            "task_lifecycle_status_allowlist": (
                "not-null (PostgREST not.is.null)"
                if lifecycle_allowlist == ["__postgrest_not_is_null__"]
                else (
                    lifecycle_allowlist
                    if lifecycle_allowlist
                    else "any (all statuses)"
                )
            ),
            "task_lifecycle_status_help": (
                "Default is staging,production; use --lifecycle any for all statuses, "
                "not-null for PostgREST not.is.null (dashboard list-style), or "
                "comma-separated values for PostgREST in.(…) / eq."
            ),
            "include_development_with_workflow": include_development_with_workflow,
            "include_development_with_workflow_help": (
                "When true, supplemental API list for development and final filter keeps "
                "development tasks only if task_modality is tool_use or metadata hints at "
                "tool_use_workflow / steps."
            ),
            "workflow_steps_export_after_tasks": workflow_steps_export,
            "workflow_steps_export_help": (
                "When true and a portal Cookie is set, run export_openclaw_task_workflow_steps.py "
                "after writing tasks JSON. Skip with --no-workflow-steps-export or "
                "OPENCLAW_SKIP_WORKFLOW_STEPS_EXPORT=1."
            ),
            "cutoff": cutoff.isoformat(),
            "cutoff_mode": cutoff_mode,
            "cutoff_mode_help": {
                "gt_instant": "created_at > cutoff (cutoff = start of that UTC calendar day)",
                "on_or_after_utc_date": "UTC date(created_at) >= UTC date(cutoff)",
                "after_utc_date": "UTC date(created_at) > UTC date(cutoff)",
            },
        },
        "stats": {
            "entries_total": har_entries,
            "json_payloads_scanned": scanned_payloads,
            "tasks_exported": len(tasks),
            "api_fetch_enabled": bool(rest_base and headers.get("apikey") and needs_network),
            "api_rows_fetched": api_rows_fetched,
            "api_error_count": len(api_errors),
        },
        "diagnostics": {
            **diagnostics,
            "task_ids_without_har_detail_before_api": max(
                0,
                len(project_task_ids_har) - diagnostics["task_detail_payloads_found_in_har_count"],
            ),
        },
        "api_errors": api_errors,
        "task_project_targets_by_id": targets_by_id,
        "tasks": tasks,
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    removed_before_write = (
        clean_production_export_output_dir(out_dir) if clean_output else 0
    )
    output["stats"]["output_files_removed_before_write"] = removed_before_write

    out_path = out_dir / PRODUCTION_TASKS_EXPORT_FILENAME
    out_path.write_text(json.dumps(output, indent=2))

    wf_summary: Dict[str, Any]
    if workflow_steps_export:
        wf_summary = run_workflow_steps_exporter_subprocess(
            tasks_export_path=out_path,
            workflow_steps_out_dir=out_dir / "workflow-steps-by-task",
            portal_cookie=portal_cookie,
            har_path=har_path,
            clean_workflow_output=clean_output,
            portal_base_url=portal_base_url,
            team_id=team_id,
            tasks_export_count=len(tasks),
        )
        ec = wf_summary.get("exit_code")
        if ec not in (None, 0):
            output["api_errors"].append(
                {
                    "warning": f"workflow_steps_exporter subprocess exited {ec}",
                }
            )
    else:
        wf_summary = {
            "ran": False,
            "skipped": True,
            "reason": "disabled_via_cli_or_env",
        }

    output["stats"]["workflow_steps_export"] = wf_summary
    output["diagnostics"]["workflow_steps_exporter"] = wf_summary
    output["stats"]["api_error_count"] = len(output["api_errors"])
    out_path.write_text(json.dumps(output, indent=2))
    return out_path


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Export eval_tasks via Supabase API + portal page-data (or explicit target ids). "
        "HAR is optional (template keys or legacy id batching only). "
        "After writing tasks JSON, runs per-task workflow export when a portal Cookie is available "
        "(see --no-workflow-steps-export)."
    )
    parser.add_argument(
        "--har",
        default=None,
        help="Optional HAR path: derive Supabase REST URL + anon apikey from a GET/HEAD to "
        "*.supabase.co/rest/v1/… (prefers eval_tasks) when env/CLI omit both; or use with "
        "--har-legacy-eval-task-ids to batch-fetch ids scraped from that capture.",
    )
    parser.add_argument(
        "--har-legacy-eval-task-ids",
        action="store_true",
        help="With --har: also batch-fetch eval_task rows by ids found in the capture (deprecated). "
        "Without this flag, HAR is not used as a task data source.",
    )
    parser.add_argument(
        "--out-dir",
        default=str(Path(__file__).resolve().parent),
        help="Directory to write JSON export.",
    )
    parser.add_argument(
        "--no-clean-output",
        action="store_true",
        help="Do not remove tasks_created_after_export.json from a previous run before writing. "
        "Default is to delete it once the new export is ready (just before write). "
        "Disable cleanup with OPENCLAW_CLEAN_EXPORT_OUTPUT=0 as well.",
    )
    parser.add_argument(
        "--cutoff",
        default="2026-05-05",
        help="Cutoff calendar date (UTC). Accepts YYYY-MM-DD, MM-DD-YYYY, or MM-DD-YY.",
    )
    parser.add_argument(
        "--cutoff-mode",
        choices=("gt_instant", "on_or_after_utc_date", "after_utc_date"),
        default="on_or_after_utc_date",
        help="How created_at is compared to --cutoff: on_or_after_utc_date (default) = UTC "
        "calendar date >= cutoff (includes the entire cutoff day); gt_instant = strictly after "
        "start of cutoff day UTC; after_utc_date = UTC date > cutoff (excludes all of cutoff day).",
    )
    parser.add_argument(
        "--fetch-api",
        action="store_true",
        help="Fetch from Supabase (implied when portal/project-target ids or --har-legacy-eval-task-ids+--har).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=40,
        help="Task UUIDs per request when batching by id from HAR (legacy).",
    )
    parser.add_argument(
        "--access-token",
        default=None,
        help="Supabase session JWT. Also env OPENCLAW_SUPABASE_ACCESS_TOKEN.",
    )
    parser.add_argument(
        "--supabase-cookie-file",
        default=None,
        help="File: raw Cookie header. If no JWT in env/CLI, extract sb-{projectRef}-auth-token for "
        "the host from --supabase-url, OPENCLAW_SUPABASE_URL, openclaw_portal_defaults.json "
        "(supabase_url), or --har if URL unset.",
    )
    parser.add_argument(
        "--supabase-url",
        default=None,
        help="https://….supabase.co — OPENCLAW_SUPABASE_URL, SUPABASE_URL, or supabase_url in "
        "openclaw_portal_defaults.json.",
    )
    parser.add_argument(
        "--anon-key",
        default=None,
        help="Supabase anon (publishable) key — OPENCLAW_SUPABASE_ANON_KEY, SUPABASE_ANON_KEY, or "
        "supabase_anon_key in openclaw_portal_defaults.json.",
    )
    parser.add_argument(
        "--project-target-ids",
        default=None,
        help="Comma-separated task_project_target UUIDs (eval task project targets). "
        "Also OPENCLAW_TASK_PROJECT_TARGET_IDS when unset.",
    )
    parser.add_argument(
        "--project-target-ids-file",
        default=None,
        help="File: one UUID per line, or JSON array of UUIDs.",
    )
    parser.add_argument(
        "--lifecycle",
        default=None,
        help="Comma-separated task_lifecycle_status values (PostgREST eq. for one, in.(…) for several). "
        "Default when omitted: OPENCLAW_TASK_LIFECYCLE env or any/all statuses. "
        "Use \"not-null\" for not.is.null (matches many HAR list queries).",
    )
    parser.add_argument(
        "--list-page-size",
        type=int,
        default=1000,
        help="Page size for API list requests (default 1000).",
    )
    parser.add_argument(
        "--project-id-chunk",
        type=int,
        default=80,
        help="Max project UUIDs per in.(…) clause (URL size limit guard).",
    )
    parser.add_argument(
        "--portal-project-id",
        default=None,
        help="Web portal project UUID (…/dashboard/data/projects/{id}). "
        "Also OPENCLAW_PORTAL_PROJECT_ID, else openclaw_portal_defaults.json.",
    )
    parser.add_argument(
        "--portal-base-url",
        default=None,
        help="Portal origin (default https://fleetai.com). Env OPENCLAW_PORTAL_BASE_URL.",
    )
    parser.add_argument(
        "--team-id",
        default=None,
        help="X-Team-ID header for page-data. Env OPENCLAW_TEAM_ID, else openclaw_portal_defaults.json.",
    )
    parser.add_argument(
        "--portal-cookie",
        default=None,
        help="Cookie header for authenticated portal requests. Env OPENCLAW_PORTAL_COOKIE. "
        "If it includes chunked sb-<ref>-auth-token.* keys (Fleet + Supabase session), the "
        "session JWT is decoded when OPENCLAW_SUPABASE_ACCESS_TOKEN is unset; refs are taken "
        "from cookie names if needed, and the REST URL follows from the JWT iss inside export_tasks.",
    )
    parser.add_argument(
        "--portal-cookie-file",
        default=None,
        help="Read portal Cookie from file (trimmed). Used when --portal-cookie is unset.",
    )
    parser.add_argument(
        "--list-by-team",
        action="store_true",
        help="Fetch eval_tasks with PostgREST team_id=eq.… (paginated) instead of "
        "task_project_target_id=in.(…). Use when a HAR only embedded a subset of targets in "
        "list URLs — the full team list can be much larger. Requires --team-id / "
        "OPENCLAW_TEAM_ID / defaults. Env OPENCLAW_EVAL_TASK_LIST_BY_TEAM=1 for the same.",
    )
    parser.add_argument(
        "--include-development-with-workflow",
        action="store_true",
        help="After the primary lifecycle fetch (e.g. staging,production), run a supplemental "
        "paginated query for task_lifecycle_status=development and merge rows that pass a "
        "tool-use / workflow metadata heuristic. Skipped for --lifecycle any or not-null. "
        "Env OPENCLAW_INCLUDE_DEVELOPMENT_WITH_WORKFLOW=1 for the same.",
    )
    parser.add_argument(
        "--no-workflow-steps-export",
        action="store_true",
        help="Do not run export_openclaw_task_workflow_steps.py after writing tasks JSON. "
        "Default is to run it when a portal Cookie is available. "
        "Env OPENCLAW_SKIP_WORKFLOW_STEPS_EXPORT=1 for the same.",
    )
    args = parser.parse_args()

    har_p: Optional[Path] = None
    if args.har and str(args.har).strip():
        har_p = Path(args.har.strip())

    export_defaults = read_openclaw_export_defaults(__file__)

    cli_portal = (args.portal_project_id or "").strip() or None
    env_portal = (os.environ.get("OPENCLAW_PORTAL_PROJECT_ID") or "").strip() or None
    if cli_portal:
        portal_pid = cli_portal
    elif env_portal:
        portal_pid = env_portal
    elif export_defaults.portal_project_id:
        portal_pid = export_defaults.portal_project_id
    else:
        portal_pid = None

    team_id = (
        (args.team_id or "").strip()
        or (os.environ.get("OPENCLAW_TEAM_ID") or "").strip()
        or export_defaults.team_id
        or None
    )
    if portal_pid and not team_id:
        parser.error(
            "Portal page-data requires a team id: --team-id, OPENCLAW_TEAM_ID, or "
            "team_id in openclaw_portal_defaults.json (when portal_project_id is set)."
        )

    project_ids = parse_project_target_ids(args.project_target_ids, args.project_target_ids_file)
    if args.lifecycle is not None and str(args.lifecycle).strip():
        raw_lifecycle = str(args.lifecycle).strip()
    else:
        raw_lifecycle = (os.environ.get("OPENCLAW_TASK_LIFECYCLE") or "").strip() or "any"
    lifecycle_allowlist = parse_task_lifecycle_allowlist(raw_lifecycle)

    cutoff = parse_cutoff_date(args.cutoff)

    if args.har_legacy_eval_task_ids and har_p is None:
        parser.error("--har-legacy-eval-task-ids requires --har")

    list_by_team = bool(args.list_by_team) or (
        (os.environ.get("OPENCLAW_EVAL_TASK_LIST_BY_TEAM") or "").strip().lower()
        in ("1", "true", "yes", "on")
    )
    include_development_with_workflow = bool(args.include_development_with_workflow) or (
        (os.environ.get("OPENCLAW_INCLUDE_DEVELOPMENT_WITH_WORKFLOW") or "")
        .strip()
        .lower()
        in ("1", "true", "yes", "on")
    )
    skip_workflow_steps_export = bool(args.no_workflow_steps_export) or (
        (os.environ.get("OPENCLAW_SKIP_WORKFLOW_STEPS_EXPORT") or "")
        .strip()
        .lower()
        in ("1", "true", "yes", "on")
    )
    workflow_steps_export = not skip_workflow_steps_export
    if list_by_team and not team_id:
        parser.error(
            "--list-by-team requires --team-id, OPENCLAW_TEAM_ID, or team_id in "
            "openclaw_portal_defaults.json"
        )

    has_task_list_source = (
        bool(project_ids) or bool(portal_pid) or (list_by_team and bool(team_id))
    )
    legacy_har_batch = bool(args.har_legacy_eval_task_ids and har_p is not None)
    if not has_task_list_source and not legacy_har_batch:
        parser.error(
            "Provide a task list source: portal project + team (CLI, OPENCLAW_*, or "
            "openclaw_portal_defaults.json) with portal cookie, and/or --project-target-ids / "
            "--project-target-ids-file / OPENCLAW_TASK_PROJECT_TARGET_IDS; or pass --har with "
            "--har-legacy-eval-task-ids for deprecated HAR-scraped id batching; or --list-by-team "
            "with team_id."
        )

    fetch_api = args.fetch_api or has_task_list_source or legacy_har_batch

    portal_cookie_resolved = (args.portal_cookie or "").strip() or (
        os.environ.get("OPENCLAW_PORTAL_COOKIE") or ""
    ).strip()
    pcf = (args.portal_cookie_file or "").strip()
    if pcf:
        pcf_path = Path(pcf)
        if not pcf_path.is_file():
            parser.error(f"--portal-cookie-file: not found: {pcf_path}")
        portal_cookie_resolved = pcf_path.read_text(encoding="utf-8").strip()

    access_token_resolved = ((args.access_token or "").strip() or None) or (
        (os.environ.get("OPENCLAW_SUPABASE_ACCESS_TOKEN") or "").strip() or None
    )
    if not access_token_resolved and args.supabase_cookie_file:
        ck_path = Path(args.supabase_cookie_file.strip())
        cookie_text = ck_path.read_text(encoding="utf-8")
        rest_base = resolve_cli_supabase_rest_base(
            args.supabase_url, export_defaults.supabase_url, har_p
        )
        ref = supabase_project_ref_from_rest_base(rest_base or "")
        extracted: Optional[str] = None
        if ref:
            extracted = extract_access_token_from_portal_cookie(cookie_text, ref)
        if not extracted:
            extracted = extract_access_token_from_portal_cookie_any_ref(cookie_text)
        if not extracted:
            hint = (
                f"no sb-<ref>-auth-token session for ref {ref!r}"
                if ref
                else "no sb-<ref>-auth-token chunks decodable to a Supabase user JWT"
            )
            parser.error(f"--supabase-cookie-file: {hint}.")
        access_token_resolved = extracted

    if not access_token_resolved and portal_cookie_resolved:
        rest_base = resolve_cli_supabase_rest_base(
            args.supabase_url, export_defaults.supabase_url, har_p
        )
        ref = supabase_project_ref_from_rest_base(rest_base or "")
        if ref:
            extracted = extract_access_token_from_portal_cookie(portal_cookie_resolved, ref)
            if extracted:
                access_token_resolved = extracted
        if not access_token_resolved:
            access_token_resolved = extract_access_token_from_portal_cookie_any_ref(
                portal_cookie_resolved
            )

    out_path = export_tasks(
        har_p,
        Path(args.out_dir),
        cutoff,
        fetch_api=fetch_api,
        batch_size=max(1, args.batch_size),
        access_token=access_token_resolved,
        explicit_project_target_ids=project_ids,
        lifecycle_allowlist=lifecycle_allowlist,
        list_page_size=max(1, args.list_page_size),
        project_id_chunk=max(1, args.project_id_chunk),
        supabase_url=args.supabase_url,
        anon_key=args.anon_key,
        static_supabase_url=export_defaults.supabase_url,
        static_anon_key=export_defaults.supabase_anon_key,
        portal_project_id=portal_pid,
        portal_base_url=args.portal_base_url,
        team_id=team_id,
        portal_cookie=portal_cookie_resolved or None,
        cutoff_mode=args.cutoff_mode,
        har_collect_legacy=args.har_legacy_eval_task_ids,
        clean_output=should_clean_export_output(args.no_clean_output),
        list_by_team=list_by_team,
        include_development_with_workflow=include_development_with_workflow,
        workflow_steps_export=workflow_steps_export,
    )
    print(out_path)


if __name__ == "__main__":
    main()
