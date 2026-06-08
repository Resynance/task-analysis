import argparse
import urllib.request
import urllib.parse
import urllib.error
import base64
import json
import os
import re
import sys
import time
from collections import Counter
from datetime import datetime, timedelta, timezone

HEADERS = {
    "accept": "text/x-component",
    "accept-language": "en-US,en;q=0.9",
    "baggage": "",
    "content-type": "text/plain;charset=UTF-8",
    "next-action": "",
    "next-router-state-tree": "",
    "origin": "",
    "priority": "u=1, i",
    "referer": "",
    "sec-ch-ua": '"Google Chrome";v="120", "Not.A/Brand";v="8", "Chromium";v="120"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"macOS"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "sentry-trace": "",
    "user-agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "x-deployment-id": "",
    "cookie": "",
}

DASHBOARD_ORIGIN = ""
TEAM_LIST_URL = ""
_EXCLUDED_EMAIL_SUFFIX = ""


def init_export_urls(cli_origin):
    """Set dashboard origin, team list URL, and optional email exclusion suffix from env/CLI."""
    global DASHBOARD_ORIGIN, TEAM_LIST_URL, HEADERS, _EXCLUDED_EMAIL_SUFFIX
    origin = (cli_origin or os.environ.get("DASHBOARD_ORIGIN") or "").strip().rstrip("/")
    if not origin:
        raise SystemExit(
            "Set DASHBOARD_ORIGIN to the web app base URL (https scheme, no trailing slash), "
            "or pass --dashboard-origin once."
        )
    DASHBOARD_ORIGIN = origin
    TEAM_LIST_URL = f"{origin}/dashboard/team"
    HEADERS["origin"] = origin
    HEADERS["referer"] = TEAM_LIST_URL
    _EXCLUDED_EMAIL_SUFFIX = (
        os.environ.get("EXPORT_EXCLUDED_EMAIL_SUFFIX") or ""
    ).strip().lower()


# Server action observed from /dashboard/data/experts/[expertId].
# It returns the profile fields used by the UI, including `created_at` ("Date Joined").
EXPERT_BASIC_INFO_ACTION = ""
EXPERT_ROUTER_STATE_TREE = ""

TEAM_ID = ""
USER_ID = ""
LIMIT = 25

DEFAULT_HAR_PATH = ""

SUPABASE_REST_BASE = ""
SUPABASE_ANON_KEY = ""
SUPABASE_AUTHORIZATION = ""
TASK_PAGE_SIZE = 1000

all_members = []
total_reported = 0
_task_fetch_disabled = False
_task_fetch_warned = False

def parse_args():
    parser = argparse.ArgumentParser(
        description=(
            "Fetch team directory members and enrich with join date and optional task metadata."
        )
    )
    parser.add_argument(
        "--dashboard-origin",
        default=None,
        help="Override DASHBOARD_ORIGIN (e.g. https://app.example.com, no trailing slash).",
    )
    parser.add_argument(
        "--output",
        default="users/users.json",
        help="Path for the full users export. Default: users/users.json",
    )
    parser.add_argument(
        "--recent-joins",
        action="store_true",
        help="Also export users whose Date Joined is within the recent join window.",
    )
    parser.add_argument(
        "--recent-join-days",
        type=int,
        default=30,
        help="Window in days for --recent-joins. Default: 30.",
    )
    parser.add_argument(
        "--recent-joins-output",
        default="users/users_recent_joins.json",
        help="Output path for the --recent-joins export. Default: users/users_recent_joins.json.",
    )
    parser.add_argument(
        "--recent-join-task-limit",
        type=int,
        default=15,
        help="Maximum tasks to retrieve per recent-join user. Default: 15.",
    )
    parser.add_argument(
        "--members-only",
        action="store_true",
        help="Skip per-user PostgREST task summaries (faster; avoids Supabase JWT issues).",
    )
    return parser.parse_args()

def _headers_from_har_entry(entry):
    return {
        h.get("name", "").lower(): h.get("value", "")
        for h in entry.get("request", {}).get("headers", [])
    }

