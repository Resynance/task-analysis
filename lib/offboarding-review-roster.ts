import path from "node:path";
import type { OffboardingReviewDashboardVariant } from "@/lib/offboarding-review-shared";

/** Independent user rosters for task-writer vs QA feedback offboarding dashboards. */
export type OffboardingReviewRoster = OffboardingReviewDashboardVariant;

export function offboardingReviewRosterLabel(roster: OffboardingReviewRoster): string {
  return roster === "qa_feedback" ? "QA feedback" : "Task writers";
}

const TASK_WRITERS_CSV_RELATIVE_DEFAULT =
  "projects/offboarding-review/flagged-workers.csv";

function resolveRepoRelativePath(relative: string): string {
  return path.join(process.cwd(), ...relative.split("/"));
}

export function getOffboardingReviewCsvAbsolutePath(
  roster: OffboardingReviewRoster = "task_writers",
): string {
  if (roster === "qa_feedback") {
    const configured = (process.env.TASK_ANALYSIS_OFFBOARDING_QA_REVIEW_CSV ?? "").trim();
    if (configured) {
      return path.isAbsolute(configured)
        ? configured
        : path.join(process.cwd(), configured);
    }
    return resolveRepoRelativePath(
      "projects/offboarding-review/qa-flagged-reviewers.csv",
    );
  }

  const configured = (process.env.TASK_ANALYSIS_OFFBOARDING_REVIEW_CSV ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return resolveRepoRelativePath(TASK_WRITERS_CSV_RELATIVE_DEFAULT);
}

export function getOffboardingReviewAddedUsersAbsolutePath(
  roster: OffboardingReviewRoster = "task_writers",
): string {
  const envKey =
    roster === "qa_feedback"
      ? "TASK_ANALYSIS_OFFBOARDING_QA_REVIEW_ADDED_USERS"
      : "TASK_ANALYSIS_OFFBOARDING_REVIEW_ADDED_USERS";
  const defaultRelative =
    roster === "qa_feedback"
      ? "projects/offboarding-review/qa-added-users.json"
      : "projects/offboarding-review/added-users.json";

  const configured = (process.env[envKey] ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return resolveRepoRelativePath(defaultRelative);
}

export function getOffboardingReviewUserStatusesAbsolutePath(
  roster: OffboardingReviewRoster = "task_writers",
): string {
  const envKey =
    roster === "qa_feedback"
      ? "TASK_ANALYSIS_OFFBOARDING_QA_REVIEW_USER_STATUSES"
      : "TASK_ANALYSIS_OFFBOARDING_REVIEW_USER_STATUSES";
  const defaultRelative =
    roster === "qa_feedback"
      ? "projects/offboarding-review/qa-user-statuses.json"
      : "projects/offboarding-review/user-statuses.json";

  const configured = (process.env[envKey] ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return resolveRepoRelativePath(defaultRelative);
}

export function getOffboardingReviewRemovedUsersAbsolutePath(
  roster: OffboardingReviewRoster = "task_writers",
): string {
  const envKey =
    roster === "qa_feedback"
      ? "TASK_ANALYSIS_OFFBOARDING_QA_REVIEW_REMOVED_USERS"
      : "TASK_ANALYSIS_OFFBOARDING_REVIEW_REMOVED_USERS";
  const defaultRelative =
    roster === "qa_feedback"
      ? "projects/offboarding-review/qa-removed-users.json"
      : "projects/offboarding-review/removed-users.json";

  const configured = (process.env[envKey] ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return resolveRepoRelativePath(defaultRelative);
}

export function getOffboardingReviewUserNotesAbsolutePath(
  roster: OffboardingReviewRoster = "task_writers",
): string {
  const envKey =
    roster === "qa_feedback"
      ? "TASK_ANALYSIS_OFFBOARDING_QA_REVIEW_USER_NOTES"
      : "TASK_ANALYSIS_OFFBOARDING_REVIEW_USER_NOTES";
  const defaultRelative =
    roster === "qa_feedback"
      ? "projects/offboarding-review/qa-user-notes.json"
      : "projects/offboarding-review/user-notes.json";

  const configured = (process.env[envKey] ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return resolveRepoRelativePath(defaultRelative);
}
