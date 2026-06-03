import { statSync } from "node:fs";
import path from "node:path";

import {
  GRADED_ASSESSMENTS_JSON_RELATIVE_DEFAULT,
  PM_FAILURE_ROOT_RELATIVE_DEFAULT,
  RECENT_ONBOARDS_CSV_RELATIVE_DEFAULT,
  TRACE_EXPORTS_RELATIVE_DEFAULT,
  USER_TASK_AUTHENTICITY_JSON_RELATIVE_DEFAULT,
  USERS_WITH_JOIN_DATES_JSON_RELATIVE_DEFAULT,
} from "./repo-paths-constants";

/**
 * Configurable **repo-relative paths** for special-project tooling (trace exports, PM failure
 * analysis, local CSV inputs). Defaults match this repository’s layout; forks can point at their
 * own trees without renaming directories in git — set `TASK_ANALYSIS_*` in `.env` (server /
 * Next.js only).
 *
 * Use **forward slashes** in env values (`projects/foo/bar`); they are normalized for `path.join`.
 * `..` and absolute paths are rejected; invalid values fall back to defaults.
 *
 * **String defaults** are re-exported from `./repo-paths-constants` so client components never
 * import this file (it uses `node:fs`).
 */

export {
  GRADED_ASSESSMENTS_JSON_RELATIVE_DEFAULT,
  PM_FAILURE_ROOT_RELATIVE_DEFAULT,
  RECENT_ONBOARDS_CSV_RELATIVE_DEFAULT,
  TRACE_EXPORTS_RELATIVE_DEFAULT,
  USER_TASK_AUTHENTICITY_JSON_RELATIVE_DEFAULT,
  USERS_WITH_JOIN_DATES_JSON_RELATIVE_DEFAULT,
} from "./repo-paths-constants";

function normalizeRepoRelativePath(raw: string | undefined, fallback: string): string {
  const s = (raw ?? fallback).trim().replace(/\\/g, "/");
  if (!s || s.startsWith("/") || s.includes("..")) {
    return fallback;
  }
  const parts = s.split("/").filter(Boolean);
  if (parts.length === 0) return fallback;
  return parts.join("/");
}

/** Repo-relative root containing trace scripts, JSON exports, `reports/`, etc. */
export function getTraceExportsRootRelative(): string {
  return normalizeRepoRelativePath(
    process.env.TASK_ANALYSIS_TRACE_EXPORTS_DIR,
    TRACE_EXPORTS_RELATIVE_DEFAULT,
  );
}

/** Absolute path to the trace-export root on the local filesystem. */
export function getTraceExportsRootAbsolute(): string {
  return path.join(process.cwd(), ...getTraceExportsRootRelative().split("/"));
}

/** POSIX-style repo-relative path for help text and UI. */
export function getTraceExportsAuditReportsGlobDisplay(): string {
  return `${getTraceExportsRootRelative()}/reports/task_*.md`;
}

/** Repo-relative root for PM / transcript failure analysis (`task_*`, `reports/`, …). */
export function getPmgptFailureRootRelative(): string {
  return normalizeRepoRelativePath(
    process.env.TASK_ANALYSIS_PM_FAILURE_DIR,
    PM_FAILURE_ROOT_RELATIVE_DEFAULT,
  );
}

export function getPmgptFailureRootAbsolute(): string {
  return path.join(process.cwd(), ...getPmgptFailureRootRelative().split("/"));
}

/** Repo-relative CSV of recent onboard emails for the onboard quality special project. */
export function getRecentOnboardsCsvRelative(): string {
  return normalizeRepoRelativePath(
    process.env.TASK_ANALYSIS_RECENT_ONBOARDS_CSV,
    RECENT_ONBOARDS_CSV_RELATIVE_DEFAULT,
  );
}

export function getRecentOnboardsCsvAbsolute(): string {
  return path.join(process.cwd(), ...getRecentOnboardsCsvRelative().split("/"));
}

/** Repo-relative Fleet team export with join dates (`users/users_with_join_dates.json`). */
export function getUsersWithJoinDatesJsonRelative(): string {
  return normalizeRepoRelativePath(
    process.env.TASK_ANALYSIS_USERS_WITH_JOIN_DATES_JSON,
    USERS_WITH_JOIN_DATES_JSON_RELATIVE_DEFAULT,
  );
}

export function getUsersWithJoinDatesJsonAbsolute(): string {
  return path.join(process.cwd(), ...getUsersWithJoinDatesJsonRelative().split("/"));
}

/** Repo-relative JSON of one user's tasks for AI/authenticity risk review. */
export function getUserTaskAuthenticityJsonRelative(): string {
  return normalizeRepoRelativePath(
    process.env.TASK_ANALYSIS_USER_TASK_AUTHENTICITY_JSON,
    USER_TASK_AUTHENTICITY_JSON_RELATIVE_DEFAULT,
  );
}

export function getUserTaskAuthenticityJsonAbsolute(): string {
  return path.join(
    process.cwd(),
    ...getUserTaskAuthenticityJsonRelative().split("/"),
  );
}

/** Repo-relative JSON snapshot of Fleet `/work/assessments/grade/` list rows. */
export function getGradedAssessmentsJsonRelative(): string {
  return normalizeRepoRelativePath(
    process.env.TASK_ANALYSIS_GRADED_ASSESSMENTS_JSON,
    GRADED_ASSESSMENTS_JSON_RELATIVE_DEFAULT,
  );
}

/**
 * Absolute path to the Fleet graded-assessments JSON used for reads and writes.
 *
 * When the dev server is started from a parent folder (e.g. multi-root `GitHub/` while the app
 * lives in `GitHub/task-analysis/`), `process.cwd()` alone would miss `task-analysis/projects/...`.
 * We pick the newest existing file among sensible candidates so the UI matches CLI exports.
 */
export function getGradedAssessmentsJsonAbsolute(): string {
  const segments = getGradedAssessmentsJsonRelative().split("/").filter(Boolean);
  const cwd = process.cwd();
  const primary = path.join(cwd, ...segments);
  const nested = path.join(cwd, "task-analysis", ...segments);

  if (path.basename(cwd) === "task-analysis") {
    return primary;
  }

  let nestedOk = false;
  let primaryOk = false;
  try {
    nestedOk = statSync(nested).isFile();
  } catch {
    /* */
  }
  try {
    primaryOk = statSync(primary).isFile();
  } catch {
    /* */
  }

  if (nestedOk && primaryOk) {
    try {
      return statSync(nested).mtimeMs >= statSync(primary).mtimeMs ? nested : primary;
    } catch {
      return nested;
    }
  }
  if (nestedOk) return nested;
  if (primaryOk) return primary;
  return primary;
}