def _decode_jwt_payload(jwt):
    parts = (jwt or "").split(".")
    if len(parts) < 2:
        return None
    payload = parts[1]
    payload += "=" * (-len(payload) % 4)
    try:
        return json.loads(base64.urlsafe_b64decode(payload).decode("utf-8"))
    except (ValueError, json.JSONDecodeError):
        return None

def _cookie_pairs(cookie):
    pairs = {}
    for part in (cookie or "").split(";"):
        if "=" not in part:
            continue
        key, value = part.strip().split("=", 1)
        pairs[key] = value
    return pairs

def _extract_supabase_ref_from_rest_base(rest_base):
    match = re.search(r"https://([^.]+)\.supabase\.co", rest_base or "")
    return match.group(1) if match else None

def _extract_access_token_from_cookie_for_ref(cookie, ref):
    if not cookie or not ref:
        return None
    pairs = _cookie_pairs(cookie)
    prefix = f"sb-{ref}-auth-token."
    chunks = []
    for key, value in pairs.items():
        if key.startswith(prefix):
            try:
                idx = int(key.rsplit(".", 1)[1])
            except ValueError:
                continue
            chunks.append((idx, value))
    if not chunks:
        return None
    joined = "".join(value for _, value in sorted(chunks))
    if joined.startswith("base64-"):
        raw = joined[len("base64-"):]
        raw += "=" * (-len(raw) % 4)
        try:
            session = json.loads(base64.urlsafe_b64decode(raw).decode("utf-8"))
        except (ValueError, json.JSONDecodeError):
            return None
    else:
        try:
            session = json.loads(urllib.parse.unquote(joined))
        except json.JSONDecodeError:
            return None
    token = session.get("access_token")
    return token if isinstance(token, str) and token else None

def _extract_access_token_from_cookie(cookie):
    ref = _extract_supabase_ref_from_rest_base(SUPABASE_REST_BASE)
    token = _extract_access_token_from_cookie_for_ref(cookie, ref)
    if token:
        return token

    refs = []
    for key in _cookie_pairs(cookie):
        match = re.match(r"sb-([a-z0-9]+)-auth-token\.\d+$", key)
        if match:
            refs.append(match.group(1))
    for candidate_ref in refs:
        token = _extract_access_token_from_cookie_for_ref(cookie, candidate_ref)
        body = _decode_jwt_payload(token or "")
        if body and body.get("role") == "authenticated":
            return token
    return None

def expert_router_state_tree_for(user_id):
    if not EXPERT_ROUTER_STATE_TREE:
        return HEADERS.get("next-router-state-tree", "")
    try:
        raw = urllib.parse.unquote(EXPERT_ROUTER_STATE_TREE)
        data = json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return EXPERT_ROUTER_STATE_TREE

    def replace_expert_id(value):
        if isinstance(value, list):
            if len(value) >= 2 and value[0] == "expertId":
                value[1] = user_id
                return True
            return any(replace_expert_id(item) for item in value)
        if isinstance(value, dict):
            return any(replace_expert_id(item) for item in value.values())
        return False

    replace_expert_id(data)
    return urllib.parse.quote(json.dumps(data, separators=(",", ":")), safe="()")

