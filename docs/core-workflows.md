# Core workflows

## Prompt library (`/`)

**Purpose:** Browse and filter imported **prompts** (training task text), tied to a **guideline** (rubric), with optional LLM score and rationale.

**UI:** `app/page.tsx` composes `components/prompt-dashboard.tsx`.

**Behavior:**

- Query params drive sorting, pagination, environment and project filters, guideline multi-select, author search, body search, and optional grouping by user. Parsing helpers live in `lib/prompt-library-page.ts`, `lib/sort-prompts.ts`, `lib/library-pagination.ts`, `lib/guideline-query.ts`, `lib/task-environment.ts`, `lib/task-project.ts`, `lib/task-lifecycle-filter.ts`, `lib/explore/filter-by-user.ts`, `lib/prompt-body-search.ts`.
- **Guideline scope** — some imports are tagged as “dataset” tasks; `lib/guideline-scope.ts` hides or scopes certain guidelines in the toolbar so operators do not score the wrong corpus.

**Per-prompt actions:** Single-row analyze and “clarify” Q&A live under `app/api/prompts/[id]/analyze`, `app/api/prompts/[id]/clarify`, with logic in `lib/analyze-prompt.ts` and `lib/prompt-analysis-clarify.ts` / `lib/prompt-analysis-clarification.ts`.

## Feedback (`/feedback`)

**Purpose:** Review imported **feedback** rows (often paired with tasks), apply the same style of LLM scoring where configured, and navigate by project/environment like prompts.

**UI:** `app/feedback/page.tsx`, dashboard components under `components/feedback-dashboard.tsx` (and related).

**API:** Batch and single analyze routes under `app/api/feedback/`. Scoring logic: `lib/analyze-feedback.ts`.

**QA outcome signals:** Approved vs rejected heuristics from CSV `extra` fields are centralized in `lib/feedback-qa-outcome.ts`.

## Users (`/users`, `/users/[userKey]`)

**Purpose:** Aggregate prompts and feedback by a **stable author key** derived from import metadata (`id:…`, `email:…`, `name:…`).

**Logic:** `lib/users-directory.ts`, `lib/users-lookup.ts`, `lib/explore/creator-from-extra.ts`.

**User detail:** Per-user coaching generation and display — `app/users/[userKey]/page.tsx`, `components/user-coaching-panel.tsx`, `lib/user-coaching-analysis.ts`, API under `app/api/users/coaching/`.

## Mentorship (`/mentorship`)

**Purpose:** Define **pods** (groups) with mentor/mentee membership for organizational tracking; metrics views per pod.

**Data:** `MentorshipPod`, `PodMembership` in `prisma/schema.prisma`. Server actions: `app/mentorship/actions.ts`.

