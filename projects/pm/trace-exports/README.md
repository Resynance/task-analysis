# PM production tasks + workflow export

Exported workflow JSON under `workflow-steps-by-task/` may contain **absolute machine paths** and task metadata; that directory is **gitignored**—regenerate locally after clone.

Same pipeline as OpenClaw (`projects/openclaw/trace-exports/export_openclaw_production_tasks.py`): list **eval_tasks** from Supabase (PostgREST), write a tasks JSON, then call `export_openclaw_task_workflow_steps.py` to pull **`tool_use_workflow`** from the Fleet portal.

## PM vs OpenClaw in `pmtrace.har`

- **Project / team** in the capture: use your own `portal_project_id` and `team_id` UUIDs from POST bodies to `/dashboard/data/projects/.../targets/...` and `/dashboard/data/tasks/...` (do not commit real ids in forked/public repos—copy from DevTools when needed).
- **Workflow payload**: the browser loads full workflow on **POST** to  
  `https://fleetai.com/dashboard/data/tasks/<task_key>`  
  with body `["<task_key>","<team_id>"]` and a long `next-router-state-tree` + `next-action`.  
  A POST that uses only the **UUID** in the JSON body (e.g. `["32ff0593-…"]`) can return a large RSC payload **without** `tool_use_workflow`. The shared exporter already uses each task’s **`key`** (`task_…`) for the POST path and body first element — keep it that way for PM.

## Setup

1. Copy `pm_portal_defaults.example.json` → `pm_portal_defaults.json` and fill `supabase_url` / `supabase_anon_key` if you are not relying on `--har` + portal cookie for credentials.
2. Obtain a Fleet **Cookie** (same as OpenClaw): DevTools → Network → any authenticated `fleetai.com` request.

## Workflow export from `prompts/pm.json` (recommended for PM)

Use the task list checked into the repo — no Supabase list step required:

```bash
python3 projects/pm/trace-exports/export_pm_workflow_steps.py \
  --portal-cookie-file /path/to/fleet_cookie.txt \
  --derive-fleet-headers \
  --from-har /path/to/pmtrace.har
```

- Defaults **`--tasks-json`** to **`prompts/pm.json`** (repo root).
- Defaults **`--out-dir`** to **`projects/pm/trace-exports/workflow-steps-by-task/`**.
- Override either flag if needed; all other flags pass through to `export_openclaw_task_workflow_steps.py` (`--limit`, `--keys`, `--delay-seconds`, etc.).

## Full production list + workflow (delegates to OpenClaw exporter)

From the repo root:

```bash
python3 projects/pm/trace-exports/export_pm_production_tasks.py \
  --fetch-api \
  --har /path/to/pmtrace.har \
  --portal-cookie-file /path/to/fleet_cookie.txt \
  --cutoff 2026-01-01 \
  --lifecycle production
```

- Writes **`tasks_created_after_export.json`** and **`workflow-steps-by-task/*.json`** under **`projects/pm/trace-exports/`** (unless you pass `--out-dir` elsewhere).
- Optional: `OPENCLAW_WORKFLOW_FROM_HAR=1` so the chained workflow exporter picks up `next-action` / router tree from your HAR (same as OpenClaw).

Environment variables are the same **`OPENCLAW_*`** names as the upstream script; this folder’s optional **`pm_portal_defaults.json`** only **defaults** them when unset (see `export_pm_production_tasks.py`).

## All production PM tasks

- Prefer **`--lifecycle production`** (or `OPENCLAW_TASK_LIFECYCLE=production`) when you only want production rows.
- Use **`--list-by-team`** if your HAR’s `eval_tasks` URLs only include a subset of `task_project_target_id` values but you need every task on the PM team (same behavior as OpenClaw).