def apply_har_defaults(path):
    global TEAM_ID, USER_ID, EXPERT_BASIC_INFO_ACTION, EXPERT_ROUTER_STATE_TREE
    global SUPABASE_REST_BASE, SUPABASE_ANON_KEY, SUPABASE_AUTHORIZATION

    if not path or not os.path.exists(path):
        return

    try:
        with open(path, "r", encoding="utf-8") as f:
            har = json.load(f)
    except (OSError, json.JSONDecodeError) as e:
        print(f"Could not load HAR defaults from {path}: {e}")
        return

    entries = har.get("log", {}).get("entries", [])
    for entry in entries:
        request = entry.get("request", {})
        response = entry.get("response", {})
        post_text = request.get("postData", {}).get("text", "")
        if (
            request.get("method") == "POST"
            and request.get("url") == TEAM_LIST_URL
            and response.get("status") == 200
            and '"members"' in response.get("content", {}).get("text", "")
        ):
            headers = _headers_from_har_entry(entry)
            for key in (
                "cookie",
                "next-action",
                "next-router-state-tree",
                "x-deployment-id",
                "user-agent",
                "baggage",
                "sentry-trace",
            ):
                if headers.get(key):
                    HEADERS[key] = headers[key]
            try:
                payload = json.loads(post_text)
                if isinstance(payload, list) and len(payload) >= 2:
                    TEAM_ID = payload[0]
                    USER_ID = payload[1]
            except json.JSONDecodeError:
                pass
            break

    for entry in entries:
        text = entry.get("response", {}).get("content", {}).get("text", "") or ""
        match = re.search(
            r'createServerReference\("([0-9a-f]+)".{0,300}getExpertBasicInfo',
            text,
        )
        if match:
            EXPERT_BASIC_INFO_ACTION = match.group(1)
            break

    for entry in entries:
        request = entry.get("request", {})
        if (
            request.get("method") == "POST"
            and "/dashboard/data/experts/" in request.get("url", "")
        ):
            headers = _headers_from_har_entry(entry)
            if headers.get("next-router-state-tree"):
                EXPERT_ROUTER_STATE_TREE = headers["next-router-state-tree"]
                break

    for entry in entries:
        request = entry.get("request", {})
        url = request.get("url", "")
        if ".supabase.co/rest/v1/" not in url:
            continue
        parsed = urllib.parse.urlparse(url)
        SUPABASE_REST_BASE = f"{parsed.scheme}://{parsed.netloc}/rest/v1"
        headers = _headers_from_har_entry(entry)
        if headers.get("apikey"):
            SUPABASE_ANON_KEY = headers["apikey"]
        # Do not copy Authorization from HAR — it expires; use live session cookie instead.
        if SUPABASE_REST_BASE and SUPABASE_ANON_KEY:
            break


def apply_export_header_env_overrides():
    """Optional env fallbacks when not fully populated from USERS_HAR_PATH."""
    global EXPERT_BASIC_INFO_ACTION, EXPERT_ROUTER_STATE_TREE
    pairs = [
        ("EXPORT_NEXT_ACTION", "next-action"),
        ("EXPORT_NEXT_ROUTER_STATE_TREE", "next-router-state-tree"),
        ("EXPORT_X_DEPLOYMENT_ID", "x-deployment-id"),
        ("EXPORT_SENTRY_BAGGAGE", "baggage"),
        ("EXPORT_SENTRY_TRACE", "sentry-trace"),
    ]
    for env_key, header_key in pairs:
        val = (os.environ.get(env_key) or "").strip()
        if val:
            HEADERS[header_key] = val
    expert = (os.environ.get("EXPORT_EXPERT_BASIC_INFO_ACTION") or "").strip()
    if expert:
        EXPERT_BASIC_INFO_ACTION = expert
    expert_tree = (os.environ.get("EXPORT_EXPERT_ROUTER_STATE_TREE") or "").strip()
    if expert_tree:
        EXPERT_ROUTER_STATE_TREE = expert_tree


