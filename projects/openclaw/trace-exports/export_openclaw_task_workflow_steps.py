#!/usr/bin/env python3
"""
For each task in a tasks export JSON (e.g. tasks_created_after_export.json), fetch the
Fleet task RSC payload and write one workflow-steps JSON **only when** the parsed workflow has at
least one step (`step_count_total` > 0; same JSON shape as `task_workflow_steps_export.json`
otherwise). Zero-step outcomes skip creating/updating the file and remove a stale file if present.

The dashboard loads full `tool_use_workflow` via a **POST** to:

  {portal}/dashboard/data/tasks/{task_key}

**PM (project-manager) eval boards** use the same endpoint. Captures such as ``pmtrace.har`` may
also show POSTs keyed by task **UUID** in the JSON body; those responses may omit
``tool_use_workflow``. This exporter always POSTs using each row’s string **``key``** (``task_…``)
for the URL path and the first body element — match that shape in DevTools when debugging PM.

**Runtime configuration** (API-style): set portal session cookie and Next.js action headers
from your browser session — `--portal-cookie` / `--portal-cookie-file` / OPENCLAW_PORTAL_COOKIE,
`--next-action` / OPENCLAW_NEXT_ACTION, `--next-router-state-tree[-file]` /
OPENCLAW_NEXT_ROUTER_STATE_TREE, optional OPENCLAW_X_DEPLOYMENT_ID and OPENCLAW_USER_AGENT.

`--derive-fleet-headers` (or OPENCLAW_DERIVE_FLEET_HEADERS=1): **Cookie is still required**
(session secret). From one captured **Next-Router-State-Tree** (same as today: env, file, HAR,
bundled JSON, or CLI), the script substitutes each task's `task_key` into the encoded tree so POSTs track the
correct segment. If **Next-Action** or **x-deployment-id** is missing, a single **GET** to the
first task's RSC URL is used to scrape `createServerReference("…", … "getTaskDetails")` and/or
read deployment headers — values are **deployment-specific** (new Fleet deploy → re-probe or
set headers manually).

**Team id** defaults from `openclaw_portal_defaults.json` (same folder as this script) when
`--team-id` and `OPENCLAW_TEAM_ID` are unset; HAR-derived POST body team id still applies after that.

`--from-har` is **optional** (dev convenience): fills missing header values from a capture.
Explicit flags and env vars always win over HAR.

**Bundled defaults** — If ``--from-har`` is **not** passed, this script looks for
``fleet_task_rsc_defaults.json`` next to this file (same folder as ``openclaw_portal_defaults.json``).
Populate it once from a capture::

  python3 export_openclaw_task_workflow_steps.py \\
    --dump-rsc-defaults-from-har /path/to/capture.har \\
    > fleet_task_rsc_defaults.json

Then routine runs only need a portal cookie; no HAR path. **Refresh** that JSON after a major
Fleet/Vercel deploy if POSTs stop returning ``tool_use_workflow``.

If **no** router tree is available (no env, file, HAR, or bundled JSON), the exporter operates in **cookie-only**
mode: when **Next-Action** is known (``OPENCLAW_NEXT_ACTION``, ``--derive-fleet-headers`` probe,
or HAR), it **POST**s to ``…/dashboard/data/tasks/{task_key}`` **without** the
``Next-Router-State-Tree`` header (dashboard-style body ``[task_key, team_id]``)—that is how
current Fleet serves ``tool_use_workflow``. Without Next-Action it falls back to RSC **GET** only,
which often omits workflow data; then use ``--derive-fleet-headers``, DevTools, ``--from-har``, or
``OPENCLAW_NEXT_ROUTER_STATE_TREE``.

**Typical batch:** refresh `tasks_created_after_export.json` with
`export_openclaw_production_tasks.py`, then run with `--tasks-json` and the env/flags above.
Default output is `./workflow-steps-by-task/` next to this file.

By default, **previous** ``*_workflow_steps.json`` files under ``--out-dir`` are deleted before
writing (avoids stale per-task files). Use ``--no-clean-output`` or ``OPENCLAW_CLEAN_EXPORT_OUTPUT=0``
to skip.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from openclaw_portal_defaults import read_openclaw_portal_defaults

PREVIEW_MAX_LEN = 400

# Next.js / Flight sends parentheses in segment names (e.g. "(platform)") unescaped in the
# router-state query/header; urllib.parse.quote encodes them unless listed in safe=.
ROUTER_TREE_QUOTE_SAFE = "()"


def _default_workflow_steps_out_dir() -> str:
    """Per-task JSON files live next to this script under workflow-steps-by-task/."""
    return str(Path(__file__).resolve().parent / "workflow-steps-by-task")


WORKFLOW_STEPS_FILE_SUFFIX = "_workflow_steps.json"


def _should_clean_export_output(cli_no_clean: bool) -> bool:
    if cli_no_clean:
        return False
    env = (os.environ.get("OPENCLAW_CLEAN_EXPORT_OUTPUT") or "1").strip().lower()
    if env in ("0", "false", "no", "off"):
        return False
    return True


def clean_workflow_steps_output_dir(out_dir: Path) -> int:
    """Remove prior per-task workflow JSON files (*_workflow_steps.json). Returns delete count."""
    if not out_dir.is_dir():
        return 0
    n = 0
    pattern = f"*{WORKFLOW_STEPS_FILE_SUFFIX}"
    for p in out_dir.glob(pattern):
        if p.is_file():
            p.unlink()
            n += 1
    return n


# Flight rows use hex ids on the wire (e.g. 9, a=10, d1=209). Only matching \\d+ misses
# boundaries like "a:T…," and merges multiple rows into one payload.
# Allow whitespace after ':'; match `{` / `[` JSON rows or `T…,` template rows (React Flight).
FLIGHT_CHUNK_START_RE = re.compile(
    r"([0-9a-fA-F]+):\s*(?:T[0-9a-fA-F]+,|\{|\[)"
)
RESULT_REF_RE = re.compile(r"^\$([0-9a-fA-F]+)$")


def _flight_wire_row_id(chunk_id: str) -> int:
    """Decode a Flight chunk id from the RSC stream (hexadecimal)."""
    return int(chunk_id, 16)


def _tool_result_row_ref(ref: str) -> int:
    """
    Map a tool result $ref token to a Flight row index.

    Must use the same radix as ``_flight_wire_row_id`` / ``parse_flight_payloads`` (hex).
    Workflow refs like ``$1e``, ``$1f``, ``$20``, … ``$29`` are one hex sequence; treating
    ``$20``–``$29`` as decimal (because ``str.isdigit()``) pointed at the wrong rows — e.g.
    ``$29`` → row 29 (page metadata) instead of row 0x29 (41) with the tool payload.
    """
    return int(ref, 16)

TASK_DATA_POST_PATH = "/dashboard/data/tasks/"

# Shipped / operator-maintained: Next-Action + router tree + deployment from a one-time HAR extract.
BUNDLED_RSC_DEFAULTS_BASENAME = "fleet_task_rsc_defaults.json"

TASK_FIELDS_MERGE_FROM_RSC = (
    "task_modality",
    "team_id",
    "task_project_target_id",
    "prompt",
    "project_id",
    "project_name",
    "scenario_name",
    "factual_answer",
    "env_key",
    "metadata",
    "current_version_id",
    "version_no",
)


def _parse_step_timestamp(value: Any) -> Optional[datetime]:
    if not isinstance(value, str):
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


def rsc_task_snapshot_for_export(parsed_task: Dict[str, Any]) -> Dict[str, Any]:
    """JSON-serializable task fields from RSC except the heavy workflow list."""
    skip = frozenset({"tool_use_workflow"})
    out: Dict[str, Any] = {}
    for k, v in parsed_task.items():
        if k in skip:
            continue
        try:
            json.dumps(v, ensure_ascii=False)
        except (TypeError, ValueError):
            continue
        out[k] = v
    return out


def merge_task_fields_from_rsc(task: Dict[str, Any], parsed: Dict[str, Any]) -> None:
    """Fill / refresh task dict from RSC task payload (in-place)."""
    for k in TASK_FIELDS_MERGE_FROM_RSC:
        if k not in parsed:
            continue
        v = parsed[k]
        if v is None:
            continue
        if k in ("prompt", "metadata", "factual_answer") or task.get(k) in (None, "", [], {}):
            task[k] = v


def workflow_derived_summary(steps: List[Dict[str, Any]]) -> Dict[str, Any]:
    status_counts: Dict[str, int] = {}
    tools_seen: set = set()
    times: List[datetime] = []
    for s in steps:
        st = s.get("status")
        if isinstance(st, str) and st:
            status_counts[st] = status_counts.get(st, 0) + 1
        tn = s.get("tool_name")
        if isinstance(tn, str) and tn:
            tools_seen.add(tn)
        dt = _parse_step_timestamp(s.get("executed_at"))
        if dt is not None:
            times.append(dt)
    span: Optional[float] = None
    if len(times) >= 2:
        span = (max(times) - min(times)).total_seconds()
    resolved_lens = [
        len(s.get("resolved_result_text") or "")
        for s in steps
        if isinstance(s.get("resolved_result_text"), str)
    ]
    return {
        "step_count": len(steps),
        "status_counts": status_counts,
        "tool_names_distinct": sorted(tools_seen),
        "unique_tool_count": len(tools_seen),
        "workflow_span_seconds": span,
        "total_resolved_result_chars": sum(resolved_lens) if resolved_lens else 0,
    }


def annotate_step_rows(steps: List[Dict[str, Any]]) -> None:
    prev_t: Optional[datetime] = None
    for s in steps:
        rt = s.get("resolved_result_text")
        if isinstance(rt, str):
            s["resolved_result_char_length"] = len(rt)
        else:
            s["resolved_result_char_length"] = 0
        cur = _parse_step_timestamp(s.get("executed_at"))
        if cur is not None and prev_t is not None:
            s["seconds_since_previous_step"] = round((cur - prev_t).total_seconds(), 6)
        else:
            s["seconds_since_previous_step"] = None
        if cur is not None:
            prev_t = cur


def _normalize_portal_base(url: str) -> str:
    u = url.strip().rstrip("/")
    if u and not u.startswith("http"):
        u = f"https://{u}"
    return u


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
                "or request gzip-only responses."
            ) from None
    return raw


def _http_get_text(
    url: str, headers: Dict[str, str]
) -> Tuple[Optional[str], Optional[str], Dict[str, str]]:
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            raw = resp.read()
            raw = _decompress_response_body(raw, resp.headers.get("Content-Encoding"))
            rh = {k.lower(): v for k, v in resp.headers.items()}
            return raw.decode("utf-8", errors="replace"), None, rh
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")[:2000]
        rh = {k.lower(): v for k, v in e.headers.items()} if e.headers else {}
        return None, f"HTTP {e.code}: {err_body}", rh
    except RuntimeError as e:
        return None, str(e), {}
    except Exception as e:
        return None, str(e), {}


def _http_post_text(
    url: str, headers: Dict[str, str], body: bytes
) -> Tuple[Optional[str], Optional[str]]:
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            raw = resp.read()
            raw = _decompress_response_body(raw, resp.headers.get("Content-Encoding"))
            return raw.decode("utf-8", errors="replace"), None
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")[:2000]
        if e.code in (301, 302, 303, 307, 308):
            loc = (e.headers.get("Location") or "").strip()
            if "/login" in loc:
                return (
                    None,
                    f"HTTP {e.code}: session not accepted (redirect to login). "
                    "Copy a fresh Cookie from DevTools while logged in on the task page.",
                )
        return None, f"HTTP {e.code}: {err_body}"
    except RuntimeError as e:
        return None, str(e)
    except Exception as e:
        return None, str(e)


def _request_header_map(req: dict) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for h in req.get("headers", []):
        name = h.get("name", "")
        if name.startswith(":"):
            continue
        out[name.lower()] = h.get("value", "")
    return out


def _cookie_header_from_har_request_cookies(req: dict) -> Optional[str]:
    """HAR 1.2 may include Cookie key/value in ``request.cookies`` when ``Cookie`` header is redacted."""
    cookies = req.get("cookies") or []
    if not cookies:
        return None
    parts: List[str] = []
    for c in cookies:
        if not isinstance(c, dict):
            continue
        name = c.get("name")
        if not isinstance(name, str) or not name.strip():
            continue
        val = c.get("value")
        if val is None:
            continue
        parts.append(f"{name.strip()}={val}")
    return "; ".join(parts) if parts else None


def _first_cookie_header_from_har_entries(entries: List[dict]) -> Optional[str]:
    for entry in entries:
        req = entry.get("request") or {}
        ck = _cookie_header_from_har_request_cookies(req)
        if ck:
            return ck
    return None


@dataclass
class HarHeaderDefaults:
    """Headers/body defaults taken from a captured HAR (for testing)."""

    har_path: str
    entry_index: int
    next_action: Optional[str]
    next_router_state_tree: Optional[str]
    deployment_id: Optional[str]
    user_agent: Optional[str]
    cookie: Optional[str]
    portal_base: Optional[str]
    post_body_team_id: Optional[str]


def extract_defaults_from_har(har_path: Path) -> HarHeaderDefaults:
    """
    Prefer a POST whose response includes tool_use_workflow (full task payload),
    else the longest POST response for …/dashboard/data/tasks/….
    """
    har = json.loads(har_path.read_text())
    entries = har.get("log", {}).get("entries", [])
    best: Optional[Tuple[int, dict, Tuple[int, int]]] = None
    best_score: Tuple[int, int] = (-1, -1)

    for idx, entry in enumerate(entries):
        req = entry.get("request", {})
        if req.get("method") != "POST":
            continue
        url = req.get("url", "")
        if not isinstance(url, str) or TASK_DATA_POST_PATH not in url:
            continue
        text = entry.get("response", {}).get("content", {}).get("text")
        body_len = len(text) if isinstance(text, str) else 0
        has_wf = (
            1 if (isinstance(text, str) and '"tool_use_workflow"' in text) else 0
        )
        score = (has_wf, body_len)
        if score > best_score:
            best_score = score
            best = (idx, entry, score)

    if best is None:
        raise ValueError(
            f"No POST request to {TASK_DATA_POST_PATH!r} found in {har_path}"
        )

    idx, entry, _ = best
    req = entry["request"]
    hm = _request_header_map(req)
    url = req.get("url", "")
    portal_base: Optional[str] = None
    if isinstance(url, str):
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme and parsed.netloc:
            portal_base = f"{parsed.scheme}://{parsed.netloc}"

    post_team: Optional[str] = None
    pd = req.get("postData") or {}
    raw_pd = pd.get("text")
    if isinstance(raw_pd, str) and raw_pd.strip():
        try:
            arr = json.loads(raw_pd)
            if (
                isinstance(arr, list)
                and len(arr) >= 2
                and isinstance(arr[1], str)
                and arr[1].strip()
            ):
                post_team = arr[1].strip()
        except json.JSONDecodeError:
            pass

    cookie_header = (hm.get("cookie") or "").strip() or None
    if not cookie_header:
        cookie_header = _first_cookie_header_from_har_entries(entries)

    return HarHeaderDefaults(
        har_path=str(har_path.resolve()),
        entry_index=idx,
        next_action=(hm.get("next-action") or "").strip() or None,
        next_router_state_tree=(hm.get("next-router-state-tree") or "").strip() or None,
        deployment_id=(hm.get("x-deployment-id") or "").strip() or None,
        user_agent=(hm.get("user-agent") or "").strip() or None,
        cookie=cookie_header,
        portal_base=portal_base,
        post_body_team_id=post_team,
    )


def har_defaults_to_bundled_dict(d: HarHeaderDefaults) -> Dict[str, Any]:
    """JSON shape written to fleet_task_rsc_defaults.json (no Cookie — use portal session separately)."""
    return {
        "_comment": (
            "Generated by export_openclaw_task_workflow_steps.py --dump-rsc-defaults-from-har. "
            "Re-run after a Fleet/Vercel deploy if workflow POSTs no longer return tool_use_workflow."
        ),
        "har_entry_index": d.entry_index,
        "next_action": d.next_action or "",
        "next_router_state_tree": d.next_router_state_tree or "",
        "deployment_id": d.deployment_id or "",
        "user_agent": d.user_agent or "",
        "portal_base": d.portal_base or "",
        "post_body_team_id": d.post_body_team_id or "",
    }


def load_bundled_fleet_rsc_defaults(script_dir: Path) -> Optional[HarHeaderDefaults]:
    """Load fleet_task_rsc_defaults.json next to this script (avoids passing --from-har each run)."""
    path = script_dir / BUNDLED_RSC_DEFAULTS_BASENAME
    if not path.is_file():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(raw, dict):
        return None

    def _opt_str(key: str) -> Optional[str]:
        v = raw.get(key)
        if v is None:
            return None
        if not isinstance(v, str):
            return None
        s = v.strip()
        return s or None

    next_action = _opt_str("next_action")
    tree = _opt_str("next_router_state_tree")
    if not next_action or not tree:
        return None

    entry = raw.get("har_entry_index", -1)
    try:
        entry_index = int(entry)
    except (TypeError, ValueError):
        entry_index = -1

    return HarHeaderDefaults(
        har_path=str(path.resolve()),
        entry_index=entry_index,
        next_action=next_action,
        next_router_state_tree=tree,
        deployment_id=_opt_str("deployment_id"),
        user_agent=_opt_str("user_agent"),
        cookie=None,
        portal_base=_opt_str("portal_base"),
        post_body_team_id=_opt_str("post_body_team_id"),
    )


def parse_flight_payloads(text: str) -> Dict[int, str]:
    """Map RSC flight row id -> payload string (JSON for `{` rows, raw for `T…` rows)."""
    matches = list(FLIGHT_CHUNK_START_RE.finditer(text))
    out: Dict[int, str] = {}
    for i, m in enumerate(matches):
        cid = _flight_wire_row_id(m.group(1))
        start = m.start()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        chunk = text[start:end]
        prefix = m.group(0)
        if prefix.endswith(","):
            raw = chunk[len(prefix) :]
        else:
            hdr_len = chunk.index(":") + 1
            raw = chunk[hdr_len:].lstrip()
        out[cid] = raw.rstrip("\n")
    return out


def resolve_dollar_ref(
    raw_text: str,
    flight_rows: Dict[int, str],
    *,
    _depth: int = 0,
    _seen: Optional[Set[int]] = None,
) -> str:
    """Follow ``$hex`` tool-result pointers into the same Flight row map as the task wrapper."""
    if _depth > 24:
        return raw_text
    m = RESULT_REF_RE.match(raw_text.strip())
    if not m:
        return raw_text
    if _seen is None:
        _seen = set()
    rid = _tool_result_row_ref(m.group(1))
    if rid in _seen:
        return raw_text
    _seen.add(rid)
    resolved = flight_rows.get(rid, "")
    if resolved and RESULT_REF_RE.match(resolved.strip()):
        return resolve_dollar_ref(
            resolved, flight_rows, _depth=_depth + 1, _seen=_seen
        )
    return resolved


def _decode_json_row(raw: str) -> Optional[Any]:
    s = raw.strip()
    if not s:
        return None
    try:
        decoder = json.JSONDecoder()
        obj, _ = decoder.raw_decode(s)
        return obj
    except json.JSONDecodeError:
        return None


def _task_wrapper_dict_from_row(
    raw: str,
    flight_rows: Dict[int, str],
    *,
    _depth: int = 0,
    _seen: Optional[Set[int]] = None,
) -> Optional[Dict[str, Any]]:
    """
    Return the wrapper dict ``{"task": {...}, ...}`` if this row decodes to it.
    Follows a single leading ``$row`` Flight reference (same as resolve_dollar_ref).
    """
    if _depth > 24:
        return None
    if _seen is None:
        _seen = set()
    s = raw.strip()
    if not s:
        return None
    m = RESULT_REF_RE.match(s)
    if m:
        rid = _tool_result_row_ref(m.group(1))
        if rid in _seen:
            return None
        _seen.add(rid)
        nxt = flight_rows.get(rid)
        if nxt is None:
            return None
        return _task_wrapper_dict_from_row(nxt, flight_rows, _depth=_depth + 1, _seen=_seen)
    obj = _decode_json_row(s)
    if isinstance(obj, dict) and isinstance(obj.get("task"), dict):
        return obj
    return None


def _flight_row_scan_order(keys: List[int]) -> List[int]:
    """Prefer legacy row 1, then ascending — task wrapper may live at any hex id (e.g. d1=209)."""
    if 1 in keys:
        return [1] + sorted(k for k in keys if k != 1)
    return sorted(keys)


def extract_task_and_workflow(
    rsc_text: str,
) -> Tuple[Optional[Dict[str, Any]], List[Dict[str, Any]], Dict[int, str], Optional[str]]:
    flight_rows = parse_flight_payloads(rsc_text)
    if not flight_rows:
        return (
            None,
            [],
            flight_rows,
            "RSC payload has no Flight rows (not RSC/Flight text, empty body, or unrecognized wire format)",
        )

    wrapper: Optional[Dict[str, Any]] = None
    for rid in _flight_row_scan_order(list(flight_rows.keys())):
        raw = flight_rows.get(rid)
        if not raw:
            continue
        wrapper = _task_wrapper_dict_from_row(raw, flight_rows)
        if wrapper is not None:
            break

    if wrapper is None:
        ids = sorted(flight_rows.keys())
        preview = ids[:48]
        suffix = " …" if len(ids) > 48 else ""
        return (
            None,
            [],
            flight_rows,
            "RSC payload has no Flight row containing a task wrapper "
            f"({len(ids)} chunk ids on wire; first ids {preview}{suffix}) — "
            "expect one row decoding to JSON with a top-level \"task\" object",
        )

    task = wrapper.get("task")
    if not isinstance(task, dict):
        return None, [], flight_rows, "task wrapper JSON missing \"task\" object"

    wf = task.get("tool_use_workflow")
    if wf is None:
        wf = []
    if not isinstance(wf, list):
        return task, [], flight_rows, "tool_use_workflow is not a list"

    return task, wf, flight_rows, None


def _find_task_id_router_slot(obj: Any) -> Optional[List[Any]]:
    """Return the list ['taskId', '<key>', 'd', null, ...] inside a decoded router-state tree."""
    if isinstance(obj, list):
        if (
            len(obj) >= 2
            and obj[0] == "taskId"
            and isinstance(obj[1], str)
            and obj[1].startswith("task_")
        ):
            return obj
        for item in obj:
            found = _find_task_id_router_slot(item)
            if found is not None:
                return found
    elif isinstance(obj, dict):
        for v in obj.values():
            found = _find_task_id_router_slot(v)
            if found is not None:
                return found
    return None


def inject_task_key_into_router_tree(encoded_tree: str, task_key: str) -> str:
    """
    URL-decode template tree, replace embedded task key in the taskId slot, re-encode.
    Encoding matches browser/Next: json compact + quote with safe='()' for segment parens.
    """
    raw = urllib.parse.unquote(encoded_tree.strip())
    data = json.loads(raw)
    slot = _find_task_id_router_slot(data)
    if slot is None:
        raise ValueError(
            "Next-Router-State-Tree template has no ['taskId', 'task_…', …] segment; "
            "copy a fresh tree from DevTools for a task details URL."
        )
    slot[1] = task_key
    compact = json.dumps(data, separators=(",", ":"))
    return urllib.parse.quote(compact, safe=ROUTER_TREE_QUOTE_SAFE)


def extract_get_task_details_action_id(rsc_text: str) -> Optional[str]:
    """Parse bundled RSC/Flight text for the server reference id used by getTaskDetails."""
    for m in re.finditer(r'createServerReference\("([0-9a-f]+)"', rsc_text):
        if "getTaskDetails" in rsc_text[m.end() : m.end() + 400]:
            return m.group(1)
    return None


def fetch_task_rsc_get_without_router_tree(
    portal_base: str,
    task_key: str,
    cookie: str,
    *,
    user_agent: Optional[str] = None,
) -> Tuple[Optional[str], str, Optional[str], Dict[str, str]]:
    """
    GET the task RSC endpoint **without** ``Next-Router-State-Tree`` (session cookie only).

    Fleet / Next sometimes returns the full Flight payload this way, avoiding manual header capture.
    Returns (body, url, error, response_headers_lowercase).
    """
    enc_key = urllib.parse.quote(task_key, safe="")
    url = f"{portal_base}/dashboard/data/tasks/{enc_key}"
    ua = (
        user_agent.strip()
        if user_agent and user_agent.strip()
        else (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        )
    )
    headers: Dict[str, str] = {
        "accept": "text/x-component, text/html",
        "accept-encoding": "gzip, deflate",
        "next-url": url,
        "referer": url,
        "rsc": "1",
        "user-agent": ua,
        "cookie": cookie.strip(),
    }
    body, err, rh = _http_get_text(url, headers)
    return body, url, err, rh


def probe_fleet_rsc_headers(
    portal_base: str,
    task_key: str,
    cookie: str,
    next_router_state_tree: str,
    *,
    user_agent: Optional[str] = None,
) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    """
    GET task RSC document; return (next_action_id, deployment_id, error).
    deployment_id prefers x-deployment-id then x-vercel-id on the response.
    """
    enc_key = urllib.parse.quote(task_key, safe="")
    url = f"{portal_base}/dashboard/data/tasks/{enc_key}"
    ua = (
        user_agent.strip()
        if user_agent and user_agent.strip()
        else (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        )
    )
    headers: Dict[str, str] = {
        "accept": "text/x-component, text/html",
        "accept-encoding": "gzip, deflate",
        "next-router-state-tree": next_router_state_tree.strip(),
        "next-url": url,
        "rsc": "1",
        "referer": url,
        "user-agent": ua,
        "cookie": cookie.strip(),
    }
    body, err, rh = _http_get_text(url, headers)
    if err or body is None:
        return None, None, err or "empty GET body"
    action = extract_get_task_details_action_id(body)
    if not action:
        return (
            None,
            None,
            "Could not find getTaskDetails createServerReference in GET response; "
            "set OPENCLAW_NEXT_ACTION or copy Next-Action from DevTools.",
        )
    dep = (rh.get("x-deployment-id") or rh.get("x-vercel-id") or "").strip() or None
    return action, dep, None


def probe_next_action_without_router_tree(
    portal_base: str,
    task_key: str,
    cookie: str,
    *,
    user_agent: Optional[str] = None,
) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    """
    Discover Next-Action (and optional deployment id) via GET **without** router-state header.
    Used with ``--derive-fleet-headers`` when falling back from POST to cookie-only GET.
    """
    body, _url, err, rh = fetch_task_rsc_get_without_router_tree(
        portal_base, task_key, cookie, user_agent=user_agent
    )
    if err or body is None:
        return None, None, err or "empty GET body"
    action = extract_get_task_details_action_id(body)
    dep = (rh.get("x-deployment-id") or rh.get("x-vercel-id") or "").strip() or None
    return action, dep, None


def load_tasks_from_export(path: Path) -> Tuple[Optional[dict], List[Dict[str, Any]], Optional[str]]:
    data = json.loads(path.read_text())
    if isinstance(data, list):
        return None, [t for t in data if isinstance(t, dict)], None
    if isinstance(data, dict):
        tasks = data.get("tasks")
        if isinstance(tasks, list):
            return data, [t for t in tasks if isinstance(t, dict)], None
    return None, [], "tasks JSON must be an object with key 'tasks' or a list of task objects"


def build_step_row(
    task: Dict[str, Any],
    step: Dict[str, Any],
    step_index: int,
    flight_rows: Dict[int, str],
) -> Dict[str, Any]:
    result = step.get("result") or {}
    content = result.get("content") if isinstance(result, dict) else None
    raw_result_text = ""
    if isinstance(content, list) and content:
        first = content[0]
        if isinstance(first, dict) and isinstance(first.get("text"), str):
            raw_result_text = first["text"]

    result_refs = ""
    rm = RESULT_REF_RE.match(raw_result_text.strip())
    if rm:
        result_refs = rm.group(1)

    resolved = resolve_dollar_ref(raw_result_text, flight_rows)
    preview = resolved[:PREVIEW_MAX_LEN] if len(resolved) > PREVIEW_MAX_LEN else resolved

    params = step.get("parameters")
    if params is None:
        params_json = "{}"
    else:
        params_json = json.dumps(params, ensure_ascii=False)

    return {
        "task_id": task.get("id"),
        "task_key": task.get("key"),
        "task_created_at": task.get("created_at"),
        "task_lifecycle_status": task.get("task_lifecycle_status"),
        "task_modality": task.get("task_modality"),
        "task_project_target_id": task.get("task_project_target_id"),
        "step_index": step_index,
        "tool_name": step.get("tool_name"),
        "status": step.get("status"),
        "executed_at": step.get("executed_at"),
        "parameters_json": params_json,
        "raw_result_text": raw_result_text,
        "result_refs": result_refs,
        "resolved_result_text": resolved,
        "resolved_result_preview": preview,
    }


def fetch_task_rsc_post(
    portal_base: str,
    task_key: str,
    team_id: str,
    cookie: str,
    next_action: str,
    next_router_state_tree: Optional[str],
    *,
    deployment_id: Optional[str] = None,
    user_agent: Optional[str] = None,
) -> Tuple[Optional[str], str, Optional[str]]:
    """
    POST body matches dashboard: [task_key, team_id].
    If ``next_router_state_tree`` is None or blank after strip, the ``next-router-state-tree``
    header is omitted (cookie-only Fleet fetch after probing Next-Action).
    Returns (response_text, request_url, error).
    """
    enc_key = urllib.parse.quote(task_key, safe="")
    url = f"{portal_base}/dashboard/data/tasks/{enc_key}"
    payload = json.dumps([task_key, team_id], separators=(",", ":")).encode("utf-8")
    headers: Dict[str, str] = {
        "accept": "text/x-component",
        "accept-encoding": "gzip, deflate",
        "content-type": "text/plain;charset=UTF-8",
        "next-action": next_action.strip(),
        "origin": portal_base,
        "referer": url,
        "user-agent": (
            user_agent.strip()
            if user_agent and user_agent.strip()
            else (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            )
        ),
        "cookie": cookie.strip(),
    }
    tree = (next_router_state_tree or "").strip()
    if tree:
        headers["next-router-state-tree"] = tree
    if deployment_id and deployment_id.strip():
        headers["x-deployment-id"] = deployment_id.strip()
    body, err = _http_post_text(url, headers, payload)
    return body, url, err


def export_one_task(
    task: Dict[str, Any],
    rsc_text: str,
    *,
    source_tasks_export: str,
    fetch_url: Optional[str],
    fetch_error: Optional[str],
) -> dict:
    task_key = task.get("key") or ""
    task_id = task.get("id")
    err = fetch_error
    steps: List[Dict[str, Any]] = []
    step_total = 0
    chunk_count = 0
    task_rsc_snapshot: Dict[str, Any] = {}
    workflow_derived: Dict[str, Any] = workflow_derived_summary([])

    if rsc_text.strip() and err is None:
        parsed_task, workflow, flight_rows, perr = extract_task_and_workflow(rsc_text)
        if perr:
            err = perr
        elif parsed_task:
            chunk_count = len(flight_rows)
            for k in ("id", "key", "created_at", "task_lifecycle_status"):
                if parsed_task.get(k) is not None:
                    task[k] = parsed_task[k]
            merge_task_fields_from_rsc(task, parsed_task)
            task_rsc_snapshot = rsc_task_snapshot_for_export(parsed_task)
            steps = [
                build_step_row(task, w, i + 1, flight_rows)
                for i, w in enumerate(workflow)
                if isinstance(w, dict)
            ]
            annotate_step_rows(steps)
            step_total = len(steps)
            workflow_derived = workflow_derived_summary(steps)

    page_meta: Dict[str, Any] = {
        "entry_index": None,
        "url": fetch_url or "",
        "task_id": task_id,
        "task_key": task_key,
        "step_count": step_total,
        "chunk_count": chunk_count,
    }

    return {
        "source_har": None,
        "source_tasks_export": source_tasks_export,
        "fetched_url": fetch_url,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "task_pages_found": [page_meta],
        "step_count_total": step_total,
        "workflow_derived": workflow_derived,
        "task_rsc_snapshot": task_rsc_snapshot,
        "steps": steps,
        "error": err,
    }


def write_workflow_steps_export_if_non_empty(out_path: Path, payload: Dict[str, Any]) -> bool:
    """Persist per-task export only when ``step_count_total`` > 0; drop stale JSON otherwise."""
    if int(payload.get("step_count_total") or 0) <= 0:
        fetch_error = payload.get("error")
        # Keep prior export when live fetch failed (auth redirect, stale headers, etc.).
        if isinstance(fetch_error, str) and fetch_error.strip() and out_path.is_file():
            return False
        try:
            out_path.unlink(missing_ok=True)
        except OSError:
            pass
        return False
    out_path.write_text(json.dumps(payload, indent=2))
    return True


def _load_router_tree(
    cli: Optional[str],
    file_path: Optional[str],
    har_fallback: Optional[str],
) -> str:
    if file_path and str(file_path).strip():
        return Path(file_path.strip()).read_text().strip()
    if cli and cli.strip():
        return cli.strip()
    env = (os.environ.get("OPENCLAW_NEXT_ROUTER_STATE_TREE") or "").strip()
    if env:
        return env
    if har_fallback and har_fallback.strip():
        return har_fallback.strip()
    raise ValueError(
        "Missing Next-Router-State-Tree: set OPENCLAW_NEXT_ROUTER_STATE_TREE, or pass "
        "--next-router-state-tree / --next-router-state-tree-file, --from-har, or place "
        f"{BUNDLED_RSC_DEFAULTS_BASENAME} next to this script."
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Export per-task workflow steps by POSTing to the Fleet task RSC endpoint."
    )
    parser.add_argument(
        "--tasks-json",
        default=None,
        help="Path to tasks_created_after_export.json (or a JSON list of task objects). "
        "Not required with --dump-rsc-defaults-from-har.",
    )
    parser.add_argument(
        "--out-dir",
        default=_default_workflow_steps_out_dir(),
        help="Directory for per-task JSON files (default: ./workflow-steps-by-task next to this script).",
    )
    parser.add_argument(
        "--no-clean-output",
        action="store_true",
        help="Do not delete existing *_workflow_steps.json in --out-dir before this run. "
        "Default removes them so orphan files from a smaller prior run are cleared. "
        "Also OPENCLAW_CLEAN_EXPORT_OUTPUT=0.",
    )
    parser.add_argument(
        "--portal-base-url",
        default=None,
        help="Portal origin (default https://fleetai.com). Env OPENCLAW_PORTAL_BASE_URL.",
    )
    parser.add_argument(
        "--portal-cookie",
        default=None,
        help="Cookie header for authenticated requests. Env OPENCLAW_PORTAL_COOKIE.",
    )
    parser.add_argument(
        "--portal-cookie-file",
        default=None,
        help="Read Cookie from file (contents trimmed). Overrides env if --portal-cookie is unset.",
    )
    parser.add_argument(
        "--from-har",
        default=None,
        help="Optional: fill missing Next-Action / Router-Tree / Cookie / User-Agent / deployment-id "
        "from the best POST …/dashboard/data/tasks/… entry in a capture. Prefer env/CLI for production. "
        f"When omitted, {BUNDLED_RSC_DEFAULTS_BASENAME} beside this script is used if present.",
    )
    parser.add_argument(
        "--derive-fleet-headers",
        action="store_true",
        help="Substitute each task_key into the Next-Router-State-Tree template when a tree is present; "
        "without a tree, probe once via cookie-only GET on the first task to obtain Next-Action (and "
        "optional x-deployment-id), then POST each task without router-state. "
        "If Next-Action or x-deployment-id is unset and a tree exists, probe via GET with that tree. "
        "Env OPENCLAW_DERIVE_FLEET_HEADERS=1 enables the same.",
    )
    parser.add_argument(
        "--next-action",
        default=None,
        help="Next-Action request header (from DevTools → POST …/tasks/{key}). "
        "Env OPENCLAW_NEXT_ACTION.",
    )
    parser.add_argument(
        "--next-router-state-tree",
        default=None,
        help="Next-Router-State-Tree header value (URL-encoded). Long values: use --next-router-state-tree-file.",
    )
    parser.add_argument(
        "--next-router-state-tree-file",
        default=None,
        help="File containing Next-Router-State-Tree header value (single line or raw).",
    )
    parser.add_argument(
        "--team-id",
        default=None,
        help="Fallback X-Team / POST body UUID when a task row has no team_id. "
        "Env OPENCLAW_TEAM_ID, else openclaw_portal_defaults.json.",
    )
    parser.add_argument(
        "--deployment-id",
        default=None,
        help="Optional x-deployment-id header (Vercel). Env OPENCLAW_X_DEPLOYMENT_ID.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Max tasks to process (0 = all).",
    )
    parser.add_argument(
        "--keys",
        default=None,
        help="Comma-separated task_key filter (optional).",
    )
    parser.add_argument(
        "--delay-seconds",
        type=float,
        default=0.0,
        help="Pause between POSTs (rate limiting).",
    )
    parser.add_argument(
        "--dump-rsc-defaults-from-har",
        metavar="PATH.har",
        default=None,
        help="Extract POST …/dashboard/data/tasks/… header defaults from PATH.har, print JSON for "
        f"{BUNDLED_RSC_DEFAULTS_BASENAME} to stdout, and exit (no --tasks-json).",
    )
    args = parser.parse_args()

    script_parent = Path(__file__).resolve().parent
    dump_har = (args.dump_rsc_defaults_from_har or "").strip()
    if dump_har:
        har_p = Path(dump_har)
        if not har_p.is_file():
            raise SystemExit(f"--dump-rsc-defaults-from-har: not found: {har_p}")
        extracted = extract_defaults_from_har(har_p)
        print(json.dumps(har_defaults_to_bundled_dict(extracted), indent=2, ensure_ascii=False))
        return

    tasks_json_arg = (args.tasks_json or "").strip()
    if not tasks_json_arg:
        parser.error("--tasks-json is required (unless using --dump-rsc-defaults-from-har)")

    tasks_path = Path(tasks_json_arg)
    _, tasks, load_err = load_tasks_from_export(tasks_path)
    if load_err:
        raise SystemExit(load_err)

    key_filter = None
    if args.keys and args.keys.strip():
        key_filter = {k.strip() for k in args.keys.split(",") if k.strip()}
    if key_filter is not None:
        tasks = [t for t in tasks if isinstance(t.get("key"), str) and t["key"] in key_filter]

    limit = max(0, args.limit or 0)
    if limit:
        tasks = tasks[:limit]

    if not tasks:
        print("No tasks to export (empty list or filter).")
        return

    derive_headers = bool(args.derive_fleet_headers) or (
        (os.environ.get("OPENCLAW_DERIVE_FLEET_HEADERS") or "").strip().lower()
        in ("1", "true", "yes", "on")
    )

    har_defaults: Optional[HarHeaderDefaults] = None
    if args.from_har and str(args.from_har).strip():
        try:
            har_defaults = extract_defaults_from_har(Path(args.from_har.strip()))
        except (OSError, ValueError, json.JSONDecodeError) as e:
            raise SystemExit(f"--from-har: {e}") from e
        print(
            f"Loaded header defaults from HAR entry {har_defaults.entry_index} "
            f"({har_defaults.har_path})"
        )
    else:
        har_defaults = load_bundled_fleet_rsc_defaults(script_parent)
        if har_defaults:
            print(
                f"Loaded bundled Fleet RSC defaults from {BUNDLED_RSC_DEFAULTS_BASENAME} "
                f"(entry_index={har_defaults.entry_index})"
            )

    if har_defaults and not har_defaults.cookie:
        print(
            "Note: no session Cookie in HAR/bundled defaults; set OPENCLAW_PORTAL_COOKIE or "
            "--portal-cookie / --portal-cookie-file for live POSTs."
        )

    cookie_file = (args.portal_cookie_file or "").strip()
    cookie_from_file = ""
    if cookie_file:
        cpath = Path(cookie_file)
        if not cpath.is_file():
            raise SystemExit(f"--portal-cookie-file: not found: {cpath}")
        cookie_from_file = cpath.read_text().strip()

    cookie = (
        (args.portal_cookie or "").strip()
        or cookie_from_file
        or (os.environ.get("OPENCLAW_PORTAL_COOKIE") or "").strip()
        or ((har_defaults.cookie or "").strip() if har_defaults else "")
    )
    if not cookie:
        msg = (
            "Authenticated Cookie is required: --portal-cookie, --portal-cookie-file, "
            "or OPENCLAW_PORTAL_COOKIE."
        )
        if args.from_har and str(args.from_har).strip():
            msg += " (HAR had no Cookie header; copy Cookie from DevTools.)"
        elif har_defaults and Path(har_defaults.har_path).name == BUNDLED_RSC_DEFAULTS_BASENAME:
            msg += (
                f" ({BUNDLED_RSC_DEFAULTS_BASENAME} has no Cookie; copy Cookie from DevTools.)"
            )
        raise SystemExit(msg)

    next_action = (
        (args.next_action or "").strip()
        or (os.environ.get("OPENCLAW_NEXT_ACTION") or "").strip()
        or ((har_defaults.next_action or "").strip() if har_defaults else "")
    )

    router_tree: Optional[str] = None
    cookie_only_get = False
    try:
        router_tree = _load_router_tree(
            args.next_router_state_tree,
            args.next_router_state_tree_file,
            har_defaults.next_router_state_tree if har_defaults else None,
        )
    except ValueError:
        cookie_only_get = True
        print(
            "No Next-Router-State-Tree from env / --next-router-state-tree[-file] / --from-har / "
            f"{BUNDLED_RSC_DEFAULTS_BASENAME} — "
            "cookie-only mode: POST without router-state when Next-Action is set (e.g. "
            "--derive-fleet-headers probe), else RSC GET with Cookie only.",
            file=sys.stderr,
        )

    _, file_team = read_openclaw_portal_defaults(__file__)
    team_fallback = (
        (args.team_id or "").strip()
        or (os.environ.get("OPENCLAW_TEAM_ID") or "").strip()
        or file_team
        or None
    )
    if not team_fallback and har_defaults and har_defaults.post_body_team_id:
        team_fallback = har_defaults.post_body_team_id

    deployment_id = (
        (args.deployment_id or "").strip()
        or (os.environ.get("OPENCLAW_X_DEPLOYMENT_ID") or "").strip()
        or ((har_defaults.deployment_id or "").strip() if har_defaults else "")
        or None
    )

    portal_base = _normalize_portal_base(
        (args.portal_base_url or "").strip()
        or (os.environ.get("OPENCLAW_PORTAL_BASE_URL") or "").strip()
        or ((har_defaults.portal_base or "").strip() if har_defaults else "")
        or "https://fleetai.com"
    )

    user_agent = (
        (os.environ.get("OPENCLAW_USER_AGENT") or "").strip()
        or ((har_defaults.user_agent or "").strip() if har_defaults else "")
        or None
    )

    if derive_headers:
        probe_key: Optional[str] = None
        for t in tasks:
            k = t.get("key")
            if isinstance(k, str) and k.startswith("task_"):
                probe_key = k
                break
        need_probe = (not next_action) or (not deployment_id)
        if need_probe:
            if not probe_key:
                raise SystemExit(
                    "--derive-fleet-headers: need at least one task with key task_* to probe "
                    "Next-Action / deployment-id."
                )
            if cookie_only_get:
                pa, dep_probe, perr = probe_next_action_without_router_tree(
                    portal_base,
                    probe_key,
                    cookie,
                    user_agent=user_agent,
                )
                if perr:
                    print(f"[warn] derive-fleet-headers probe (cookie-only GET): {perr}", file=sys.stderr)
                elif not (pa or "").strip() and not (next_action or "").strip():
                    print(
                        "[warn] derive-fleet-headers probe (cookie-only GET): response had no "
                        "getTaskDetails createServerReference — falling back to RSC GET per task "
                        "(most payloads omit tool_use_workflow; supply OPENCLAW_NEXT_ACTION or "
                        "Next-Router-State-Tree for POST).",
                        file=sys.stderr,
                    )
                if not perr:
                    if not next_action:
                        next_action = pa or ""
                    if not deployment_id and dep_probe:
                        deployment_id = dep_probe
            else:
                assert router_tree is not None
                try:
                    probe_tree = inject_task_key_into_router_tree(router_tree, probe_key)
                except ValueError as e:
                    raise SystemExit(f"--derive-fleet-headers probe: {e}") from e
                pa, dep_probe, perr = probe_fleet_rsc_headers(
                    portal_base,
                    probe_key,
                    cookie,
                    probe_tree,
                    user_agent=user_agent,
                )
                if perr:
                    raise SystemExit(f"--derive-fleet-headers probe: {perr}")
                if not next_action:
                    next_action = pa or ""
                if not deployment_id and dep_probe:
                    deployment_id = dep_probe
        if cookie_only_get and derive_headers and not (next_action or "").strip():
            print(
                "[warn] No Next-Action in cookie-only mode — continuing with RSC GET per task only. "
                "For workflow steps, set OPENCLAW_NEXT_ACTION, OPENCLAW_NEXT_ROUTER_STATE_TREE, or "
                "--from-har with a task POST capture.",
                file=sys.stderr,
            )
        if not cookie_only_get and not next_action:
            raise SystemExit(
                "Next-Action header is required: enable --derive-fleet-headers with a probe-capable "
                "session, or set OPENCLAW_NEXT_ACTION / --next-action, or use --from-har."
            )
    elif not cookie_only_get and not next_action:
        raise SystemExit(
            "Next-Action header is required: set OPENCLAW_NEXT_ACTION or --next-action, "
            "or use --from-har if the capture includes it."
        )

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    clean_ok = _should_clean_export_output(args.no_clean_output)
    removed_prev = clean_workflow_steps_output_dir(out_dir) if clean_ok else 0
    if clean_ok and removed_prev:
        print(f"Removed {removed_prev} prior workflow step file(s) from {out_dir}")

    source_export_str = str(tasks_path.resolve())

    ok = 0
    skipped_empty = 0
    delay = max(0.0, float(args.delay_seconds or 0.0))

    for task in tasks:
        task_key = task.get("key")
        if not isinstance(task_key, str) or not task_key.startswith("task_"):
            safe = re.sub(r"[^a-zA-Z0-9_.-]+", "_", str(task.get("id") or "unknown"))
            payload = export_one_task(
                task,
                "",
                source_tasks_export=source_export_str,
                fetch_url=None,
                fetch_error="task missing valid key",
            )
            if write_workflow_steps_export_if_non_empty(out_dir / f"{safe}_workflow_steps.json", payload):
                ok += 1
            else:
                skipped_empty += 1
            continue

        team_id: Optional[str] = None
        tid = task.get("team_id")
        if isinstance(tid, str) and tid.strip():
            team_id = tid.strip()
        elif team_fallback:
            team_id = team_fallback
        if not team_id:
            safe_name = re.sub(r"[^a-zA-Z0-9_.-]+", "_", task_key)
            payload = export_one_task(
                task,
                "",
                source_tasks_export=source_export_str,
                fetch_url=None,
                fetch_error="task has no team_id; pass --team-id or OPENCLAW_TEAM_ID.",
            )
            if write_workflow_steps_export_if_non_empty(out_dir / f"{safe_name}_workflow_steps.json", payload):
                ok += 1
            else:
                skipped_empty += 1
            continue

        safe_name = re.sub(r"[^a-zA-Z0-9_.-]+", "_", task_key)
        out_path = out_dir / f"{safe_name}_workflow_steps.json"

        if cookie_only_get:
            post_err: Optional[str] = None
            rsc_text = ""
            fetch_url = f"{portal_base}/dashboard/data/tasks/{urllib.parse.quote(task_key, safe='')}"
            if (next_action or "").strip():
                rsc_text, fetch_url, post_err = fetch_task_rsc_post(
                    portal_base,
                    task_key,
                    team_id,
                    cookie,
                    next_action,
                    None,
                    deployment_id=deployment_id,
                    user_agent=user_agent,
                )
                rsc_text = rsc_text or ""
                if post_err is None and rsc_text and '"tool_use_workflow"' not in rsc_text:
                    post_err = (
                        "POST without Next-Router-State-Tree returned no tool_use_workflow in body; "
                        "Next-Action may be stale after deploy, or set OPENCLAW_NEXT_ROUTER_STATE_TREE / "
                        "--from-har."
                    )
            else:
                get_body, fetch_url, get_err, _rh_get = fetch_task_rsc_get_without_router_tree(
                    portal_base,
                    task_key,
                    cookie,
                    user_agent=user_agent,
                )
                post_err = get_err
                rsc_text = get_body or ""
                if post_err is None and rsc_text and '"tool_use_workflow"' not in rsc_text:
                    post_err = (
                        "RSC GET without Next-Router-State-Tree returned no tool_use_workflow; "
                        "re-run with --derive-fleet-headers (chained tasks export passes this by default), "
                        "OPENCLAW_NEXT_ACTION, OPENCLAW_NEXT_ROUTER_STATE_TREE, or --from-har."
                    )
        elif derive_headers:
            assert router_tree is not None
            try:
                tree_for_task = inject_task_key_into_router_tree(router_tree, task_key)
            except ValueError as e:
                payload = export_one_task(
                    task,
                    "",
                    source_tasks_export=source_export_str,
                    fetch_url=None,
                    fetch_error=str(e),
                )
                if write_workflow_steps_export_if_non_empty(out_path, payload):
                    ok += 1
                else:
                    skipped_empty += 1
                continue
            rsc_text, fetch_url, post_err = fetch_task_rsc_post(
                portal_base,
                task_key,
                team_id,
                cookie,
                next_action,
                tree_for_task,
                deployment_id=deployment_id,
                user_agent=user_agent,
            )
            if post_err is None and rsc_text and '"tool_use_workflow"' not in rsc_text:
                post_err = (
                    "POST succeeded but response has no tool_use_workflow; "
                    "Next-Action or Next-Router-State-Tree may be stale (re-copy from DevTools after deploy)."
                )
        else:
            assert router_tree is not None
            tree_for_task = router_tree
            rsc_text, fetch_url, post_err = fetch_task_rsc_post(
                portal_base,
                task_key,
                team_id,
                cookie,
                next_action,
                tree_for_task,
                deployment_id=deployment_id,
                user_agent=user_agent,
            )
            if post_err is None and rsc_text and '"tool_use_workflow"' not in rsc_text:
                post_err = (
                    "POST succeeded but response has no tool_use_workflow; "
                    "Next-Action or Next-Router-State-Tree may be stale (re-copy from DevTools after deploy)."
                )

        payload = export_one_task(
            task,
            rsc_text or "",
            source_tasks_export=source_export_str,
            fetch_url=fetch_url,
            fetch_error=post_err,
        )
        if write_workflow_steps_export_if_non_empty(out_path, payload):
            ok += 1
        else:
            skipped_empty += 1

        if delay:
            time.sleep(delay)

    filter_note = f" (limit {limit})" if limit else ""
    print(
        f"Processed {len(tasks)} task(s) under {out_dir}{filter_note}: "
        f"wrote {ok} file(s) with at least one workflow step; skipped {skipped_empty} with zero steps (no file)."
    )
    if skipped_empty and ok == 0:
        print(
            "  [hint] Zero-step skips often mean POST returned login redirect (stale Cookie) or "
            "stale Next-Action / deployment id — refresh from DevTools on an open task page."
        )


if __name__ == "__main__":
    main()
