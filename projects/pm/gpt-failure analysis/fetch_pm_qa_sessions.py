#!/usr/bin/env python3
"""
Download PM eval **transcripts** and **verifier** rows for QA sessions listed in ``sessions.txt``.

Fleet’s UI loads data from **Supabase PostgREST** (see a capture such as ``pmsessiontrace.har``):

1. **Transcript (run JSON)** — ``session_messages`` filtered by ``session_id`` (the QA session UUID
   from ``/work/problems/qa-session/<uuid>``), same ``select`` / ``order`` / ``limit`` as the browser.
2. **Verifier** — ``verifier_executions`` filtered by ``environment_id``, which equals the
   simulator **instance** id from ``sessions.instance`` for that session.

Auth: **anon ``apikey``** plus **user JWT** in ``Authorization: Bearer …``. The JWT is read from
the portal **Cookie** (``sb-<project_ref>-auth-token.*`` chunks), same pattern as other exporters.

Supabase **URL + anon key** come from (first hit wins):

- ``--from-har`` → ``extract_supabase_postgrest_template`` (any ``*.supabase.co/rest/v1/…`` GET)
- else ``projects/openclaw/trace-exports/openclaw_portal_defaults.json`` (``supabase_url``,
  ``supabase_anon_key``)

``X-Team-ID`` is **not** required for these PostgREST calls.

Input / output paths match the previous version (``sessions.txt`` → ``task_*/runN.json`` and
``runN-verifier.json`` with ``{"executions": [...]}``).

Examples::

  python3 fetch_pm_qa_sessions.py --dry-run
  python3 fetch_pm_qa_sessions.py --from-har ~/Downloads/pmsessiontrace.har \\
    --portal-cookie-file ~/.fleet_cookie.txt
  python3 fetch_pm_qa_sessions.py --portal-cookie-file ~/.fleet_cookie.txt
  python3 fetch_pm_qa_sessions.py --from-har ~/Downloads/pmsessiontrace.har \\
    --print-qa-session-urls
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import urllib.parse
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple
from urllib.parse import urlparse

HERE = Path(__file__).resolve().parent
TRACE_EXPORTS = HERE.parent.parent / "openclaw" / "trace-exports"
sys.path.insert(0, str(TRACE_EXPORTS))

from export_openclaw_production_tasks import (  # noqa: E402
    _http_get_json,
    extract_supabase_postgrest_template,
    _normalize_supabase_rest_base,
)
from openclaw_portal_defaults import read_openclaw_export_defaults  # noqa: E402

# Matches Fleet UI (see pmsessiontrace.har).
SESSION_MESSAGES_SELECT = (
    "id,created_at,role,content,tool_call_id,tool_calls,position,metadata,tokens"
)
VERIFIER_EXECUTIONS_SELECT = (
    "id,created_at,score,success,stdout,execution_time_ms,result,verifier_id,"
    "verifier_versions(id,version,display_src,verifier_id,verifiers(id,key))"
)

TASK_LINE_RE = re.compile(
    r"^\s*task:\s*https://(?:www\.)?fleetai\.com/dashboard/data/tasks/(task_\S+)",
    re.I,
)
BAND_TASK_RE = re.compile(r"\]\s+(task_[a-z0-9_]+)\s*$", re.I)
RUN_BAND_RE = re.compile(r"^\s*-\s*gpt-5\.5\s*#(\d+)", re.I)
SESSION_URL_RE = re.compile(
    r"^\s*https://(?:www\.)?fleetai\.com/work/problems/qa-session/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\s*$",
    re.I,
)


def _defaults_anchor() -> Path:
    return TRACE_EXPORTS / "export_openclaw_production_tasks.py"


def _load_export_defaults() -> Any:
    return read_openclaw_export_defaults(str(_defaults_anchor()))


def parse_sessions_file(path: Path) -> List[Tuple[str, int, str]]:
    """Returns list of (task_key, run_index 1..5, qa_session_uuid)."""
    text = path.read_text(encoding="utf-8")
    current_task: Optional[str] = None
    pending_run: Optional[int] = None
    rows: List[Tuple[str, int, str]] = []

    for raw in text.splitlines():
        line = raw.rstrip()
        if not line.strip():
            continue
        m = BAND_TASK_RE.search(line)
        if m:
            current_task = m.group(1)
            pending_run = None
            continue
        m = TASK_LINE_RE.match(line)
        if m:
            current_task = m.group(1)
            pending_run = None
            continue
        m = RUN_BAND_RE.match(line)
        if m:
            pending_run = int(m.group(1))
            continue
        m = SESSION_URL_RE.match(line)
        if m:
            if current_task is None or pending_run is None:
                continue
            rows.append((current_task, pending_run, m.group(1).lower()))
            pending_run = None
            continue

    return rows


def supabase_project_ref_from_rest_base(rest_base: str) -> Optional[str]:
    host = (urlparse(rest_base).hostname or "").lower()
    if not host.endswith(".supabase.co"):
        return None
    return host.split(".")[0]


def portal_cookie_supabase_access_token(cookie: str, project_ref: str) -> Optional[str]:
    """
    Decode ``sb-<project_ref>-auth-token.N`` cookie fragments → JSON → ``access_token`` string.
    """
    prefix = f"sb-{project_ref}-auth-token."
    parts: Dict[int, str] = {}
    for segment in cookie.split(";"):
        segment = segment.strip()
        if not segment.startswith(prefix):
            continue
        rest = segment[len(prefix) :]
        if "=" not in rest:
            continue
        idx_s, val = rest.split("=", 1)
        try:
            idx = int(idx_s)
        except ValueError:
            continue
        parts[idx] = urllib.parse.unquote(val.strip())

    if not parts:
        return None
    blob = "".join(parts[i] for i in sorted(parts))
    if blob.startswith("base64-"):
        blob = blob[7:]
    pad = (-len(blob)) % 4
    blob += "=" * pad
    try:
        raw = base64.b64decode(blob)
        tok = json.loads(raw.decode("utf-8"))
    except (ValueError, json.JSONDecodeError, OSError):
        return None
    at = tok.get("access_token")
    return at.strip() if isinstance(at, str) and at.strip() else None


def resolve_supabase_rest(
    har: Optional[dict],
    defaults: Any,
) -> Tuple[str, str, Dict[str, str], str]:
    """
    (rest_base_host_only, anon_key, optional_header_template_from_har, provenance_tag).
    rest_base is ``https://<ref>.supabase.co`` without ``/rest/v1``.
    """
    if har is not None:
        b, k, hm, tag = extract_supabase_postgrest_template(har)
        if isinstance(b, str) and b.strip() and isinstance(k, str) and k.strip():
            return _normalize_supabase_rest_base(b), k.strip(), dict(hm or {}), f"har:{tag or 'rest_v1'}"

    sup_url = getattr(defaults, "supabase_url", None) or ""
    sup_anon = getattr(defaults, "supabase_anon_key", None) or ""
    sup_url = sup_url.strip() if isinstance(sup_url, str) else ""
    sup_anon = sup_anon.strip() if isinstance(sup_anon, str) else ""
    if not sup_url or not sup_anon:
        raise RuntimeError(
            "Missing Supabase config: pass --from-har with a Fleet HAR containing *.supabase.co "
            "requests, or set supabase_url and supabase_anon_key in "
            "projects/openclaw/trace-exports/openclaw_portal_defaults.json"
        )
    return _normalize_supabase_rest_base(sup_url), sup_anon, {}, "openclaw_portal_defaults.json"


def build_supabase_headers(
    anon_key: str,
    user_jwt: str,
    har_template: Dict[str, str],
) -> Dict[str, str]:
    """Browser-like PostgREST headers (HAR template fills accept / x-client-info when present)."""
    accept = (har_template.get("accept") or "").strip() or "*/*"
    # HAR often captures ``Accept: application/vnd.pgrst.object+json`` (single row). List
    # queries need ``*/*`` or PostgREST returns 406 / empty (see export_openclaw_production_tasks).
    if "vnd.pgrst.object" in accept.lower():
        accept = "*/*"
    x_client = (har_template.get("x-client-info") or "").strip() or "supabase-ssr/0.9.0 createBrowserClient"
    prof = (har_template.get("accept-profile") or "").strip() or "public"
    return {
        "apikey": anon_key,
        "Authorization": f"Bearer {user_jwt}",
        "accept": accept,
        "accept-profile": prof,
        "x-client-info": x_client,
        "accept-encoding": "gzip, deflate",
    }


def _rest_url(rest_base: str, table: str, params: List[Tuple[str, str]]) -> str:
    qs = urllib.parse.urlencode(params)
    return f"{_normalize_supabase_rest_base(rest_base)}/rest/v1/{table}?{qs}"


def fetch_session_instance(rest_base: str, headers: Dict[str, str], session_id: str) -> Tuple[Optional[str], Optional[str]]:
    """``sessions.instance`` — used as ``environment_id`` on ``verifier_executions``."""
    url = _rest_url(
        rest_base,
        "sessions",
        [
            ("select", "instance"),
            ("id", f"eq.{session_id}"),
        ],
    )
    data, err = _http_get_json(url, headers)
    if err:
        return None, err
    if not isinstance(data, list) or not data:
        return None, "sessions query returned empty (no row for this session id)"
    inst = data[0].get("instance") if isinstance(data[0], dict) else None
    if not isinstance(inst, str) or not inst.strip():
        return None, "sessions row has no string `instance`"
    return inst.strip(), None


def fetch_session_messages(rest_base: str, headers: Dict[str, str], session_id: str) -> Tuple[Any, Optional[str]]:
    url = _rest_url(
        rest_base,
        "session_messages",
        [
            ("select", SESSION_MESSAGES_SELECT),
            ("session_id", f"eq.{session_id}"),
            ("order", "position.asc"),
            ("limit", "2000"),
        ],
    )
    return _http_get_json(url, headers)


def fetch_verifier_executions(rest_base: str, headers: Dict[str, str], environment_id: str) -> Tuple[Any, Optional[str]]:
    url = _rest_url(
        rest_base,
        "verifier_executions",
        [
            ("select", VERIFIER_EXECUTIONS_SELECT),
            ("environment_id", f"eq.{environment_id}"),
            ("order", "created_at.desc"),
            ("limit", "20"),
        ],
    )
    return _http_get_json(url, headers)


def har_entries(har_path: Path) -> Iterator[dict]:
    har = json.loads(har_path.read_text(encoding="utf-8"))
    log = har.get("log")
    if not isinstance(log, dict):
        return
    entries = log.get("entries")
    if not isinstance(entries, list):
        return
    for e in entries:
        if isinstance(e, dict):
            yield e


def print_qa_session_urls_from_har(har_path: Path) -> None:
    seen: set = set()
    for e in har_entries(har_path):
        req = e.get("request")
        if not isinstance(req, dict):
            continue
        url = req.get("url")
        method = (req.get("method") or "").upper()
        if not isinstance(url, str):
            continue
        lu = url.lower()
        if "qa-session" not in lu and "qa_sessions" not in lu:
            continue
        key = (method, url)
        if key in seen:
            continue
        seen.add(key)
        print(f"{method}\t{url}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument(
        "--sessions-file",
        type=Path,
        default=HERE / "sessions.txt",
        help="Path to sessions list (default: ./sessions.txt next to this script)",
    )
    ap.add_argument(
        "--out-dir",
        type=Path,
        default=HERE,
        help="Directory containing task_* folders (default: this script's directory)",
    )
    ap.add_argument("--portal-cookie", default=os.environ.get("OPENCLAW_PORTAL_COOKIE") or "")
    ap.add_argument("--portal-cookie-file", type=Path, default=None)
    ap.add_argument("--dry-run", action="store_true", help="Parse sessions and print planned writes only")
    ap.add_argument("--only-task", default="", help="Restrict to a single task_* key")
    ap.add_argument("--keep-raw", action="store_true", help="Also write runN-fetch-raw.json (messages + verifier payloads)")
    ap.add_argument(
        "--from-har",
        type=Path,
        default=None,
        help="HAR with *.supabase.co/rest/v1/* calls (optional; improves header defaults + Supabase URL/anon)",
    )
    ap.add_argument(
        "--print-qa-session-urls",
        action="store_true",
        help="Print Fleet qa-session page URLs from --from-har and exit",
    )
    args = ap.parse_args()

    if args.print_qa_session_urls:
        if not args.from_har or not args.from_har.is_file():
            ap.error("--print-qa-session-urls requires --from-har pointing to a HAR file")
        print_qa_session_urls_from_har(args.from_har)
        raise SystemExit(0)

    cookie = (args.portal_cookie or "").strip()
    if args.portal_cookie_file and args.portal_cookie_file.is_file():
        cookie = args.portal_cookie_file.read_text(encoding="utf-8").strip()

    if not args.sessions_file.is_file():
        print(f"Missing sessions file: {args.sessions_file}", file=sys.stderr)
        raise SystemExit(2)

    rows = parse_sessions_file(args.sessions_file)
    if args.only_task.strip():
        ot = args.only_task.strip()
        rows = [(t, n, u) for (t, n, u) in rows if t == ot]

    if not rows:
        print("No (task, run, session) rows parsed; check sessions.txt format.", file=sys.stderr)
        raise SystemExit(2)

    print(f"Parsed {len(rows)} session row(s) from {args.sessions_file}", file=sys.stderr)

    if args.dry_run:
        for task_key, run_idx, session_uuid in rows:
            print(f"[dry-run] would fetch session {session_uuid} → {task_key}/run{run_idx}.json (+ verifier)")
        raise SystemExit(0)

    if not cookie:
        print(
            "Missing portal cookie: pass --portal-cookie-file or set OPENCLAW_PORTAL_COOKIE.",
            file=sys.stderr,
        )
        raise SystemExit(2)

    har: Optional[dict] = None
    if args.from_har and args.from_har.is_file():
        har = json.loads(args.from_har.read_text(encoding="utf-8"))

    try:
        defaults = _load_export_defaults()
        rest_base, anon, har_hm, src = resolve_supabase_rest(har, defaults)
    except RuntimeError as e:
        print(str(e), file=sys.stderr)
        raise SystemExit(2)

    pref = supabase_project_ref_from_rest_base(rest_base)
    if not pref:
        print(f"Could not parse Supabase project ref from rest base: {rest_base}", file=sys.stderr)
        raise SystemExit(2)

    jwt = portal_cookie_supabase_access_token(cookie, pref)
    if not jwt:
        print(
            f"Could not decode sb-{pref}-auth-token.* from portal cookie (need logged-in Fleet session).",
            file=sys.stderr,
        )
        raise SystemExit(2)

    headers = build_supabase_headers(anon, jwt, har_hm)
    print(f"Supabase: {rest_base} (config from {src})", file=sys.stderr)

    errors = 0
    for task_key, run_idx, session_uuid in rows:
        task_dir = args.out_dir / task_key
        task_dir.mkdir(parents=True, exist_ok=True)

        instance_id, ierr = fetch_session_instance(rest_base, headers, session_uuid)
        if ierr:
            print(f"[error] {task_key} run{run_idx} session={session_uuid} instance: {ierr}", file=sys.stderr)
            errors += 1
            continue

        messages, merr = fetch_session_messages(rest_base, headers, session_uuid)
        if merr:
            print(f"[error] {task_key} run{run_idx} session_messages: {merr}", file=sys.stderr)
            errors += 1
            continue
        if not isinstance(messages, list):
            print(
                f"[error] {task_key} run{run_idx} session_messages: expected JSON array, got {type(messages).__name__}",
                file=sys.stderr,
            )
            errors += 1
            continue

        ver_rows, verr = fetch_verifier_executions(rest_base, headers, instance_id)
        if verr:
            print(f"[warn] {task_key} run{run_idx} verifier_executions: {verr}", file=sys.stderr)
            ver_rows = []

        if args.keep_raw:
            raw_path = task_dir / f"run{run_idx}-fetch-raw.json"
            raw_path.write_text(
                json.dumps(
                    {"session_id": session_uuid, "instance": instance_id, "messages": messages, "verifier_rows": ver_rows},
                    indent=2,
                    ensure_ascii=False,
                )
                + "\n",
                encoding="utf-8",
            )

        run_path = task_dir / f"run{run_idx}.json"
        run_path.write_text(json.dumps(messages, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

        if isinstance(ver_rows, list) and len(ver_rows) > 0:
            vpath = task_dir / f"run{run_idx}-verifier.json"
            vpath.write_text(
                json.dumps({"executions": ver_rows}, indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )
            print(f"wrote {run_path} + {vpath} (instance={instance_id})", file=sys.stderr)
        else:
            print(f"wrote {run_path} (no verifier rows; instance={instance_id})", file=sys.stderr)

    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