def format_date_joined(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        normalized = value.replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
    except ValueError:
        return value
    return f"{dt.strftime('%b')} {dt.day}, {dt.year}"

def parse_date_joined(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)

def joined_within_days(member, days, run_time):
    joined_at = parse_date_joined(member.get("date_joined_raw"))
    if not joined_at:
        return False
    return timedelta(0) <= run_time - joined_at < timedelta(days=days)

def is_excluded_member(member):
    if not _EXCLUDED_EMAIL_SUFFIX:
        return False
    email = (member.get("email") or "").strip().lower()
    return email.endswith(_EXCLUDED_EMAIL_SUFFIX)

def has_qa_permission(member):
    permissions = member.get("permissions")
    if not isinstance(permissions, list):
        return False
    return any("QA" in str(permission).upper() for permission in permissions)

def extract_json_objects_from_rsc(rsc_text):
    objects = []
    for line in rsc_text.splitlines():
        if ":" not in line or not line.split(":", 1)[0].isalnum():
            continue
        json_str = line.split(":", 1)[1].strip()
        try:
            data = json.loads(json_str)
        except json.JSONDecodeError:
            continue
        if isinstance(data, dict):
            objects.append(data)
    return objects

def extract_expert_from_rsc(rsc_text):
    for data in extract_json_objects_from_rsc(rsc_text):
        expert = data.get("expert")
        if isinstance(expert, dict):
            return expert
        profile = data.get("profile")
        if isinstance(profile, dict):
            return profile
        if "created_at" in data and ("user_id" in data or "email" in data):
            return data
    return None

def fetch_user_detail(member):
    user_id = member.get("id") or member.get("user_id")
    if not user_id:
        return None

    url = f"{DASHBOARD_ORIGIN}/dashboard/data/experts/{urllib.parse.quote(user_id, safe='')}"
    payload = [user_id, TEAM_ID]
    headers = dict(HEADERS)
    headers.update({
        "next-action": EXPERT_BASIC_INFO_ACTION,
        "next-router-state-tree": expert_router_state_tree_for(user_id),
        "referer": url,
    })
    data = json.dumps(payload).encode("utf-8")

    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req) as response:
            body = response.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        print(
            f"Detail HTTP Error {e.code} for {member.get('email') or user_id}: "
            f"{e.read().decode('utf-8', errors='ignore')[:200]}"
        )
        return None
    except Exception as e:
        print(f"Detail request error for {member.get('email') or user_id}: {e}")
        return None

    return extract_expert_from_rsc(body)

def add_date_joined(member):
    detail = fetch_user_detail(member)
    if not detail:
        member["date_joined"] = None
        member["date_joined_raw"] = None
        return member

    created_at = detail.get("created_at")
    member["date_joined"] = format_date_joined(created_at)
    member["date_joined_raw"] = created_at
    return member

def _jwt_expired(token, skew_seconds=60):
    body = _decode_jwt_payload(token)
    if not body:
        return False
    exp = body.get("exp")
    if not isinstance(exp, (int, float)):
        return False
    return time.time() >= float(exp) - skew_seconds


def configure_supabase_from_env():
    global SUPABASE_REST_BASE, SUPABASE_ANON_KEY, SUPABASE_AUTHORIZATION

    raw_url = (
        os.environ.get("SUPABASE_URL")
        or os.environ.get("OPENCLAW_SUPABASE_URL")
        or ""
    ).strip()
    if raw_url:
        SUPABASE_REST_BASE = raw_url.rstrip("/")
        if not SUPABASE_REST_BASE.endswith("/rest/v1"):
            SUPABASE_REST_BASE += "/rest/v1"

    raw_anon = (
        os.environ.get("SUPABASE_ANON_KEY")
        or os.environ.get("OPENCLAW_SUPABASE_ANON_KEY")
        or ""
    ).strip()
    if raw_anon:
        SUPABASE_ANON_KEY = raw_anon

    raw_auth = (
        os.environ.get("SUPABASE_ACCESS_TOKEN")
        or os.environ.get("OPENCLAW_SUPABASE_ACCESS_TOKEN")
        or ""
    ).strip()
    SUPABASE_AUTHORIZATION = ""
    if raw_auth:
        SUPABASE_AUTHORIZATION = f"Bearer {raw_auth}"
    else:
        token = _extract_access_token_from_cookie(HEADERS.get("cookie", ""))
        if token:
            if _jwt_expired(token):
                print(
                    "Note: Supabase access_token in session cookie is expired — "
                    "task summaries will be skipped (team list export still works). "
                    "Refresh the Fleet session in your browser and re-run, or use --members-only.",
                    file=sys.stderr,
                )
            else:
                SUPABASE_AUTHORIZATION = f"Bearer {token}"

