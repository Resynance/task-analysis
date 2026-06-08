# Data retrieval options

This document describes **how this app gets data** — local files, live Fleet calls, and HAR bootstrapping — and when to use each path. It is the reference for dashboards that offer “load from disk” vs “refresh with cookie” vs “import from another workflow.”

For env var names and `projects/` layout, see [Configuration & data](./configuration-and-data.md). For feature-specific UI behavior, see [Special projects & exports](./special-projects-and-exports.md) and [Core workflows](./core-workflows.md).

---

## Overview

Most workflows combine **one or more** of these layers:

| Layer | What it holds | Typical use |
|-------|----------------|-------------|
| **Repo JSON / CSV under `projects/` or `users/`** | Fleet snapshots, fleet-api-config, user rosters, offboarding lists | Gitignored local exports; seed + refresh pattern |
| **Live Fleet (browser session)** | Current task flags, eval tasks, expert stats, Supabase-backed lists | Operator pastes a fresh `Cookie` header from DevTools |
| **HAR capture (one-time bootstrap)** | Supabase REST base, anon key, team IDs, Next.js server-action ids | Extract into `fleet-api-config.json`; cookies are **not** stored in HAR exports used by the app |

**Design principle:** Pin **stable** Fleet wiring (URLs, team ids, Supabase anon key, action ids) in config files derived from a HAR. Only the **session cookie** (or extracted JWT) changes at runtime when an operator refreshes live data.

---

## Fleet authentication

Implementation: `lib/fleet-session-auth.ts`.

### Session cookie (primary UI pattern)

Operators copy the full **`Cookie` header** from DevTools while logged into `fleetai.com`. The app sends it on:

- Fleet JSON routes (e.g. `GET /api/task-flags`)
- Next.js RSC / server-action POSTs (e.g. expert profile stats)
- Supabase REST (after JWT extraction)

Cookie is stored in **browser `sessionStorage`** per dashboard (e.g. `senior-review-flags-fleet-cookie`, `offboarding-review-fleet-cookie`), not in the repo.

### Supabase JWT from cookie

For Supabase REST calls, `resolveFleetAccessToken()` parses `sb-<ref>-auth-token` (and related) cookies into a JWT. Expired tokens throw a clear error asking for a fresh cookie.

Optional fallbacks (non-UI paths):

- `FLEETAI_COOKIE` env
- `SUPABASE_ACCESS_TOKEN` env

### When live fetch fails

- **401 / 403** — cookie expired or wrong account; paste a new cookie.
- **503 / “not configured”** — missing `fleet-api-config.json` or required action id; re-run HAR extract script for that workflow.

---

## HAR → pinned config (bootstrap)

Implementation: `lib/fleet-supabase-config.ts`, `lib/offboarding-fleet-api-config.ts`, `lib/senior-review-flags-config.ts`, `tooling/extract-offboarding-fleet-config.ts`.

**Steps:**

1. Record a browser session on the relevant Fleet page (senior review, expert profile, team list, etc.) as a `.har` file.
2. Run the appropriate extract script or one-off parser to write **`fleet-api-config.json`** under `projects/<workflow>/`.
3. Commit **extract tooling** in git; keep HAR captures and session cookies out of the repo (see **`projects/README.md`**).

**What HAR gives you (stable):**

| Field | Example use |
|-------|-------------|
| `dashboardOrigin` | `https://fleetai.com` |
| `restBase` + `anonKey` | Supabase PostgREST for eval tasks, sessions |
| `teamId` / `teamIds` | Query filters |
| `expertTaskStatsAction`, `expertRouterStateTreeTemplate`, `xDeploymentId` | Next.js server actions on expert pages |

**What HAR does not reliably give the app:** a long-lived session cookie (often stripped from exports). Operators supply cookies at refresh time.

---

## Snapshot + refresh pattern

Used by **Senior Review Flags** and similar disk-backed dashboards.

### Read path (default page load)

