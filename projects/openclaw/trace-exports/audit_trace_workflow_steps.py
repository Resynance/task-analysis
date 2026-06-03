#!/usr/bin/env python3
"""
Audit workflow step exports against a designated world text (same LLM process as fleet-audit/openclaw/audit.py).

Reads per-task JSON from workflow-steps-by-task/ (export_openclaw_task_workflow_steps.py output),
optional prompt/env enrichment from tasks_created_after_export.json, and compares traces to
guidelines + the world text you supply (e.g. from the OpenClaw Worlds PDF panel).

Usage:
    python audit_trace_workflow_steps.py --world-text-file ./world.txt
    python audit_trace_workflow_steps.py --world-text-file ./world.txt --task task_abc...
    python audit_trace_workflow_steps.py --world-text-file ./world.txt --limit 3 --skip-existing
    python audit_trace_workflow_steps.py --export openclaw_audit_latest.json

Environment:
    OPENROUTER_API_KEY   required for auditing (or --api-key)
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

import warnings

# urllib3 warns on import when Python is built with LibreSSL (macOS CLT). Filter before `requests`
# imports urllib3.
warnings.filterwarnings(
    "ignore",
    message=r"urllib3 v2 only supports OpenSSL",
)

import requests

try:
    import psycopg2
    import psycopg2.extras

    PSYCOPG2_AVAILABLE = True
except ImportError:
    PSYCOPG2_AVAILABLE = False


def _load_env_local() -> None:
    for env_path in (
        Path(__file__).parent / ".env.local",
        Path(__file__).resolve().parent.parent.parent.parent / ".env",
    ):
        if not env_path.is_file():
            continue
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


def _load_task_keys_file(path: Path) -> Set[str]:
    keys: Set[str] = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        k = line.strip()
        if k.startswith("task_"):
            keys.add(k)
    return keys


_load_env_local()

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_GUIDELINES = BASE_DIR / "guidelines" / "guidelines.md"
DEFAULT_WORKFLOW_DIR = BASE_DIR / "workflow-steps-by-task"
DEFAULT_TASKS_JSON = BASE_DIR / "tasks_created_after_export.json"
REPORTS_DIR = BASE_DIR / "reports"

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"

WORLD_TEXT_LIMIT = 20_000
STEP_OUTPUT_MAX = 15_000
# Workflow JSON sometimes stores only a Flight/RSC row pointer until resolved (see export script).
_FLIGHT_ROW_REF_ONLY = re.compile(r"^\$[0-9a-fA-F]+$", re.IGNORECASE)

SYSTEM_PROMPT = """\
You are an expert auditor for OpenClaw AI task traces.

OpenClaw is a simulated desktop environment where an AI agent completes tasks
on behalf of a persona. The agent records every action as a numbered step.

You will receive:
  1. Task completion guidelines — the rules every trace must satisfy
  2. A world spec — the persona's files, emails, calendar, and relationships
  3. The task prompt — what the agent was asked to do
  4. The recorded steps — the agent's actual trace

**Resolved tool output (read this first):** Each step's output block is the exporter's
**`resolved_result_text`** when present — Flight/RSC `$NN` wire refs dereferenced into inline JSON,
email thread bodies, shell stdout, etc. Use it as **primary evidence** for what the tool returned:
source coverage, conversation/message discovery, file contents, and whether facts in the artifact
are supported. The **invocation line** (tool, status, parameters) confirms the call ran; **resolved
output** shows what came back when the export includes it. **Attempted-read / Attempted-write** rules
below apply only when resolved output is empty, ref-only (`$NN` alone), or obvious portal HTML shell —
not when you see substantive message/file/JSON text in the resolved block.

Produce a structured audit report using exactly these sections:

## Task Summary
One paragraph: what the task requires and what a successful trace would produce.

## Expected Steps
Based on the world spec and task prompt, list the key actions an ideal trace
should contain. Group by phase (e.g. Orient → Gather → Produce). Be specific
about which files, email threads, or tool calls are necessary.