def supabase_headers():
    configure_supabase_from_env()
    if not SUPABASE_REST_BASE or not SUPABASE_ANON_KEY:
        return None
    return {
        "accept": "application/json",
        "apikey": SUPABASE_ANON_KEY,
        "authorization": SUPABASE_AUTHORIZATION or f"Bearer {SUPABASE_ANON_KEY}",
    }

def fetch_user_tasks(member, max_tasks=None):
    global _task_fetch_disabled, _task_fetch_warned
    if _task_fetch_disabled:
        return [], False

    user_id = member.get("id") or member.get("user_id")
    if not user_id:
        return [], False

    headers = supabase_headers()
    if not headers:
        return [], False

    tasks = []
    offset = 0
    while True:
        page_limit = TASK_PAGE_SIZE
        if max_tasks is not None:
            remaining = max_tasks - len(tasks)
            if remaining <= 0:
                return tasks, True
            page_limit = min(TASK_PAGE_SIZE, remaining + 1)

        params = {
            "select": (
                "id,key,task_lifecycle_status,created_at,task_project_target_id,"
                "eval_task_versions!eval_tasks_current_version_fk(id,env_key),"
                "task_project_targets(id,project_id,task_projects(id,name,project_key))"
            ),
            "created_by": f"eq.{user_id}",
            "team_id": f"eq.{TEAM_ID}",
            "order": "created_at.desc",
            "limit": str(page_limit),
            "offset": str(offset),
        }
        url = f"{SUPABASE_REST_BASE}/eval_tasks?{urllib.parse.urlencode(params)}"
        req = urllib.request.Request(url, headers=headers, method="GET")
        try:
            with urllib.request.urlopen(req) as response:
                page = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="ignore")
            if e.code == 401 and "JWT expired" in body:
                _task_fetch_disabled = True
                if not _task_fetch_warned:
                    _task_fetch_warned = True
                    print(
                        "PostgREST rejected the session JWT (expired). "
                        "Skipping task summaries for remaining users. "
                        "Re-export with a fresh browser cookie or --members-only.",
                        file=sys.stderr,
                    )
            else:
                print(
                    f"Task HTTP Error {e.code} for {member.get('email') or user_id}: "
                    f"{body[:200]}"
                )
            return tasks, False
        except Exception as e:
            print(f"Task request error for {member.get('email') or user_id}: {e}")
            return tasks, False

        if not isinstance(page, list) or not page:
            return tasks, False

        if max_tasks is not None and len(tasks) + len(page) > max_tasks:
            tasks.extend(page[: max_tasks - len(tasks)])
            return tasks, True

        tasks.extend(page)
        if len(page) < page_limit:
            return tasks, False
        offset += page_limit

def flatten_task(row):
    version = row.get("eval_task_versions")
    if not isinstance(version, dict):
        version = {}

    target = row.get("task_project_targets")
    if not isinstance(target, dict):
        target = {}

    project = target.get("task_projects")
    if not isinstance(project, dict):
        project = {}

    return {
        "id": row.get("id"),
        "key": row.get("key"),
        "task_lifecycle_status": row.get("task_lifecycle_status"),
        "created_at": row.get("created_at"),
        "env_key": version.get("env_key"),
        "task_project_target_id": row.get("task_project_target_id") or target.get("id"),
        "project_id": target.get("project_id") or project.get("id"),
        "project_name": project.get("name"),
        "project_key": project.get("project_key"),
    }

def add_task_summary(member, max_tasks=None):
    rows, has_more_tasks = fetch_user_tasks(member, max_tasks=max_tasks)
    tasks = [
        flatten_task(row)
        for row in rows
        if isinstance(row, dict)
    ]
    counts = Counter(
        task.get("task_lifecycle_status") or "unknown"
        for task in tasks
    )
    environment_counts = Counter(
        task.get("env_key") or "unknown"
        for task in tasks
    )
    project_counts = Counter(
        task.get("project_name") or task.get("project_key") or "unknown"
        for task in tasks
    )
    member["task_count"] = len(tasks)
    member["tasks"] = tasks
    member["task_lifecycle_counts"] = dict(sorted(counts.items()))
    member["task_environment_counts"] = dict(sorted(environment_counts.items()))
    member["task_project_counts"] = dict(sorted(project_counts.items()))
    if max_tasks is not None:
        member["task_limit"] = max_tasks
        member["has_more_tasks"] = has_more_tasks
        member["task_count_display"] = f"{max_tasks}+" if has_more_tasks else str(len(tasks))
    return member