1. Load **`projects/.../snapshot.json`** from disk (`lib/senior-review-flags-store.ts`).
2. Normalize API shape for the UI (`lib/senior-review-flags-shared.ts`).
3. No Fleet network call on initial SSR unless the page also loads cross-dashboard presence (e.g. offboarding user ids from local CSV + `added-users.json`).

### Refresh path (operator action)

1. UI collects cookie from sessionStorage.
2. `POST /api/special-projects/senior-review-flags/refresh` with `{ cookie }`.
3. Server calls live Fleet (`lib/fleet-task-flags-api.ts`):
   - `GET {dashboardOrigin}/api/task-flags?status=pending|confirmed|dismissed&teamIds=...`
   - Headers: `accept: application/json`, `cookie`, `referer: .../dashboard/senior-review`
4. Merges three status buckets, writes **`snapshot.json`**, returns normalized snapshot to the client.

### Seeding a snapshot without live Fleet

Parse a HAR that contains successful `task-flags` responses (including base64-encoded bodies) into `snapshot.json`. Same shape as a live refresh; `source` metadata can record `qafjlags.har` or similar.

**Config for refresh:** `projects/senior-review-flags/fleet-api-config.json` — `dashboardOrigin`, `teamIds[]`. Defaults exist in code if the file is missing.

---

## User identity resolution

Many flows map Fleet people to local rows via **`users/users.json`** (`lib/users-lookup.ts`):

- Structure: `{ "members": [{ "id", "full_name", "email" }] }`
- Updated by prompt ingest (`lib/users-json-sync.ts`) and some Fleet ingest paths
- Display names can merge **`users/users_with_join_dates.json`** when present (`lib/users-with-join-dates-export.ts`)

**Matching rules (typical):**

1. Prefer Fleet **user id** (case-insensitive).
2. Else match **email** (case-insensitive).
3. If no row in `users.json`, UI shows “not in users.json” and server import endpoints return 404.

Offboarding review additionally loads:

- **`projects/offboarding-review/flagged-workers.csv`** (or env override) — seed user list
- **Compare sheet export** — upload CSV in dashboard **Compare sheet export** panel or `npm run offboarding:compare-roster`; optional apply via `npm run offboarding:sync-roster -- --apply`
- **`projects/offboarding-review/added-users.json`** — manually added or imported-from-flags users
- **`projects/offboarding-review/fleet-tasks/*.json`** — cached Fleet task lists per user (with ingest-status annotations when prompts are imported locally)

---

## Fleet live retrieval by mechanism

### A. Fleet first-party JSON API

**Example:** Senior review QA flags.

| Item | Detail |
|------|--------|
| Endpoint | `GET /api/task-flags` |
| Auth | Session cookie only |
| Config | `teamIds`, `dashboardOrigin` |
| Cache | `projects/senior-review-flags/snapshot.json` |

No Supabase JWT required.

### B. Supabase REST (PostgREST)

**Examples:** User eval tasks, pass@k sessions, some project-scoped lists.

| Item | Detail |
|------|--------|
| Base | From `fleet-api-config.json` → `restBase` |
| Auth | JWT from cookie via `resolveFleetAccessToken()` |
| Headers | `apikey` (anon), `Authorization: Bearer <jwt>` |
| Code | `lib/fleet-user-eval-tasks.ts`, `lib/fleet-pass-at-k.ts`, offboarding fetch/ingest |

Offboarding **Get My Tasks** (below) uses the same Supabase mechanism with a lighter row shape; full prompt bodies are fetched only when ingesting missing tasks.

### C. Next.js RSC / server actions

**Example:** Expert profile task stats (`avgCreationTimeSeconds`, etc.).

| Item | Detail |
|------|--------|
| URL | `{dashboardOrigin}/dashboard/data/experts/{userId}` |
| Auth | Cookie + `next-action`, `next-router-state-tree`, sometimes `x-deployment-id` |
| Config | Action id and router tree template from HAR extract |
| Code | `lib/fleet-expert-task-stats-action.ts`, `lib/fleet-expert-task-stats.ts` |

Response is RSC/stream text; parsers scrape JSON chunks or regex fallback fields.

### D. HTML scrape (limited)

