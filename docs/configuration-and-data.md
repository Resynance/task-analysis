# Configuration & data

## Environment variables

Names and defaults are listed in **`.env.example`** at the repo root. Runtime resolution is implemented in `lib/env.ts` (database URL, default LLM provider, OpenRouter vs **hosted OpenAI-compatible** vs LM Studio URLs/models/keys). Optional OpenRouter attribution headers for provider dashboards are read via `LlmSettings` / `lib/llm-config.ts`.

### OpenRouter usage audit

Each successful in-app **OpenRouter** chat completion (via `chatCompletionCreateAudited` in **`lib/llm.ts`**) appends one row to **`OpenRouterApiAuditLog`** in SQLite: time, caller **`source`** label, model id, token counts, and **`usage.cost`** in USD when OpenRouter includes it on the response. Review and paginate under **`/configuration/openrouter-audit`**. **LM Studio** completions are not logged.

### Special projects display names (public vs internal branding)

User-visible titles for `/special-projects` and related pages are resolved in **`lib/special-project-labels.ts`**. Defaults are **neutral** (for example “Tools & exports”, “Trace exports”, “Transcript failure reports”). To restore internal-style names locally, set the **`NEXT_PUBLIC_*`** variables documented in `.env.example` and restart the dev server (or rebuild for production). HTTP routes (for example `/special-projects/openclaw`) are **not** renamed by these variables—only labels change.

### Special projects directory layout

On-disk roots for trace exports and PM / transcript failure analysis are resolved in **`lib/repo-paths.ts`**. Optional environment variables:

- **`TASK_ANALYSIS_TRACE_EXPORTS_DIR`** — repo-relative directory containing trace scripts, `workflow-steps-by-task/`, `reports/`, etc. Default: `projects/openclaw/trace-exports`.
- **`TASK_ANALYSIS_PM_FAILURE_DIR`** — repo-relative root for `task_*` transcript folders and `reports/`. Default: `projects/pm/gpt-failure analysis`.
- **`TASK_ANALYSIS_RECENT_ONBOARDS_CSV`** — repo-relative CSV file containing recent onboard emails. Default: `projects/recent-onboards/onboards.csv`.
- **`TASK_ANALYSIS_USER_TASK_AUTHENTICITY_JSON`** — legacy (unused). User task authenticity now reads from the **`Prompt`** table in SQLite.

Use forward slashes; `..` and absolute paths are rejected (falls back to defaults). **`npm run check:push-data`** loads `TASK_ANALYSIS_*` from `.env` when present so custom trees are deny-listed the same way as the built-in paths.

**Never commit:** `.env`, API keys, JWTs, or HAR captures. Use local env files ignored by git (see `.gitignore`).

#### `projects/` layout (private repo)

This repository is **private**. Under **`projects/`** we **track logic** (Python exporters, `fleet-api-config.json`, briefs, README) and **exclude data** (exports, snapshots, CSV rosters, archives, HAR, cookies). See **`projects/README.md`** and **`tooling/project-data-ignore-patterns.mjs`**.

Disk-backed UIs join paths from the repo root (`process.cwd()`). **Data** directories may be empty on a fresh clone until you run an export or refresh; **scripts and config** should come from git when committed.

#### Special project folders

Use the **defaults** below unless you override with **`TASK_ANALYSIS_*`**. Script basenames match **`lib/openclaw-trace-exports.ts`**.

1. **OpenClaw trace exports** (`/special-projects/openclaw`) — default root **`projects/openclaw/trace-exports/`**
   - **Tracked:** Python scripts the UI invokes — **`export_openclaw_production_tasks.py`**, **`export_openclaw_task_workflow_steps.py`**, **`audit_trace_workflow_steps.py`**, etc.
   - **Data (gitignored):** **`workflow-steps-by-task/`**, **`reports/`**, task list JSON, logs, cookie/env scratch.
   - Optional: **`openclaw_portal_defaults.json`** next to the scripts (keep secrets in `.env.local` only — gitignored under `projects/`).
   - Task exports default to **all lifecycle states** (`any`).