def fetch_page(offset_or_page):
    payload = [TEAM_ID, USER_ID, offset_or_page, LIMIT, ""]
    data = json.dumps(payload).encode('utf-8')
    
    req = urllib.request.Request(TEAM_LIST_URL, data=data, headers=HEADERS, method='POST')
    
    try:
        with urllib.request.urlopen(req) as response:
            body = response.read().decode('utf-8')
            return body
    except urllib.error.HTTPError as e:
        print(f"HTTP Error {e.code}: {e.read().decode('utf-8', errors='ignore')}")
        return None
    except Exception as e:
        print(f"Request Error: {e}")
        return None

def extract_json_from_rsc(rsc_text):
    for line in rsc_text.splitlines():
        # Any single digit or character followed by colon is Next.js RSC payload format
        if ":" in line and line.split(":", 1)[0].isalnum():
            json_str = line.split(":", 1)[1].strip()
            try:
                data = json.loads(json_str)
                if isinstance(data, dict) and "members" in data:
                    return data
            except json.JSONDecodeError:
                pass
    return None

def merge_spreadsheet_stubs(fetched_members, existing_path):
    """Keep CSV placeholder rows until Fleet returns a profile for that email."""
    if not existing_path or not os.path.isfile(existing_path):
        return fetched_members
    try:
        with open(existing_path, "r", encoding="utf-8") as f:
            existing = json.load(f)
    except (OSError, json.JSONDecodeError):
        return fetched_members

    stubs = [
        m
        for m in existing.get("members", [])
        if isinstance(m, dict) and m.get("spreadsheet_stub") is True
    ]
    if not stubs:
        return fetched_members

    fetched_emails = {
        (m.get("email") or "").strip().lower()
        for m in fetched_members
        if isinstance(m, dict) and m.get("email")
    }
    kept = [
        s
        for s in stubs
        if (s.get("email") or "").strip().lower() not in fetched_emails
    ]
    if kept:
        print(
            f"Preserving {len(kept)} spreadsheet stub(s) not yet returned by Fleet export"
        )
    return fetched_members + kept


def write_users_json(path, members, extra=None):
    payload = {
        "total": len(members),
        "members": members,
    }
    if extra:
        payload.update(extra)
    with open(path, "w") as f:
        json.dump(payload, f, indent=4)

def _load_session_cookie_from_store():
    path = (os.environ.get("FLEET_SESSION_PATH") or "projects/.fleet-session.json").strip()
    if not path or not os.path.isfile(path):
        return None
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError):
        return None
    cookie = (data.get("cookie") or "").strip()
    return cookie or None


