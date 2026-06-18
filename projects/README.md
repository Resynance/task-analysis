# `projects/` — logic vs data

This repo is **private**. We **commit** special-project **logic** under `projects/` (Python exporters, Fleet wiring config, writer briefs, folder layout). We **do not commit** runtime **data** exports (task JSON, snapshots, CSV rosters, Slack/sqlite archives, HAR captures, cookies, logs).

Deny rules live in:

- **`.gitignore`** — untracked data stays out of `git add`
- **`tooling/project-data-ignore-patterns.mjs`** — same paths fail `npm run check:push-data` if accidentally tracked

## Track (examples)

| Path | Why |
|------|-----|
| `openclaw/trace-exports/*.py` | Exporter and audit scripts the UI invokes |
| `**/fleet-api-config.json` | Pinned Supabase/Fleet wiring from HAR extract |
| `**/*.md` briefs / notes | Operator docs (no PII) |
| `projects/.gitkeep` | Root placeholder |

## Do not track (examples)

| Path | Why |
|------|-----|
| `**/fleet-tasks/*.json` | Per-user Fleet task exports |
| `**/added-users.json`, `**/qa-added-users.json` | Manually added roster entries (emails, names) |
| `**/removed-users.json`, `**/qa-removed-users.json` | Users hidden from the dashboard (CSV exclusions) |
| `**/user-statuses.json`, `**/qa-user-statuses.json` | Per-user workflow state |
| `**/user-notes.json`, `**/qa-user-notes.json` | Reviewer notes |
| `**/snapshot.json` | Senior review flags cache |
| `**/workflow-steps-by-task/` | OpenClaw workflow JSON |
| `**/reports/`, `**/openclaw-audit-reports/` | Generated audit Markdown |
| `pm/**/task_*/` | PM GPT failure transcripts |
| `**/*.csv` | Email / roster inputs |
| `**/slackdump-archive/` | Slack sqlite + uploads |
| `**/*.har`, `**/.env*`, cookie scratch files | Secrets and session material |

## Related paths (repo root)

| Path | Policy |
|------|--------|
| `prompts/`, `Prompts/` | Ingest datasets — still **data only** (`.gitkeep` tracked) |
| `users/` | `users.json` exports — **data only** (`.gitkeep` tracked) |
| `feedback/**/*.csv` | PII — except `feedback/samples/` |

After changing ignore rules, run `npm run check:push-data` before push.