**Slack member export:** From a [slackdump](https://github.com/rusq/slackdump) SQLite archive, export members of channels whose names contain `mentoring`:

```bash
npm run mentorship:slack-members
# or refresh from Slack first, then export:
npm run mentorship:slack-members -- --fetch
```

Output defaults to `mentorship/mentoring_channel_members.csv` (columns: channel id/name, user id, Slack username, real name, email). Set `SLACKDUMP_SQLITE_PATH` or pass `--sqlite` to a `slackdump.sqlite` file; otherwise the script uses the newest `~/slackdump_*/slackdump.sqlite` or `../slackdump-explorer/.env.local`.

**Important:** older `~/slackdump_*` archives often store only a subset of channel members. Use `--fetch` so slackdump calls Slack with `-channel-users` and writes a fresh `mentorship/slackdump-archive/slackdump.sqlite` before exporting. Without this, pod counts can be far below Slack (e.g. 14 vs 44).

```bash
npm run mentorship:slack-members -- --fetch
npm run mentorship:import-pods
```

**Import pods from CSV:**

```bash
npm run mentorship:import-pods
npm run mentorship:import-pods -- --dry-run
npm run mentorship:import-pods -- --replace   # wipe existing pods first
```

Creates one `MentorshipPod` per Slack channel (pod name = channel name). Members are linked via `id:`, `email:`, or `name:` keys (matched against `/users` when possible).

**Mentor roles** are defined by `mentorship/pod_mentors.csv` (columns `Name`, `Email`, `Pod`). Apply with:

```bash
npm run mentorship:sync-pod-mentors
```

This promotes listed emails to **MENTOR** per pod and demotes any other mentor in that pod to **MENTEE**. Slack import and roster sync also run this file after membership updates. Initial Slack import still guesses mentors from channel messages for dry-run previews; `pod_mentors.csv` wins on apply.

**Multi-pod staff:** people in more than one mentoring Slack channel (e.g. ops leads) are **not** added to a pod unless they are named as a mentor in that channel's messages. Single-pod members are always imported. Pass `--include-multi-pod-staff` to import every channel member.

**Roster spreadsheet sync:** Cross-reference a CSV with columns `Join Date`, `Pod Number`, `Name`, `Email` against pod memberships and `users/users_with_join_dates.json`:

```bash
npm run mentorship:sync-spreadsheet -- --csv "/path/to/roster.csv"
npm run mentorship:sync-spreadsheet -- --csv roster.csv --apply
```

Adds missing mentees when the sheet has an explicit pod number (1–7). Pod **names** in the database are short slugs (`wolfpack`, `timelords`); spreadsheet and slackdump still use full Slack channel names in CSV. Rows with no pod in the sheet keep their slackdump channel pod(s) from `mentoring/mentoring_channel_members.csv` (memberships are never removed). Duplicate emails merge without dropping a pod from any row. Updates `date_joined` when the sheet has a parseable date (M/D/YY); cohort markers (single-digit join values) do not change dates. Emails missing from the Fleet export get `spreadsheet_stub` placeholders until the next `fetch-fleet-users.py` run. With `--apply`, also runs `mentorship:sync-pod-mentors` from `mentorship/pod_mentors.csv`.

**Per-pod Slack roster sync:** Align one pod’s membership to its Slack channel CSV (then apply mentors from `pod_mentors.csv`):

```bash
npm run mentorship:sync-pod-roster -- --pod wolfpack
```

Use `--heuristic` for the older cross-pod / `fleet-team` rules. After import, drag-and-drop between mentor/mentee columns on each pod page to fix edge cases.

One-time rename after upgrading from full Slack channel pod names: `npm run mentorship:migrate-pod-names`.

**Slack engagement (pod page + PDF):** Each pod detail page reads `mentorship/slackdump-archive/slackdump.sqlite` when present (preferred over `slackdump-explorer/.env.local` and `~/slackdump_*`). Shows weekly message volume, active member % (7d / 30d), mentor reply rate, and archive freshness (“data through …”). The **Export PDF report** includes the same Slack block (weekly chart and summary stats). If metrics look empty for recent days, run `npm run mentorship:slack-members -- --fetch` — an old global archive will not include today’s posts. Channel lookup matches full Slack channel names, `(C…)` ids in the pod description (anywhere in the text), and short pod names such as `Timelords` → `ext-fleet-mentoring-3-timelords` (`lib/mentorship-slack-channel.ts`). Cross-pod Slack leaderboards resolve Slack user ids to display names via the slackdump `S_USER` table (and Fleet email when available).

**Coaching insights (pod page, not PDF):** Manual LLM run for mentors — form submit via `generatePodCoachingAction` in `app/mentorship/actions.ts` (`components/mentorship-pod-coaching-panel.tsx`, `lib/mentorship-pod-coaching-run.ts`). Uses pod mentee metrics (all-time + 30d), lifecycle, QA feedback samples, and Slack engagement. Saved in `MentorshipPodCoachingInsight`. Errors return as `?coachingError=` on the pod URL. Excluded from the pod PDF export.

**Cross-pod analysis (main Mentorship page):** Manual fleet-wide LLM run via `generateCrossPodAnalysisAction` (`components/mentorship-cross-pod-panel.tsx`, `lib/mentorship-cross-pod-run.ts`). Aggregates every pod’s mentee metrics, Slack engagement (including per-channel message leaders), and saved per-pod coaching — **auto-generating missing pod coaching** when a pod has mentee activity but no saved report. Saved in `MentorshipCrossPodAnalysis` (`id: latest`). Errors return as `?crossPodError=` on `/mentorship`. Can take several minutes when many pods need fresh coaching.

## Flags (`/flags`)

**Purpose:** Operator-facing **flags** derived from prompt `extra` / policy helpers (`lib/user-flags.ts`, `components/flags-dashboard.tsx`). Used to surface rows that need attention without changing core list filters.

## Guidelines (`/guidelines`)

**Purpose:** CRUD-style management of rubric text stored in `Guideline` (see configuration doc for edit paths).

## Related API (batch jobs)

- **Analyze pending prompts:** `app/api/prompts/analyze-pending/route.ts` — streams events typed in `lib/batch-analyze-stream.ts`.
- **Analyze pending feedback:** `app/api/feedback/analyze-pending/route.ts` — same stream shape for feedback rows.
