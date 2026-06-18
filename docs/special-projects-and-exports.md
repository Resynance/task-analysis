# Special projects & exports

Display titles for this area are configurable via **`NEXT_PUBLIC_*`** environment variables (see `lib/special-project-labels.ts` and `.env.example`). **On-disk folder roots** for the same flows are configurable via **`TASK_ANALYSIS_*`** (see `lib/repo-paths.ts`). Defaults match this repo’s layout; HTTP routes such as `/special-projects/openclaw` stay fixed.

**Local `projects/`:** Scripts and Fleet wiring config are **tracked**; runtime exports are **gitignored**. See **[Configuration & data → projects layout](./configuration-and-data.md#projects-layout-private-repo)** and **`projects/README.md`**.

**Special projects** are long-running or disk-backed workflows that sit beside the core SQLite library. Entry hub: `app/special-projects/page.tsx`, routes under `app/special-projects/*`, APIs under `app/api/special-projects/`.

## Trace export integration (`/special-projects/openclaw`)

**Purpose:** Operator UI to run Python exporters **from** `projects/openclaw/trace-exports/` on your machine (task lists, workflow steps), stream logs to the browser, and optionally run workflow **audit** scripts that write Markdown under `reports/` (export output — gitignored).

**Paths:** `lib/openclaw-trace-exports.ts` centralizes repo-relative directories. Stream types: `lib/openclaw-export-stream.ts`, `lib/openclaw-analysis-stream.ts`. Audit file I/O: `lib/openclaw-audit-report-read.ts`.

**Workflow audit narrative (`reports/task_*.md`):** Each report is produced by your local **`audit_trace_workflow_steps.py`** (next to the exporters under `trace-exports/`) from the task workflow JSON plus an LLM pass. Each step is sent as an **invocation line** plus **`resolved_result_text`** when the exporter dereferenced Flight `$NN` refs (email bodies, file text, bash JSON). The auditor uses that resolved output as **primary evidence** for coverage and content; **Attempted-read** / **Attempted-write** apply only when resolved output is empty or ref-only.

**Export fidelity:** `export_openclaw_task_workflow_steps.py` resolves tool results like `$29` against the same **hex** Flight row ids as the RSC stream (`$20`–`$29` are not decimal). Re-export workflow JSON after updating that script if steps still show only `$NN` or wrong HTML shell text in `resolved_result_text`.

**Path / ordering caveats:** The model can still err when paths differ slightly (`./` vs absolute). **Ground truth** for “was the command run?” is `parameters_json` + tool name + status; output text is supplementary when present.

**This app** only **parses** saved `task_*.md` (e.g. `## Verdict`) via `lib/openclaw-audit-report-read.ts`; it does not re-score traces.

**Saved worlds:** `OpenclawWorld` in Prisma stores named persona/world text or JSON manifests (`bodyFormat`: `text` | `json`) for audits and pre-check (`prisma/schema.prisma`). The Worlds panel can load a redacted example manifest from `public/examples/openclaw/cindy-shen-openclaw-manifest.external-redacted.json` (`filesystem-generation-openclaw/v1`).

**Do not commit** large secrets, HAR files, or private exports; see [Configuration & data](./configuration-and-data.md) and `npm run check:push-data` (`tooling/check-push-data.mjs`).

### Writer draft pre-check (`/special-projects/openclaw/writer-precheck`)

**Purpose:** Upload a **CSV** of draft prompts (and optional rubric/notes/ids). For each row, the app scores the prompt against a selected **guideline**, optionally with **user story** context from a saved world or pasted text. Results stream as **NDJSON**; the client can export CSV or print HTML to PDF.

**Code:** `app/api/special-projects/openclaw/writer-precheck/route.ts`, `components/openclaw-writer-precheck-panel.tsx`, `lib/openclaw-writer-precheck-csv.ts`, `lib/openclaw-writer-precheck-pdf.ts`, `lib/openclaw-writer-precheck-prior-audit.ts`, shared scoring in `lib/analyze-prompt.ts`.

**Prior workflow audit column:** When matching `task_*.md` audit files exist on disk (by task id or prompt prefix), the API attaches a short prior verdict — see comments in `lib/openclaw-writer-precheck-prior-audit.ts` for matching limits (prefix length, etc.).

## PM GPT failure analysis (`/special-projects/pmgpt-failure-analysis`)

**Purpose:** Build per-task (and overview) **Markdown reports** from run transcripts stored under `projects/pm/gpt-failure analysis/` — structured LLM narrative with deterministic fact extraction where implemented.

**Code:** `lib/pmgpt-failure-analysis.ts`, `lib/pmgpt-transcript-facts.ts`, APIs under `app/api/special-projects/pmgpt-failure-analysis/`, UI `components/pmgpt-failure-analysis-panel.tsx`.

**Note:** Report templates and system prompts are long-lived **product logic** in code; edit them deliberately and keep examples synthetic when adjusting copy for a public fork.

## Weekly Slack summary (`/special-projects/weekly-slack-summary`)

**Purpose:** Manually generate an LLM digest of the **past 7 days** of human Slack messages in Fleet designer channels, one summary per channel.

**Channels (fixed list):** `ext-fleet-task-designers`, `ext-fleet-task-designers-qa`, `ext-fleet-task-designers-core`, `ext-fleet-task-designers-senior-core`, `ext-fleet-task-designers-p0s`, `ext-fleet-project-computer-use`.

**Data source:** [slackdump](https://github.com/rusq/slackdump) SQLite archive — same tooling as mentorship (`lib/slackdump-mentoring-export.ts`, `lib/mentorship-slack-engagement.ts`). **`slackdump archive`** uses **`-api-config config/slackdump-api-limits.toml`** (Slack **tier base rates**, `boost=0` on tiers 2–4 — avoids slackdump’s default tier_3 +120 boost that triggers 429s). `list channels` does not take that flag on slackdump 4.x. Refresh runs **one archive per channel** with **`-files=false`** (message text only). Expect **10–20+ minutes** on busy channels; prefer prefetching from a terminal, then run the summary without “Refresh from Slack first”:

```bash
npm run weekly-slack-summary:fetch
```

Archive default: `weekly-slack-summary/slackdump-archive/slackdump.sqlite` (falls back to `mentorship/slackdump-archive`, `SLACKDUMP_SQLITE_PATH`, or newest `~/slackdump_*`).

**Code:** `lib/weekly-slack-summary-*.ts`, `app/api/special-projects/weekly-slack-summary/run/route.ts`, `components/weekly-slack-summary-panel.tsx`. Runs are stored in `WeeklySlackSummaryRun` (Prisma).

**Requirements:** LLM configured under **Configuration → LLM**; `slackdump` on `PATH` (or `SLACKDUMP_BIN`) when using “Refresh from Slack first”. Optional: `SLACKDUMP_API_CONFIG` (path to TOML, or `none` to use slackdump defaults), `SLACKDUMP_INTER_CHANNEL_PAUSE_MS` between channel archives. Weekly archive **does not** use `-channel-users` (avoids hard failures when deleted users appear in history); set `SLACKDUMP_WEEKLY_CHANNEL_USERS=1` to opt in.

## Recent onboard task quality (`/special-projects/recent-onboards`)

**Purpose:** Review recent onboard task authorship and prompt quality from a local CSV of emails. The CSV defaults to `projects/recent-onboards/onboards.csv` (gitignored — data only).

**Data flow:** The page parses the email CSV, maps emails to imported user ids from `users/users.json`, then matches authored prompts via `Prompt.extra.created_by`. It summarizes authored task volume, scored / pending counts, quality tiers, poor-rate, project spread, environment spread, and unmatched emails.

**Code:** `app/special-projects/recent-onboards/page.tsx`, analysis in `lib/recent-onboards-analysis.ts`, path resolution in `lib/repo-paths.ts`, and email/id lookup in `lib/users-lookup.ts`.

## Writer Quality and Analysis (`/special-projects/writer-quality-analysis`)

**Purpose:** Parse **#writer-quality-alerts** Slack messages from the past **7 days** to list flagged writers, match them to `users/users.json`, and show each writer’s imported tasks from the same window.

**Archive:** `npm run writer-quality-analysis:fetch` writes `writer-quality-analysis/slackdump-archive/slackdump.sqlite` (or use **Refresh Slack archive** in the UI). Falls back to `SLACKDUMP_SQLITE_PATH` / mentorship archive when the dedicated file is missing.

**Code:** `lib/writer-quality-analysis*.ts`, `app/api/special-projects/writer-quality-analysis/refresh/route.ts`, `components/writer-quality-analysis-panel.tsx`.

**User profiles:** When a writer appears in the past-7-day flags, `/users/[userKey]` shows a **Writer quality alerts** panel (`components/user-writer-quality-flags-panel.tsx`, `lib/writer-quality-analysis-user.ts`) with Slack excerpts and a link back to this project.

## Senior Review Flags (`/special-projects/senior-review-flags`)

**Purpose:** Browse Fleet senior-review **QA task flags** (pending / confirmed / dismissed) from a local snapshot, refresh live with a session cookie, and import individual flagged authors into Offboarding Review.

**Data retrieval:** Documented in **[Data retrieval options → Snapshot + refresh](./data-retrieval-options.md#snapshot--refresh-pattern)** and **[Senior Review Flags → Offboarding import](./data-retrieval-options.md#senior-review-flags--offboarding-import)**.

**On disk:** `fleet-api-config.json` (wiring, tracked) · `snapshot.json`, `fleet-tasks/` (exports, gitignored).

**Code:** `lib/senior-review-flags*.ts`, `lib/fleet-task-flags-api.ts`, `components/senior-review-flags-dashboard.tsx`, APIs under `app/api/special-projects/senior-review-flags/`.

## Offboarding Review (`/special-projects/offboarding-review`)

**Purpose:** Track flagged workers from a local CSV, run authenticity/similarity checks against imported prompts, fetch Fleet tasks and expert stats with a cookie, and manage workflow status (pending / monitoring / cleared).

**Data retrieval:** CSV + `added-users.json` + local results JSON + optional Fleet live calls — see **[Data retrieval options → Offboarding Review](./data-retrieval-options.md#offboarding-review)**, **[Get My Tasks](./data-retrieval-options.md#offboarding-get-my-tasks-fetch-tasks)**, and **[Get My Feedback](./data-retrieval-options.md#get-my-feedback-fetch-feedback)**.

**On disk:** `projects/offboarding-review/flagged-workers.csv`, `added-users.json`, `fleet-api-config.json`, `fleet-tasks/`, results snapshots.

**Roster compare (CSV export):** Export the Google Sheet as CSV, upload on the task-writers dashboard (**Compare sheet export**), and review missing users, dashboard-only users, and field diffs vs the live roster (CSV + manual adds + saved statuses). **Only on dashboard** rows can be copied or downloaded as CSV for pasting into the sheet. Optional **Apply merge** writes changes to `flagged-workers.csv` / `user-statuses.json`. CLI: `npm run offboarding:compare-roster -- --csv export.csv`; write only-on-dashboard rows: `--out-only-on-dashboard path.csv`; apply: `npm run offboarding:sync-roster -- --csv export.csv --apply`.

**Generate all reports:** Server-side **investigate run** orchestrator (`POST /api/special-projects/offboarding-review/investigate`) chains authenticity → similarity → templating, then conditional feedback-follow-through and high-rejection steps from roster flag notes. Progress is persisted under `projects/offboarding-review/investigate-runs/`; poll with `GET ?runId=`. Interrupted `running` runs resume via `POST /api/special-projects/offboarding-review/investigate/resume` (all active runs, or one `runId`); the dashboard calls this on load and re-attaches step progress polling.

**Code:** `lib/offboarding-review*.ts`, `lib/offboarding-review-investigate-run.ts`, `lib/offboarding-review-roster-sync.ts`, `components/offboarding-review-dashboard.tsx`, APIs under `app/api/special-projects/offboarding-review/`.

## Task vs user story alignment (`/special-projects/task-user-story-alignment`)

Compare production task prompts to their user-story scenario text for a selected project across all environments. Results include a per-environment breakdown. User stories resolve from `extra.user_story` or `scenarios/<env>.json`. Heuristic keyword coverage flags likely mismatches; optional LLM review labels alignment as strong, partial, weak, or contradicts.

**Code:** `lib/task-user-story-alignment.ts`, `lib/resolve-prompt-user-story.ts`, `app/api/special-projects/task-user-story-alignment/run/route.ts`, `components/task-user-story-alignment-panel.tsx`.