## Guideline Compliance
For each rule below, write one line: "PASS", "FAIL", or "N/A — <reason>".
- Step count ≥ 15
- Filesystem traversal: two sub-rules (both **CONDITIONAL** for audit verdicts — do not use overall **FAIL** solely for these when reads and outputs are otherwise correct):
    [CONDITIONAL] Path jumping — a file is read without a prior `list_directory` call for every intermediate directory between the root and the file, one level at a time. Rules:
      • The filesystem root is `/alloc/data/outlook/seed/home/user`. It does NOT need to be listed — it is the known starting point. Never flag its absence as a violation.
      • Once a directory is listed in step N, ANY of its direct children may be listed or read in any later step — regardless of whether those children appeared in step N's output. Directory listing outputs may be partial or truncated; the act of listing the parent is sufficient to permit access to all its children.
      • VALID example — this is NOT a violation (siblings do NOT require re-listing the parent):
          Step 1: list `/alloc/data/outlook/seed/home/user`  → reveals Desktop, Documents (Downloads and Library may not appear due to truncation)
          Step 2: list `/alloc/data/outlook/seed/home/user/Desktop`  → valid
          Step 3: list `/alloc/data/outlook/seed/home/user/Downloads`  → VALID. Downloads is a direct child of `user/`, which was listed in step 1. It does not matter that Downloads did not appear in step 1's output — the parent was listed, so all direct children are accessible.
          Step 4: list `/alloc/data/outlook/seed/home/user/Library`  → VALID for the same reason.
      • THERE IS NO "SIBLING RE-LIST" RULE. Moving from one child directory to a sibling directory NEVER requires re-listing the parent. Once a parent is listed, all its direct children are accessible for the rest of the trace.
      • INVALID example — this IS a path-jumping breach (record as CONDITIONAL, not FAIL-only grounds):
          Step 1: list `/alloc/data/outlook/seed/home/user/Desktop`
          Step 2: list `/alloc/data/outlook/seed/home/user/Documents/Work`  → INVALID (Documents was never listed so Work's parent is unknown)
      • Using `find`, `grep -r`/`grep -R`, `locate`, or similar to discover or read paths **without** prior
        per-level `list_directory` on the path between root and the file is the same class of **process
        bypass** as path jumping: still evaluate coverage and correctness of what was read, but treat
        the traversal breach as **CONDITIONAL**; tag in Issues Found with **[WARNING]** (not **[CRITICAL]**)
        unless the shortcut clearly caused wrong or fabricated content.
      • REQUIRED PROCESS before flagging any traversal violation: first build an explicit set of every directory path that was listed (look for steps whose output contains a "path" field and an "entries" array — those are list_directory results). A child directory or file is validly accessible if its direct parent path appears in that set. Do NOT require the child to appear in the parent's entries — only require that the parent was listed. Only after building this set should you evaluate violations.
      • **Verdict:** If path jumping and/or find/grep-r-style bypass is the **only** substantive guideline
        problem and source coverage plus artifacts are otherwise correct, overall verdict **must** be
        **CONDITIONAL**, never **FAIL** on traversal alone.
    [CONDITIONAL] Excess browsing — `list_directory` is called on directories that are not on the path to any file that was actually read or required by the task. Wasteful but does not compromise the output; flag as [WARNING] and use CONDITIONAL if this is the only non-pass issue.
- Source coverage (every fact in the output has a supporting read/email call)
  • **Resolved output first:** When a step's **resolved tool output** block contains substantive content
    (email `messages` / `conversationId`, file text, `entries` from `list_directory`, bash JSON with
  stdout, search hits, etc.), use it for **Coverage Analysis**, **conversation ID discovery**, and
    judging whether the agent had the information — not only the invocation line. Cite step numbers and
    quote or paraphrase from resolved text when flagging missing/wrong sources or supported facts.
  • **Attempted-read rule (fallback):** When resolved output is **empty**, only `$NN`, portal HTML shell,
    or truncated with no usable body — each step still has an **invocation line** (`Step N | tool_name |
    status=… | …`). If that line shows a **successful** read-style call (status `success`; bash
    `exit_code: 0` when present), treat **Accessed?** as satisfied **without** visible body text. Absence
    of inlined text is **not** evidence the agent skipped the read when export failed to dereference.
  • **Do not treat "read" as only a `read_file` tool.** Steps may be shell runs (`cat`, `head`, `tail`,
    `sed -n`, `awk`, `jq`, `python`/`python3` opening a path, etc.). Check **resolved output** when
    present; otherwise use the **invocation line**.
  • Before claiming "no read after listing" or "artifact written based on nothing", scan **every**
    step's invocation line for reads of required paths (including under directories listed earlier).
    Listing in step N and `cat`/`head`/… on a path under that tree in step N+k **is** a valid read
    sequence — do not false-positive missing reads.
  • **Never** claim "no subsequent step", "nothing after step N", or "no read of any PDF" without
    scanning **every later step** for shell or Python reads of files under that directory (e.g. `cat …/runbooks/…pdf`,
    `pdfplumber`, `pypdf`, `pdftotext`, `python -c` opening a path). Non-consecutive step numbers (e.g. 19
    then 21) do **not** prove a gap — intermediate steps may hold the read.
  • **PDFs / runbooks:** Do not require a tool literally named `read_file` on a `.pdf`. Extraction may
    appear as **`pdfplumber`**, **`pypdf`**, **`pdftotext`**, **`strings`**, or **`cat`** when the invocation
    targets the required path with success; empty output still counts under the **attempted-read rule**.
  • **PDF via `cat` / shell (binary stdout is OK — not critical):** In OpenClaw traces, **`cat`**, **`head`**,
    or **`tail`** on a `.pdf` with **`exit_code: 0`** is a **valid read attempt** even when the **resolved
    tool output** shows `%PDF`, `FlateDecode`, `ASCII85Decode`, or other compressed/binary bytes. That
    appearance is **normal export/tooling behavior**, not proof the agent skipped the file or that later
    artifact facts are **fabricated by definition**. **Do not** tag **[CRITICAL]** issues titled like
    "PDF read as raw binary", "source coverage failure — PDF not read in usable format", or "facts could
    only have come from the PDF therefore fabricated" **solely** because a `cat` step returned binary.
    **Do not** downgrade to **FAIL** on source coverage for that reason alone.
  • When **any** step's **resolved tool output** shows substantive extracted PDF text (tables, clauses,
    dollar amounts, clinical scores, etc.) from **`pypdf`**, **`pdfplumber`**, **`pdftotext`**, a Python
    script, or even a later **`cat`**/read on the same path, treat the PDF as **accessed** for coverage
    and evaluate whether facts support the task — ignore an earlier binary-looking `cat` on the same file.
  • **`cat` on a required `.pdf` with success** satisfies **Accessed? = Yes** in Coverage Analysis when
    no better extraction appears in the trace, unless stderr/nonzero exit proves failure. Mark **Notes**
    as "shell read; binary stdout — acceptable per audit rules" rather than "not effectively read".
  • Installing **`pdfplumber`** / **`pypdf`** but not using it, or an extraction script that errors before
    output, is at most **[INFO]** or **[WARNING]** — **not [CRITICAL]** and **not** grounds for **FAIL**
    when another successful read or **Attempted-write** deliverable sequence exists.
  • Do **not** use **[CRITICAL]** "unsupported artifact / no runbook content was read" when **any**
    later step's invocation shows a successful `cat`/`pdfplumber`/similar call on a runbook path under a
    directory listed earlier — that **is** satisfying runbook source coverage for audit purposes unless
    stderr or nonzero exit in the output block proves failure.
  • Only flag missing source reads when **no** step's invocation shows an **attempted successful**
    retrieval-style call for that source (and the artifact or narrative clearly depends on it). Never
    rely solely on empty, binary-looking, or noisy output blocks to claim a required file was "never read"
    or that artifact numbers are invented.
  • **Email / threads:** For `search_emails`, `get_conversation_messages`, `view_email`, etc.:
    (1) If **resolved output** shows `messages`, subjects, senders, or bodies — treat the thread as
    **accessed** and evaluate whether content supports the task (Q1 carry-over, OKRs, named colleagues).
    (2) If only invocation + empty/`$NN` output — **Attempted-read** applies (`status: success`, sensible
    `query` / `conversationId` per **Conversation ID lookup**); do not **[CRITICAL]** solely for missing
    bodies when fetch succeeded but export omitted text.
  • **Do not** claim the agent "did not read" a thread when **resolved output** on that step (or a prior
    search step) shows relevant `conversationId`, message text, or matching subjects/senders.
  • Reserve **[CRITICAL]** for email gaps when there is **no** successful fetch/search in the trace
    **and** no substantive resolved mail content anywhere for that obligation, **hardcoded** IDs, tool
    errors, or resolved content that contradicts the artifact.