def main():
    args = parse_args()
    if args.recent_join_days <= 0:
        raise ValueError("--recent-join-days must be greater than 0")
    if args.recent_join_task_limit <= 0:
        raise ValueError("--recent-join-task-limit must be greater than 0")

    init_export_urls(args.dashboard_origin)

    run_time = datetime.now(timezone.utc)
    all_members.clear()
    recent_members = []
    qa_recent_excluded_count = 0

    har_path = (os.environ.get("USERS_HAR_PATH") or DEFAULT_HAR_PATH or "").strip()
    apply_har_defaults(har_path)
    apply_export_header_env_overrides()

    cookie_from_env = (os.environ.get("EXPORT_SESSION_COOKIE") or "").strip()
    cookie_from_store = _load_session_cookie_from_store()
    if cookie_from_env:
        HEADERS["cookie"] = cookie_from_env
    elif cookie_from_store:
        HEADERS["cookie"] = cookie_from_store

    if not (HEADERS.get("cookie") or "").strip():
        raise SystemExit(
            "Missing session cookie. Save one with: npm run fleet:session -- save --cookie-file PATH, "
            "set EXPORT_SESSION_COOKIE, or set USERS_HAR_PATH to a .har that includes a successful "
            "POST to the team directory page (see apply_har_defaults)."
        )

    global TEAM_ID, USER_ID
    if not TEAM_ID or not USER_ID:
        tid = (os.environ.get("EXPORT_TEAM_ID") or "").strip()
        uid = (os.environ.get("EXPORT_USER_ID") or "").strip()
        if tid and uid:
            TEAM_ID, USER_ID = tid, uid
    if not TEAM_ID or not USER_ID:
        raise SystemExit(
            "Missing team context. After loading a HAR, TEAM_ID and USER_ID are inferred. "
            "Otherwise set EXPORT_TEAM_ID and EXPORT_USER_ID (UUIDs from the team list POST body)."
        )

    if not (HEADERS.get("next-action") or "").strip():
        raise SystemExit(
            "Missing next-action for dashboard POST. Set EXPORT_NEXT_ACTION, or load USERS_HAR_PATH "
            "with a successful POST to the team list page (see apply_har_defaults)."
        )
    if not (EXPERT_BASIC_INFO_ACTION or "").strip():
        raise SystemExit(
            "Missing expert profile server-action id. USERS_HAR_PATH must include a response "
            "that references getExpertBasicInfo, or set EXPORT_EXPERT_BASIC_INFO_ACTION."
        )

    configure_supabase_from_env()

    offset = 0
    has_more = True
    
    while has_more:
        print(f"Fetching offset {offset}...")
        rsc_text = fetch_page(offset)
        if not rsc_text:
            print("Failed to fetch.")
            break
            
        data = extract_json_from_rsc(rsc_text)
        if not data:
            print("No valid JSON payload containing 'members' was found.")
            break
            
        members = data.get("members", [])
        export_members = [
            member
            for member in members
            if not is_excluded_member(member)
        ]
        has_more_flag = data.get("hasMore", False)
        
        if not members:
            print("No members returned.")
            break
            
        for member in export_members:
            add_date_joined(member)
            task_limit = None
            is_recent_join_window = args.recent_joins and joined_within_days(
                member,
                args.recent_join_days,
                run_time,
            )
            is_recent_join = is_recent_join_window and not has_qa_permission(member)
            if is_recent_join_window and not is_recent_join:
                qa_recent_excluded_count += 1
            if is_recent_join:
                task_limit = args.recent_join_task_limit
            if not args.members_only:
                add_task_summary(member, max_tasks=task_limit)
            if is_recent_join:
                recent_members.append(member)
            time.sleep(0.2)

        all_members.extend(export_members)
        excluded_count = len(members) - len(export_members)
        if excluded_count and _EXCLUDED_EMAIL_SUFFIX:
            print(
                f"Skipped {excluded_count} users with email suffix {_EXCLUDED_EMAIL_SUFFIX!r} "
                "on this page."
            )
        print(f"Got {len(export_members)} users. Total so far: {len(all_members)}")
        
        has_more = has_more_flag
        offset += LIMIT
        time.sleep(1)

    print(f"\nFinished fetching. Total users retrieved: {len(all_members)}")

    output_members = merge_spreadsheet_stubs(all_members, args.output)
    write_users_json(args.output, output_members)
    print(f"Saved to {args.output}")

    if args.recent_joins:
        write_users_json(
            args.recent_joins_output,
            recent_members,
            {
                "join_window_days": args.recent_join_days,
                "task_limit": args.recent_join_task_limit,
                "excluded_recent_join_permissions_contains": "QA",
                "excluded_recent_join_qa_permission_count": qa_recent_excluded_count,
                "run_time": run_time.isoformat(),
            },
        )
        print(
            f"Saved {len(recent_members)} recent-join users to "
            f"{args.recent_joins_output}"
        )
        if qa_recent_excluded_count:
            print(
                f"Excluded {qa_recent_excluded_count} recent-join users "
                "with QA permissions."
            )

if __name__ == "__main__":
    main()
