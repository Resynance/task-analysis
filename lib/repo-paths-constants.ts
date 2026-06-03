/**
 * Repo-relative path defaults (no `node:fs` / `path`).
 * Client components may import from here; server path helpers live in `repo-paths.ts`.
 */

export const TRACE_EXPORTS_RELATIVE_DEFAULT = "projects/openclaw/trace-exports";
export const PM_FAILURE_ROOT_RELATIVE_DEFAULT = "projects/pm/gpt-failure analysis";
export const RECENT_ONBOARDS_CSV_RELATIVE_DEFAULT = "projects/recent-onboards/onboards.csv";
/** Fleet team directory export with `date_joined` / `date_joined_raw` (see `tooling/fetch-fleet-users.py`). */
export const USERS_WITH_JOIN_DATES_JSON_RELATIVE_DEFAULT =
  "users/users_with_join_dates.json";
export const USER_TASK_AUTHENTICITY_JSON_RELATIVE_DEFAULT =
  "projects/user-task-authenticity/tasks.json";
/** JSON written by `npm run fleet:graded-assessments` (Fleet grading list export). */
export const GRADED_ASSESSMENTS_JSON_RELATIVE_DEFAULT =
  "projects/fleet-graded-assessments/assessments.json";