2. **PM GPT failure analysis** (`/special-projects/pmgpt-failure-analysis`) — default root **`projects/pm/gpt-failure analysis/`**
   - **Data (gitignored):** **`task_<id>/`** transcript folders, **`reports/`** output.

3. **Recent onboard task quality** (`/special-projects/recent-onboards`) — default CSV **`projects/recent-onboards/onboards.csv`**
   - **Data (gitignored):** any **`*.csv`** under `projects/`.
   - Maps emails through **`users/users.json`** (also gitignored) to imported user ids.

4. **Offboarding / senior review flags** — **Tracked:** `fleet-api-config.json` wiring. **Data (gitignored):** `fleet-tasks/`, `snapshot.json`, dashboard state JSON, slackdump archives.

You may add other subtrees under `projects/`; follow the same **logic vs data** split. If you point **`TASK_ANALYSIS_*`** outside `projects/`, add matching data-only ignore rules.

## App settings (SQLite)

The `LlmSettings` model (`id = "default"`) stores UI-editable LLM overrides. Resolution order is documented in `lib/llm-config.ts`.

## Guidelines

Manage rubric text in the Configuration area (`/configuration/guidelines`, implementation under `app/configuration/guidelines/`). Prompts reference `guidelineId` with `onDelete: Restrict` — delete or reassign prompts before removing a guideline.

## Data ingest

**UI:** `/configuration/ingest-data` (`app/configuration/ingest-data/page.tsx`).

**Project mass import:** `/configuration/project-mass-import` (`app/configuration/project-mass-import/page.tsx`) — import tasks, **user stories**, and QA feedback for a single prompt **project** (all evaluation environments) within a rolling **7 / 14 / 30 day** window. Disk import filters prompt exports and every `feedback/<project>/<env>.csv` for that project by `created_at`. Fleet import discovers authors from recent tasks in that project, then bulk-ingests missing tasks and feedback across environments. A follow-up pass stores `extra.user_story` on each task from Fleet scenario embeds, CSV/JSON `user_story` columns, `scenarios/<env>.json`, or Fleet lookup by task id (`lib/configuration-project-mass-import.ts`, `lib/project-mass-import-user-stories.ts`, API `app/api/configuration/project-mass-import/route.ts`). Requires `npm run fleet:login` when Fleet import is enabled.

**API:** `app/api/prompts/ingest/route.ts` and related import paths; parsers in `lib/dataset/import-prompts-json.ts`, `lib/dataset/import-feedback-csv.ts`, `lib/dataset/prompts-json.ts`, `lib/dataset/prompts-csv.ts`, `lib/dataset/feedback-csv.ts`, `lib/dataset/csv-rfc4180.ts`.

Imports populate `sourceId`, `sourceKey`, `projectKey`, `envKey`, and structured `extra` used across filters and flags.

## LLM status UI

Header badges (`components/llm-status-badge.tsx`, `components/openrouter-credits-badge.tsx`) reflect configuration and optional OpenRouter credits refresh (`lib/openrouter-credits*.ts`).

## Repository hygiene (private)

- **`projects/`** — Commit **logic** (scripts, `fleet-api-config.json`, docs). **Do not commit data** — see **`projects/README.md`**. `npm run check:push-data` enforces the same deny patterns as `.gitignore`.
- **`prompts/`**, **`Prompts/`**, **`users/*.json`** — still **data only** (`.gitkeep` may be tracked).
- **Never commit:** `.env`, cookies, JWTs, HAR files, sqlite archives, CSV rosters with PII.
- **`npm run check:push-data`** — fails on tracked data paths, secrets, and build artifacts. Custom **`TASK_ANALYSIS_*`** roots from `.env` are deny-listed when set outside `projects/`.
- If you set **`TASK_ANALYSIS_TRACE_EXPORTS_DIR`** or **`TASK_ANALYSIS_PM_FAILURE_DIR`** outside `projects/`, add matching data-only `.gitignore` rules for those trees.

## Prisma

```bash
npx prisma generate
npx prisma db push
```

Seeding (if used): `package.json` `db:seed` and `prisma/` seed configuration.