**Example:** Graded assessment detail pages (`lib/fleet-graded-assessments.ts`). Some workflows also read pre-exported JSON from disk under `projects/`.

---

## Workflow reference tables

### Senior Review Flags → Offboarding import

| Step | Source | Mechanism |
|------|--------|-----------|
| View flags | `projects/senior-review-flags/snapshot.json` | Disk read; optional refresh via Fleet `/api/task-flags` |
| Refresh | Live Fleet | Cookie POST → rewrite snapshot |
| Show “on offboarding” | Offboarding dashboard user set | Server loads CSV + `added-users.json` + `users.json` match on page load |
| Import one author | `POST .../import-offboarding` | `{ creatorId \| email, roleLabel }` → append `added-users.json` with flag notes and `relevantTaskIds` from flagged tasks (task key or id) |
| Import all AI-flagged authors | `POST .../import-offboarding/bulk` | `{ roster?: task_writers, reasons?: [ai_generated], statuses?: [pending] }` → bulk append Writers roster for every task author with pending matching flags |
| Sort rows | Client | Authors already on offboarding sorted to bottom |

### Offboarding Review

| Data | Primary source | Live option |
|------|----------------|-------------|
| User list | CSV + `added-users.json` | Add user search → `users.json` |
| Check results | `projects/offboarding-review/results/*.json` | Run checks API |
| Fleet tasks per user | `projects/offboarding-review/fleet-tasks/*.json` | **Get My Tasks** → [fetch-tasks](#offboarding-get-my-tasks-fetch-tasks) |
| Expert stats | `projects/offboarding-review/expert-task-stats.json` | Refreshed on each successful fetch-tasks (RSC / server action) |
| Recent tasks | Supabase + config | Cookie in Recent Tasks modal |

---

## Offboarding: Get My Tasks (fetch-tasks)

Per-user flow to list **all eval tasks** an expert created in Fleet, compare them to the local prompt library, cache the result on disk, and refresh expert profile stats. This is the main Supabase retrieval path in offboarding review.

**UI:** **Get My Tasks** on each dashboard row (Actions → Fleet). One click retrieves production tasks from Fleet, ingests them, refreshes expert stats, then runs **Generate all reports**. Requires a **matched Fleet `userId`** (from CSV email → `users.json` or manual add).

**Cookie:** Full `Cookie` header from DevTools while logged into `fleetai.com`. Stored in browser `sessionStorage` under `offboarding-review-fleet-cookie` (`lib/offboarding-review-fleet-cookie.ts`).

### Prerequisites

| Requirement | Location |
|-------------|----------|
| Pinned Supabase + team wiring | `projects/offboarding-review/fleet-api-config.json` |
| Bootstrap | HAR extract via `npm run offboarding:extract-fleet-config -- /path/to/fleet.har` (`lib/offboarding-fleet-api-config.ts`) |
| Valid session | Operator cookie (JWT inside `sb-*-auth-token` must not be expired) |

Config fields used at fetch time: `restBase`, `anonKey`, `teamId`, `supabaseRef`, `dashboardOrigin`. Optional HAR-derived fields (`expertTaskStatsAction`, `expertRouterStateTreeTemplate`, `xDeploymentId`) are used for the expert-stats sidecar, not for the task list itself.

### API

**Route:** `POST /api/special-projects/offboarding-review/fetch-tasks`  
**Code:** `app/api/special-projects/offboarding-review/fetch-tasks/route.ts` → `lib/offboarding-review-fleet-tasks.ts`

**Request body:**

```json
{
  "cookie": "<full Cookie header>",
  "userId": "<Fleet user uuid>",
  "displayName": "optional",
  "email": "optional"
}
```

**Response (success):** task counts, full task array with ingest flags, `savedPath`, `fleetExpertUrl`, and optionally `expertTaskStats` / `expertTaskStatsError`.

### Server pipeline

1. **Load config** — `loadOffboardingFleetApiConfig()`; throws 503 if `fleet-api-config.json` is missing.
2. **Resolve JWT** — `resolveFleetAccessToken({ cookie, supabaseRef, cookieOnly: true })` (`lib/fleet-session-auth.ts`). UI path does not fall back to env cookies.
3. **Paginate Supabase** — `fetchAllEvalTasksForUser()` (`lib/fleet-user-eval-tasks.ts`):
   - `GET {restBase}/eval_tasks?select=…&created_by=eq.{userId}&order=created_at.desc&limit=1000&offset=…`
   - Repeats until a page returns fewer than 1000 rows.
   - **No `team_id` filter** — writers may have tasks across teams (e.g. Long Horizon and BI).
4. **Annotate ingest status** — each row is matched against imported prompts (`lib/offboarding-fleet-task-ingest.ts`):
   - **Ingested** if Fleet task `id` matches a local `Prompt.sourceId`, or task `key` matches `Prompt.sourceKey`.
   - Otherwise **missing** (`ingestStatus: "missing"`, `localPromptId: null`).
5. **Write cache** — `projects/offboarding-review/fleet-tasks/{userId}.json` (user id sanitized to `[a-z0-9-]`). Override directory with `TASK_ANALYSIS_OFFBOARDING_FLEET_TASKS_DIR`.
6. **Expert stats (best effort)** — same request also calls `refreshOffboardingExpertTaskStatsForUser()` (mechanism C above). Results merge into `projects/offboarding-review/expert-task-stats.json` (`lib/offboarding-review-expert-task-stats-store.ts`). Failures are returned as `expertTaskStatsError` without failing the task fetch.

### Supabase row shape (Get My Tasks)

Lighter select than ingest — metadata only, **no prompt body**:

- Task: `id`, `key`, `task_lifecycle_status`, `created_at`, `task_project_target_id`
- Current version embed: `env_key` (via `eval_task_versions!eval_tasks_current_version_fk`)
- Project: `task_project_targets` → `task_projects(name, project_key)`

Flattened fields on each cached task: `id`, `key`, `task_lifecycle_status`, `created_at`, `env_key`, `project_name`, `project_key`, plus `ingestStatus` and `localPromptId`.

### On-disk cache file

```json
{
  "userId": "…",
  "displayName": "…",
  "email": "…",
  "fetchedAtIso": "…",
  "teamId": "…",
  "taskCount": 42,
  "ingestedCount": 38,
  "missingCount": 4,
  "tasks": [ … ]
}
```

**Read without refetch:** `loadOffboardingFleetTasksFile(userId)` returns the last saved file for PDF/export paths that reuse cached Fleet rows.

### Modal behavior after fetch

- Summary: total tasks, ingested vs missing counts.
- **Production missing** count — missing tasks whose lifecycle is production (ingestable via **Ingest missing**, a separate Supabase path that uses `USER_TASK_INGEST_SELECT` and full prompt text).
- Table: first **100** rows; **Download JSON** for the full list.
- **Open in Fleet** — `{dashboardOrigin}/dashboard/data/experts/{userId}`.
- Ingested rows link to `/?prompt={localPromptId}` when a local id exists.

### Related: ingest missing (not the same as Get My Tasks)

**Get My Tasks** only lists and compares. To pull prompt bodies for **production** tasks still marked missing:

- Per user: **Ingest missing** in the same modal → `POST …/ingest-missing-tasks`
- Bulk: dashboard control → `POST …/ingest-all-missing-tasks`

Those routes call `fetchAllEvalTasksForUserIngest()` (full version + prompt), optionally backfill prompts via `fetchBestEvalVersionsByTaskIds`, then upsert into the prompt library and refresh the fleet-tasks cache (`lib/offboarding-ingest-missing-tasks.ts`).

### Common failures

| Symptom | Likely cause |
|---------|----------------|
| 503 / “not configured” | Missing `fleet-api-config.json` — run HAR extract |
| “Session cookie is missing or expired” | Paste a fresh cookie; JWT in `sb-*-auth-token` expired |
| `Supabase GET 401` | Same — invalid or expired bearer token |
| Button disabled | Row has no matched Fleet `userId` |
| Expert stats error only | Task list still succeeds; RSC action id may need re-extract from expert profile HAR |

---

## Offboarding: user-provided QA feedback (profile Activity)

When an expert **reviews** other people's tasks (approvals and rejections), Fleet shows those rows on the expert profile **Activity** tab. Your `feedback.har` trace confirms the underlying Supabase filter:

```http
GET …/eval_task_qa_feedback?select=…&created_by=eq.{userId}&order=created_at.desc
```

This is the **inverse** of **Recent production tasks**, which loads feedback **on** the expert's own tasks via `eval_task_qa_feedback` embedded on `eval_tasks` where `created_by` is the task author.

### Get My Feedback (fetch-feedback)

**UI:** **Get My Feedback** in offboarding Actions → Fleet (`components/offboarding-review-get-feedback-modal.tsx`).

**Route:** `POST /api/special-projects/offboarding-review/fetch-feedback`  
**Code:** `lib/offboarding-review-fleet-feedback.ts` → `lib/fleet-user-provided-feedback.ts`

**Request body:** same cookie + `userId` shape as Get My Tasks.

**Response:** feedback counts (total, approved, rejected, ingested vs missing), full array with ingest flags, `savedPath`, `fleetExpertUrl`.

**On disk:** `projects/offboarding-review/fleet-feedback/{userId}.json` (override with `TASK_ANALYSIS_OFFBOARDING_FLEET_FEEDBACK_DIR`).

Each row is matched to the local `Feedback` table by `sourceFeedbackId` = Fleet feedback numeric id (string).

### Ingest missing feedback

**UI:** **Ingest missing feedback** inside the Get My Feedback modal (when missing rows exist).

**Route:** `POST /api/special-projects/offboarding-review/ingest-missing-feedback`  
**Code:** `lib/offboarding-ingest-missing-feedback.ts` → `lib/offboarding-fleet-feedback-ingest.ts`

Upserts missing rows into Prisma `Feedback` (same pattern as CSV ingest), then refreshes the fleet-feedback cache file.

### Legacy API

**Route:** `POST /api/special-projects/offboarding-review/provided-feedback` — alias of fetch-feedback (no disk path in response shape).

---

## Choosing a retrieval option

```text
Need Fleet data?
├─ One-time / offline review → HAR or live refresh → snapshot.json → UI reads disk
└─ Must be current → paste cookie → live API (JSON, Supabase, or server action)

Need user identity?
└─ Fleet id/email in payload → users/users.json lookup
```

---

## Security and repo hygiene

- **Never commit:** `.env`, cookies, JWTs, HAR files, or **data** paths under `projects/` and `users/` (see `projects/README.md`).
- **`npm run check:push-data`** — fails if tracked secrets or `projects/` data slip into git.
- Cookies exist only in operator browser sessionStorage; the app does not persist Fleet sessions server-side beyond the request that uses them.

---

## Key files (quick index)

| Concern | Files |
|---------|--------|
| Fleet cookie → JWT | `lib/fleet-session-auth.ts` |
| HAR → Supabase config | `lib/fleet-supabase-config.ts` |
| Offboarding Fleet config | `lib/offboarding-fleet-api-config.ts` |
| Senior review flags | `lib/fleet-task-flags-api.ts`, `lib/senior-review-flags*.ts` |
| Eval tasks (Supabase) | `lib/fleet-user-eval-tasks.ts` |
| Offboarding get-tasks | `lib/offboarding-review-fleet-tasks.ts`, `lib/offboarding-fleet-task-ingest.ts`, `components/offboarding-review-user-actions.tsx`, `app/api/special-projects/offboarding-review/fetch-tasks/route.ts` |
| Expert stats (RSC) | `lib/fleet-expert-task-stats*.ts`, `lib/offboarding-review-expert-task-stats-store.ts` |
| User lookup | `lib/users-lookup.ts`, `lib/users-json-sync.ts` |
| Path defaults | `lib/repo-paths.ts` |
| Offboarding import from flags | `lib/senior-review-flags-offboarding-import.ts` |