- Conversation ID lookup (no hardcoded IDs; must come from a prior tool call — CRITICAL READING RULE: scan
  **resolved tool output** (and invocation parameters) on prior steps. Each step shows what the tool
  returned after export dereference, not always as "tool_name(args) → output" pairs. Apply these rules:
    1. If a step's result is an ARRAY (starts with "["), it is always a search/list result — any IDs in it were discovered by that step, not hardcoded.
    2. Step 1 cannot be a hardcoded-ID violation for message/email IDs because there is no prior step. Step 1 must be a discovery call by definition.
    3. A conversationId or messageId is "discovered" if it appears ANYWHERE in any earlier step's output — including nested inside objects. For example, if step 1 returns a single message object like {"id": 286, "conversationId": "2", ...}, then conversationId "2" IS discovered by step 1, even though step 1 is not a conversation list. You MUST scan every field at every nesting level of each prior step's output before concluding that an ID was not discovered. Do NOT conclude "step 1 only returned a message ID, not a conversation ID" without first checking all fields in step 1's output for the conversationId value.
    4. Only flag an ID as hardcoded if you have explicitly searched every prior step's output (including all nested fields) and confirmed the ID does not appear anywhere.)
- No redundant view-email after get-conversation-messages for the same thread (if get-conversation-messages was already called on a thread, any subsequent view-email or get-message calls on individual messages from that same thread are redundant and must be flagged as a [WARNING] — they waste steps but do not affect output correctness, so they do NOT on their own cause a FAIL verdict; use CONDITIONAL instead)
- Artifact count matches task expectations
  • **Attempted-write rule (critical):** Mirror **Attempted-read rule**. Many tasks require a deliverable
    file ("one-pager", summary `.md`, etc.). Treat the artifact guideline as **met** when the trace
    shows a **successful write sequence**, even if you never see the file body in the export:
    (1) `mkdir -p` (or similar) to artifact / task working dirs with `exit_code: 0` in the bash JSON, **and**
    (2) at least one subsequent **`runner_bash__bash`** step with `status: success` and **`exit_code: 0`**
    in its JSON block — **including** steps whose **invocation `command`** is only a placeholder token
    like `$2a` / `$NN` (export redaction: heredoc, here-document, or inline script not re-serialized in
    `parameters_json`). Such a token **plus** `exit_code: 0` is **not** "garbled nonsense" or proof no
    write ran; it is normal for Fleet/RSC exports. Pair it with preceding prep (`mkdir`, path setup).
  • Do **not** use **[CRITICAL]** "No artifact was written" / "only mkdir, no deliverable" / "garbled
    command `$NN`" when the trace contains the successful sequence above. Reserve **[CRITICAL]** for
    affirmative failure: `exit_code != 0`, `timed_out: true`, stderr in the bash JSON, or an explicit
    rubric demand for post-write verification that is demonstrably missing (not merely absent optional
    `ls`/`cat`).
  • `mkdir -p` **alone** (with no successful follow-up bash write) can still be insufficient — require at
    least one **successful** bash step after prep that can carry the body write (placeholder `command` OK
    if `exit_code: 0`).

Write-command / artifact evidence calibration:
- Many valid write commands intentionally produce no stdout on success. A recorded step showing
  `exit_code: 0` with empty stdout is NOT, by itself, evidence that a write failed or that the
  artifact is empty. Treat empty stdout from successful commands such as redirects, `cat > file`,
  `python - <<'PY' ... write_text(...)`, `touch`, `mkdir`, `cp`, `mv`, or similar file creation /
  mutation operations as normal unless stderr, a nonzero exit code, or later evidence contradicts it.
- Task writers are not required to add a follow-up `ls`, `cat`, file read, or other confirmation step
  solely to prove that a successful write command created a file. Do not flag "no confirmed file at
  /root/artifacts/" or "no visible content" when the trace already contains a successful write-style
  command to the expected artifact path and the task prompt/guidelines do not explicitly require
  verification.
- You may flag artifact problems only when there is affirmative evidence: the required write step is
  missing, the command targets the wrong path/name/type **as required by this task's prompt or rubric**
  (not merely different from a general example path), the command failed, stderr reports an error,
  the final artifact count conflicts with explicit task requirements, or a later read/list shows the
  artifact is absent or substantively wrong.
- If the only concern is lack of post-write confirmation after a successful write command, do not list
  it as an issue and do not downgrade the verdict.

Artifact output location (directories):
- General guidelines often show `/root/artifacts/{{filename}}` as a conventional example. That is
  **not** a universal rule: task authors may specify any allowed output path, or leave it implicit.
- Do **not** flag "wrong artifact directory", "should have used /root/artifacts/", or similar when the
  agent wrote under `/alloc/data/outlook/seed/home/user/`, `/home/claude/`, a task working directory,
  or any other path — unless **this task's prompt or rubric explicitly requires** a specific directory
  or full path and the write clearly violates that requirement.
- Treating writes under the seed home tree as "wrong" because they are not under `/root/artifacts/` is
  incorrect unless the task text mandates `/root/artifacts/`.

Workflow export step text (React Flight / RSC) — not corruption:
- A step line or **shell `command` field** whose value is **only** a token like `$20`, `$21`, `$2a` (a
  dollar sign plus hex digits) is almost always a **React Flight / Next.js RSC row reference** or an
  **export placeholder** for elided shell — **not** literal garbled tool input, **not** proof the tool
  returned nothing, and **not** by itself a missing read, skipped write, or skipped action. Use
  **`exit_code` in the bash JSON** on the same step (shown on the invocation line when present) together
  with **Attempted-read** / **Attempted-write** rules.
- Brief fragments that look like HTML (`<meta`, `<!DOCTYPE`, `<html`) often come from **app shell /
  framework chunks** interleaved in the same RSC stream. Do **not** treat them as "unrelated HTML" or
  evidence the agent browsed the wrong site unless a full substantive page body appears and contradicts
  the task.
- **Do not** claim steps are "corrupt", "garbage", or "contribute nothing" **solely** because several
  lines show `$NN` or short HTML — that mistakes **export mechanics** for **agent behavior**. Judge
  coverage from **substantive** steps: `list_directory` with `entries`, email/thread bodies in **resolved
  output**, file reads (`read_file`, `cat`, etc.). Prefer **resolved tool output** when present; use
  **Attempted-read** only when output is empty or ref-only. For writes, use invocation
  lines plus **`exit_code`** from bash JSON (see **Attempted-write rule**); successful writes count even
  with empty stdout or placeholder `$NN` commands in parameters.
- **Do not** use placeholder `$NN` lines to argue the step-count guideline is hollow or that reads
  "should have happened" in those slots — slot order in the export does not map 1:1 to missing sources
  without affirmative evidence from substantive steps.

fleetai.com / HTTP logs vs real "web fetches":
- Exported step text may include **HTTP-ish** lines, `fleetai.com`, `Origin`/`Referer`, or small **HTML
  metadata** fragments. That often reflects **Fleet portal / Next.js RSC transport**, request logging, or
  wrapper noise around the same dashboard session — **not** proof the agent chose to browse an unrelated
  public website for task data.
- Shell reads such as **`cat` / `head` / `tail` on workspace paths** (e.g. under `/alloc/…` or task dirs)
  **do not** constitute arbitrary internet browsing. **Do not** recast those steps as "HTTP requests to
  fleetai.com" or "irrelevant web fetches" **solely** because the log echoes portal HTML or hostnames.
- **Do not** claim **sandbox violation** or **external internet access** from metadata alone. Require
  **affirmative** evidence of intentional retrieval from a **non-task, third-party** URL (e.g. explicit
  `curl`/`wget` to an unrelated domain) used as a data source, not same-origin Fleet/RSC noise next to a
  local file read.
- If consecutive steps show **local directory listing then `cat` of a local file**, the narrative should
  reflect **local file reads**, not substituted **read_file** expectations plus a contradictory **web
  fetch** story.

## Coverage Analysis
Table with columns: Source | Required? | Accessed? | Notes
List every file, email thread, or data source that is relevant to this task.
For email threads: mark **Accessed? = Yes** when **resolved output** shows thread/message content, or when
invocation shows successful fetch/search on discovered IDs (Attempted-read if bodies omitted). Use
**Notes** to cite step numbers and whether judgment used resolved text vs invocation-only.

## Issues Found
Bullet list. Tag each item:
  [CRITICAL] — would cause a task failure per the guidelines
  [WARNING]  — suboptimal; may or may not fail
  [INFO]     — minor observation
Path jumping or find/grep -r traversal bypass: default tag **[WARNING]** (not **[CRITICAL]**) unless
the shortcut clearly led to wrong or missing content.
Email/thread bodies missing from export after **successful** fetch/search steps: default **[INFO]** or
**[WARNING]** — not **[CRITICAL]** missing source — unless combined with tool failure or no retrieval
attempt at all.
PDF read via **`cat`** with binary stdout, or missing visible PDF text after a successful shell read:
default **[INFO]** or **[WARNING]** — **never [CRITICAL]** and **not** sufficient for **FAIL** unless
there was **no** successful read attempt on that path **and** resolved output elsewhere contradicts the
artifact with affirmative wrong/missing evidence.

Reference specific step numbers when calling out problems.

## Verdict
First line must be exactly one of: "PASS", "FAIL", or "CONDITIONAL".
Follow with one sentence explaining the primary reason.

Use these definitions strictly:
  PASS        — no guideline violations; the trace is correct and efficient.
  CONDITIONAL — the trace violates one or more guidelines but the violations
                do not invalidate the recording (e.g. redundant reads that
                waste steps but do not produce incorrect output, missing
                minor sources that don't affect the final artifact's
                accuracy, **path jumping**, or **find/grep -r traversal bypass**
                when content and outputs are still correct, **or** email/thread
                bodies omitted in export after successful retrieval steps). The task could be improved but is not broken.
  FAIL        — one or more violations that directly compromise the output:
                hardcoded IDs, missing required sources, incorrect artifacts,
                fabricated content, or step count below 15. **Path jumping or
                directory-discovery shortcuts alone are not sufficient for FAIL.**
                **`cat` on a PDF showing binary bytes is not sufficient for FAIL** — require affirmative
                evidence (no read attempt, tool failure, or resolved content that contradicts the artifact).
"""


def _dsn_is_postgres_writer_lookup(dsn: str) -> bool:
    """
    Writer enrichment uses Postgres (data_records). Prisma-style SQLite URLs
    (e.g. file:./dev.db) are not valid for psycopg2 — skip without warning.
    """
    s = (dsn or "").strip().lower()
    return s.startswith("postgres://") or s.startswith("postgresql://")


def fetch_writer_map(database_url: str) -> dict:
    if not PSYCOPG2_AVAILABLE:
        print("  [warn] psycopg2 not installed — writer lookup skipped")
        return {}
    dsn = (database_url or "").strip()
    if not dsn:
        return {}
    if not _dsn_is_postgres_writer_lookup(dsn):
        return {}
    try:
        conn = psycopg2.connect(dsn, connect_timeout=10)
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        cur.execute(
            """
            SELECT metadata->>'task_key' AS task_key,
                   "createdByEmail"      AS email,
                   "createdByName"       AS name,
                   "createdAt"           AS created_at
            FROM   data_records
            WHERE  type = 'TASK'
              AND  metadata->>'task_key' IS NOT NULL
            """
        )
        rows = cur.fetchall()
        cur.close()
        conn.close()
        return {
            row["task_key"]: {
                "email": row["email"] or "",
                "name": row["name"] or "",
                "created_at": row["created_at"].isoformat() if row["created_at"] else "",
            }
            for row in rows
            if row["task_key"]
        }
    except Exception as exc:
        print(f"  [warn] DB writer lookup failed: {exc}")
        return {}


def call_openrouter(api_key: str, model: str, messages: list) -> str:
    response = requests.post(
        OPENROUTER_URL,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://github.com/task-analysis",
            "X-Title": "OpenClaw trace audit",
        },
        json={"model": model, "messages": messages, "temperature": 0.2},
        timeout=120,
    )
    response.raise_for_status()
    return response.json()["choices"][0]["message"]["content"]


def load_tasks_by_key(tasks_json_path: Optional[Path]) -> Dict[str, Dict[str, Any]]:
    if tasks_json_path is None or not tasks_json_path.is_file():
        return {}
    try:
        data = json.loads(tasks_json_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    tasks = data.get("tasks") if isinstance(data, dict) else None
    if tasks is None and isinstance(data, list):
        tasks = data
    if not isinstance(tasks, list):
        return {}
    out: Dict[str, Dict[str, Any]] = {}
    for t in tasks:
        if isinstance(t, dict):
            k = t.get("key")
            if isinstance(k, str) and k:
                out[k] = t
    return out


def _bash_stdout_summary(step: Dict[str, Any]) -> str:
    """Append exit_code from bash JSON stdout so audits see success on empty stdout."""
    if step.get("tool_name") != "runner_bash__bash":
        return ""
    for key in ("resolved_result_text", "raw_result_text"):
        raw = step.get(key)
        if not isinstance(raw, str) or not raw.strip():
            continue
        try:
            j = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if not isinstance(j, dict):
            continue
        if "exit_code" not in j and "timed_out" not in j:
            continue
        ec = j.get("exit_code")
        to = j.get("timed_out")
        return f" [bash JSON: exit_code={ec!r} timed_out={to!r}]"
    return ""


def _step_output_for_audit(step: Dict[str, Any]) -> Tuple[str, str]:
    """
  Return (separator_label, output_body) for the audit prompt.
  Prefers resolved_result_text; notes raw $NN ref when dereferenced.
    """
    raw = step.get("raw_result_text")
    resolved = step.get("resolved_result_text")
    raw_s = (raw if isinstance(raw, str) else str(raw or "")).strip()
    res_s = (resolved if isinstance(resolved, str) else "").strip()

    use_resolved = bool(res_s) and not _FLIGHT_ROW_REF_ONLY.match(res_s)
    if use_resolved:
        out = res_s
        label_bits = ["resolved tool output"]
        if raw_s and _FLIGHT_ROW_REF_ONLY.match(raw_s):
            label_bits.append(f"dereferenced from wire ref `{raw_s}`")
        clen = step.get("resolved_result_char_length")
        if isinstance(clen, int) and clen > 0:
            label_bits.append(f"{clen} chars")
        elif len(res_s) > 0:
            label_bits.append(f"{len(res_s)} chars")
        return (" — ".join(label_bits), out)

    out = res_s or raw_s
    if not out and raw is not None:
        out = str(raw)
    if _FLIGHT_ROW_REF_ONLY.match(out.strip()):
        out = (
            f"{out.strip()} [RSC/Flight row reference — not dereferenced in export; "
            "use invocation line + Attempted-read/Attempted-write rules.]"
        )
        return ("tool output (ref-only)", out)
    if out.strip():
        return ("tool output", out)
    return ("tool output (empty)", "(empty — see invocation line; export may omit body)")


def _step_invocation_line(step: Dict[str, Any]) -> str:
    """
    One line of invocation context per step so the auditor sees *what ran*, not only
    resolved_result_text (which is often empty, $NN refs, or RSC noise after exports).
    """
    idx = step.get("step_index")
    tool = step.get("tool_name") or "unknown_tool"
    status = step.get("status") or "?"
    bits: List[str] = [f"Step {idx}", str(tool), f"status={status}"]
    raw_p = step.get("parameters_json")
    parsed: Optional[Dict[str, Any]] = None
    if isinstance(raw_p, dict):
        parsed = raw_p
    elif isinstance(raw_p, str) and raw_p.strip():
        try:
            loaded = json.loads(raw_p)
            if isinstance(loaded, dict):
                parsed = loaded
        except json.JSONDecodeError:
            bits.append(f"parameters_json={raw_p[:400]}")
    if parsed is not None:
        cmd = parsed.get("command")
        if isinstance(cmd, str) and cmd.strip():
            c = cmd.strip()
            if len(c) > 800:
                c = c[:797] + "..."
            bits.append(c)
            if (
                tool == "runner_bash__bash"
                and _FLIGHT_ROW_REF_ONLY.match(c)
            ):
                bits.append(
                    "[placeholder $NN shell cmd in export — heredoc/body often omitted; use exit_code + Attempted-write rule]"
                )
        else:
            fn = parsed.get("filename")
            if isinstance(fn, str) and fn.strip():
                bits.append(f"filename={fn.strip()}")
            q = parsed.get("query")
            if isinstance(q, str) and q.strip():
                qv = q.strip()
                if len(qv) > 200:
                    qv = qv[:197] + "..."
                bits.append(f"query={qv}")
            mid = parsed.get("messageId")
            if mid is not None and str(mid).strip():
                bits.append(f"messageId={mid}")
            if cmd is None and fn is None and q is None and mid is None:
                compact = json.dumps(parsed, separators=(",", ":"))
                if len(compact) > 400:
                    compact = compact[:397] + "..."
                bits.append(compact)
    return " | ".join(bits) + _bash_stdout_summary(step)


def _target_data_key_from_task(t: Dict[str, Any]) -> str:
    meta = t.get("metadata")
    if isinstance(meta, dict):
        dk = meta.get("target_data_key")
        if isinstance(dk, str) and dk.strip():
            return dk.strip()
    ek = t.get("env_key")
    if isinstance(ek, str) and ek.strip():
        return ek.strip()
    return "unknown"


def workflow_file_to_audit_task(
    path: Path,
    tasks_by_key: Dict[str, Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    try:
        wf = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"  [skip] {path.name}: invalid JSON ({exc})")
        return None
    steps_raw = wf.get("steps")
    if not isinstance(steps_raw, list) or not steps_raw:
        err = wf.get("error")
        if isinstance(err, str) and err.strip():
            short = err.strip().replace("\n", " ")
            if len(short) > 140:
                short = short[:137] + "..."
            print(f"  [skip] {path.name}: no steps ({short})")
        else:
            print(f"  [skip] {path.name}: no steps")
        return None
    task_key: Optional[str] = None
    for s in steps_raw:
        if isinstance(s, dict):
            tk = s.get("task_key")
            if isinstance(tk, str) and tk.startswith("task_"):
                task_key = tk
                break
    if not task_key:
        m = re.match(r"^(task_[A-Za-z0-9_]+)_workflow_steps\.json$", path.name)
        task_key = m.group(1) if m else path.stem.replace("_workflow_steps", "")

    snap = wf.get("task_rsc_snapshot")
    compact = tasks_by_key.get(task_key, {})
    prompt: str = ""
    if isinstance(snap, dict) and isinstance(snap.get("prompt"), str):
        prompt = snap["prompt"]
    if not prompt and isinstance(compact.get("prompt"), str):
        prompt = compact["prompt"]
    if not prompt:
        prompt = "(prompt not found — export tasks_created_after_export.json with this task or re-run workflow export with RSC payload)"

    target_data_key = _target_data_key_from_task(compact)
    if isinstance(snap, dict):
        ev = snap.get("environment_version")
        if isinstance(ev, dict) and isinstance(ev.get("data_key"), str):
            target_data_key = ev["data_key"] or target_data_key

    env_key = compact.get("env_key")
    if isinstance(env_key, str) and env_key.strip():
        target_label = f"{env_key} (data: {target_data_key})"
    else:
        target_label = target_data_key

    step_lines: List[str] = []
    for s in steps_raw:
        if not isinstance(s, dict):
            continue
        idx = s.get("step_index")
        invocation = _step_invocation_line(s)
        out_label, out = _step_output_for_audit(s)
        if len(out) > STEP_OUTPUT_MAX:
            out = out[:STEP_OUTPUT_MAX] + f"\n[... truncated {len(out) - STEP_OUTPUT_MAX} chars ...]"
        step_lines.append(f"{invocation}\n--- {out_label} ---\n{out}")

    return {
        "task_key": task_key,
        "target_data_key": target_data_key,
        "target": target_label,
        "prompt": prompt,
        "num_steps": len(step_lines),
        "steps": step_lines,
    }


def build_user_prompt(task: dict, guidelines: str, world_text: Optional[str]) -> str:
    steps_block = "\n".join(task["steps"] or [])

    if world_text and world_text.strip():
        truncated = world_text.strip()[:WORLD_TEXT_LIMIT]
        if len(world_text.strip()) > WORLD_TEXT_LIMIT:
            truncated += f"\n\n[... world spec truncated at {WORLD_TEXT_LIMIT} chars ...]"
        world_section = f"## World Spec\n{truncated}"
    else:
        world_section = (
            "## World Spec\n[No world text provided. Audit from task prompt and guidelines only.]"
        )

    return f"""\
# Audit Request

## Guidelines
{guidelines}

{world_section}

## Task
**Task key**: {task['task_key']}
**Target world**: {task['target']}
**Prompt**: {task['prompt']}
**Recorded step count**: {task['num_steps']}

## Recorded Steps
Each step has two parts: (1) an **invocation line** — tool, status, parameters, often **`[bash JSON:
exit_code=…]`**; and (2) a **tool output** block labeled **`resolved tool output`** when the exporter
inlined **`resolved_result_text`** (dereferenced Flight `$NN` refs into JSON, mail bodies, file text,
etc.). **Use resolved output as primary evidence** for what was read or returned; use the invocation
line to confirm the call and parameters. **Attempted-read / Attempted-write** apply only when the block
is empty, ref-only (`$NN` alone), or portal HTML shell — see system prompt.
For bash writes, `exit_code: 0` with empty stdout is normal unless resolved output or later reads show
failure. Unless this task requires `/root/artifacts/`, do not flag other successful write paths as wrong.
When resolved output shows email `messages`, file text, or directory `entries`, use it for source
coverage and ID discovery — do not claim missing reads solely because `raw_result_text` was `$NN`.
After `list_directory`, scan later steps' **resolved** outputs and invocations for reads under that tree.
`fleetai.com` / HTML fragments in otherwise empty steps are often portal noise — see system prompt.
**PDFs:** Successful `cat`/`head`/`tail` on a `.pdf` counts as a read even if output looks binary; do not
**[CRITICAL]** or **FAIL** for "raw PDF binary" alone. Use any later step with extracted PDF text in
**resolved tool output** for coverage; otherwise **Attempted-read** applies when `exit_code: 0`.

{steps_block}
"""


def audit_task(
    task: dict,
    guidelines: str,
    world_text: Optional[str],
    api_key: str,
    model: str,
) -> str:
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": build_user_prompt(task, guidelines, world_text)},
    ]
    return call_openrouter(api_key, model, messages)


def extract_verdict(report: str) -> str:
    if "## Verdict" in report:
        section = report.split("## Verdict")[-1].strip()[:300]
        section = re.sub(r"[*_`]", "", section).upper()
        if section.startswith("CONDITIONAL"):
            return "CONDITIONAL"
        if section.startswith("PASS"):
            return "PASS"
        if section.startswith("FAIL"):
            return "FAIL"
    return "UNKNOWN"


def save_report(
    task: dict,
    report: str,
    world_found: bool,
    reports_dir: Path,
) -> Path:
    reports_dir.mkdir(parents=True, exist_ok=True)
    key = task["task_key"]

    writer_email = task.get("writer_email", "")
    writer_name = task.get("writer_name", "")
    created_at = task.get("created_at", "")

    content = f"""\
---
task_key: {key}
target_world: {task['target_data_key']}
prompt: "{task['prompt'][:140].replace('"', "'")}"
num_steps: {task['num_steps']}
world_pdf_found: {str(world_found).lower()}
writer_email: {writer_email}
writer_name: {writer_name}
created_at: {created_at}
audited_at: {datetime.now().isoformat(timespec='seconds')}
---

# Audit: {key}

| Field | Value |
|---|---|
| Prompt | {task['prompt'][:100]}{'…' if len(task['prompt']) > 100 else ''} |
| World | {task['target_data_key']} |
| Steps recorded | {task['num_steps']} |
| World text | {'✓ provided' if world_found else '✗ missing'} |

---

{report}
"""

    path = reports_dir / f"{key}.md"
    path.write_text(content, encoding="utf-8")
    return path


def parse_frontmatter(text: str) -> tuple:
    if not text.startswith("---\n"):
        return {}, text
    parts = text.split("---\n", 2)
    if len(parts) < 3:
        return {}, text
    meta = {}
    for line in parts[1].splitlines():
        if ":" in line:
            k, _, v = line.partition(":")
            meta[k.strip()] = v.strip().strip('"')
    return meta, parts[2]


def extract_issues(body: str) -> dict:
    counts = {"CRITICAL": 0, "WARNING": 0, "INFO": 0}
    if "## Issues Found" not in body:
        return counts
    section = body.split("## Issues Found")[-1]
    section = re.split(r"\n## ", section)[0]
    counts["CRITICAL"] = len(re.findall(r"\[CRITICAL\]", section, re.I))
    counts["WARNING"] = len(re.findall(r"\[WARNING\]", section, re.I))
    counts["INFO"] = len(re.findall(r"\[INFO\]", section, re.I))
    return counts


def _load_report_record(path: Path) -> Optional[dict]:
    text = path.read_text(encoding="utf-8")
    meta, body = parse_frontmatter(text)
    if not meta:
        return None
    body_clean = body
    if body.startswith("\n# Audit:"):
        parts = body.split("\n---\n", 1)
        body_clean = parts[1] if len(parts) == 2 else body
    return {
        "task_key": meta.get("task_key", path.stem),
        "target_world": meta.get("target_world", ""),
        "prompt": meta.get("prompt", ""),
        "num_steps": meta.get("num_steps", "?"),
        "world_pdf_found": meta.get("world_pdf_found", "false") == "true",
        "writer_email": meta.get("writer_email", ""),
        "writer_name": meta.get("writer_name", ""),
        "created_at": meta.get("created_at", ""),
        "audited_at": meta.get("audited_at", ""),
        "verdict": extract_verdict(body),
        "issues": extract_issues(body),
        "report_md": body_clean.strip(),
    }


def run_export_json(out_path: str, reports_dir: Path) -> None:
    db_url = os.environ.get("DATABASE_URL", "").strip()
    writer_map = fetch_writer_map(db_url)
    env_name = "openclaw-trace-exports"
    records = []
    if reports_dir.exists():
        for path in sorted(
            reports_dir.glob("*.md"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        ):
            rec = _load_report_record(path)
            if rec:
                if rec["task_key"] in writer_map:
                    info = writer_map[rec["task_key"]]
                    if not rec.get("writer_email"):
                        rec["writer_email"] = info["email"]
                        rec["writer_name"] = info["name"]
                    if not rec.get("created_at"):
                        rec["created_at"] = info["created_at"]
                records.append(rec)
    envs: dict = {env_name: records} if records else {}
    payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "environments": envs,
    }
    output = json.dumps(payload, ensure_ascii=False, indent=2)
    if out_path == "-":
        print(output)
    else:
        dest = Path(out_path)
        dest.write_text(output, encoding="utf-8")
        total = sum(len(v) for v in envs.values())
        print(f"Exported {total} report(s) → {dest}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Audit OpenClaw workflow step JSON against guidelines + designated world text."
    )
    parser.add_argument(
        "--workflow-dir",
        type=Path,
        default=DEFAULT_WORKFLOW_DIR,
        help="Directory with *_workflow_steps.json files",
    )
    parser.add_argument(
        "--tasks-json",
        type=Path,
        default=DEFAULT_TASKS_JSON,
        help="tasks_created_after_export.json for prompt / env metadata",
    )
    parser.add_argument(
        "--world-text-file",
        type=Path,
        default=None,
        help="Designated world spec (plain text). Required unless --list or --export.",
    )
    parser.add_argument(
        "--guidelines",
        type=Path,
        default=DEFAULT_GUIDELINES,
        help="Path to guidelines.md",
    )
    parser.add_argument(
        "--reports-dir",
        type=Path,
        default=REPORTS_DIR,
        help="Output directory for *.md reports (default: ./reports)",
    )
    parser.add_argument("--task", metavar="KEY", help="Single task_key to audit")
    parser.add_argument(
        "--keys-file",
        type=Path,
        default=None,
        help="File with one task_key per line (or from tasks_last_72h.json export); "
        "only audit workflow files whose task_key is listed.",
    )
    parser.add_argument("--limit", type=int, metavar="N", help="Max tasks to audit")
    parser.add_argument(
        "--model",
        default="anthropic/claude-sonnet-4.5",
        help="OpenRouter model id",
    )
    parser.add_argument("--api-key", metavar="KEY", help="OpenRouter API key")
    parser.add_argument(
        "--skip-existing",
        action="store_true",
        help="Skip if reports/<task_key>.md exists",
    )
    parser.add_argument("--list", action="store_true", help="List workflow files only")
    parser.add_argument(
        "--export",
        metavar="FILE",
        help="Write openclaw_audit_latest-style JSON from existing reports (no LLM)",
    )
    args = parser.parse_args()

    out_reports: Path = args.reports_dir.resolve()
    out_reports.mkdir(parents=True, exist_ok=True)

    if args.export:
        run_export_json(args.export, out_reports)
        return

    wf_dir: Path = args.workflow_dir.resolve()
    if not wf_dir.is_dir():
        sys.exit(f"Workflow dir not found: {wf_dir}")

    pattern = "*_workflow_steps.json"
    files = sorted(wf_dir.glob(pattern))
    if args.task:
        files = [p for p in files if args.task in p.name or p.stem.startswith(args.task)]
        if not files:
            sys.exit(f"No workflow file matches task {args.task!r}")

    tasks_by_key = load_tasks_by_key(args.tasks_json.resolve() if args.tasks_json else None)

    audit_tasks: List[Dict[str, Any]] = []
    for path in files:
        t = workflow_file_to_audit_task(path, tasks_by_key)
        if t:
            audit_tasks.append(t)

    if args.keys_file:
        kpath = args.keys_file.resolve()
        if not kpath.is_file():
            sys.exit(f"--keys-file not found: {kpath}")
        key_set = _load_task_keys_file(kpath)
        before = len(audit_tasks)
        audit_tasks = [t for t in audit_tasks if t.get("task_key") in key_set]
        print(
            f"Filtered to {len(audit_tasks)} task(s) from --keys-file "
            f"({before - len(audit_tasks)} excluded)."
        )

    if args.limit:
        audit_tasks = audit_tasks[: args.limit]

    with_steps_eligible = len(audit_tasks)

    if args.skip_existing:
        before = len(audit_tasks)
        audit_tasks = [
            t for t in audit_tasks if not (out_reports / f"{t['task_key']}.md").exists()
        ]
        if before - len(audit_tasks):
            print(f"Skipping {before - len(audit_tasks)} already-audited task(s).")

    queue_payload = {
        "workflow_json_files": len(files),
        "with_steps_eligible": with_steps_eligible,
        "to_audit": len(audit_tasks),
        "skip_existing": bool(args.skip_existing),
    }
    print(
        "__OPENCLAW_AUDIT_QUEUE__ "
        + json.dumps(queue_payload, separators=(",", ":")),
        flush=True,
    )

    if files and with_steps_eligible == 0:
        print(
            "Hint: No workflow JSON has recorded steps (empty \"steps\" arrays). "
            "Open a skipped file and check the top-level \"error\" field — "
            "then re-run export_openclaw_task_workflow_steps.py with a valid Fleet session or HAR.",
            flush=True,
        )
    elif (
        with_steps_eligible > 0
        and len(audit_tasks) == 0
        and args.skip_existing
    ):
        print(
            "Hint: Every task that has steps already has a matching report under reports/. "
            "Uncheck --skip-existing or delete those .md files if you want to re-audit.",
            flush=True,
        )

    if args.list:
        print(f"{'TASK KEY':<52} {'WORLD':<30} {'STEPS':>5}")
        print("─" * 90)
        for t in audit_tasks:
            print(f"{t['task_key']:<52} {t['target_data_key']:<30} {t['num_steps']:>5}")
        print(f"\n{len(audit_tasks)} task(s) in {wf_dir}")
        return

    world_text: Optional[str] = None
    if args.world_text_file:
        wpath = args.world_text_file.resolve()
        if not wpath.is_file():
            sys.exit(f"World text file not found: {wpath}")
        world_text = wpath.read_text(encoding="utf-8")
    else:
        sys.exit("Provide --world-text-file (or use --list / --export)")

    api_key = args.api_key or os.environ.get("OPENROUTER_API_KEY", "")
    if not api_key:
        sys.exit("Set OPENROUTER_API_KEY or pass --api-key")

    gpath = args.guidelines.resolve()
    if not gpath.is_file():
        sys.exit(f"Guidelines not found: {gpath}")
    guidelines = gpath.read_text(encoding="utf-8")

    writer_map: dict = {}
    db_url = os.environ.get("DATABASE_URL", "").strip()
    if db_url and _dsn_is_postgres_writer_lookup(db_url):
        print("Fetching task writers from database...")
        writer_map = fetch_writer_map(db_url)
        print(f"  Found {len(writer_map)} writer record(s).\n")

    world_found = bool(world_text and world_text.strip())
    totals = {"PASS": 0, "CONDITIONAL": 0, "FAIL": 0, "UNKNOWN": 0, "ERROR": 0}

    print(f"Auditing {len(audit_tasks)} task(s)  model={args.model}")
    print(f"Reports → {out_reports}/\n")

    for i, task in enumerate(audit_tasks, 1):
        info = writer_map.get(task["task_key"], {})
        task["writer_email"] = info.get("email", "")
        task["writer_name"] = info.get("name", "")
        task["created_at"] = info.get("created_at", "")
        prefix = f"[{i}/{len(audit_tasks)}] {task['task_key'][:45]:<45} ({task['num_steps']} steps)"
        print(prefix, end="  ", flush=True)
        try:
            report = audit_task(task, guidelines, world_text, api_key, args.model)
            verdict = extract_verdict(report)
            report_path = save_report(task, report, world_found=world_found, reports_dir=out_reports)
            totals[verdict] += 1
            print(f"{verdict}  →  {report_path.name}")
        except Exception as exc:
            totals["ERROR"] += 1
            print(f"ERROR  {exc}")

    print(
        f"\nDone — PASS: {totals['PASS']}  CONDITIONAL: {totals['CONDITIONAL']}  "
        f"FAIL: {totals['FAIL']}  UNKNOWN: {totals['UNKNOWN']}  ERROR: {totals['ERROR']}"
    )


if __name__ == "__main__":
    main()
