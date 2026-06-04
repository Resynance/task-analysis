import type { OffboardingReviewDashboardVariant } from "@/lib/offboarding-review-shared";

const BASE = "/special-projects/offboarding-review";

export function offboardingReviewActivePath(
  variant: OffboardingReviewDashboardVariant = "task_writers",
): string {
  return variant === "qa_feedback" ? `${BASE}/qa` : BASE;
}

export function offboardingReviewBootPath(
  variant: OffboardingReviewDashboardVariant = "task_writers",
): string {
  return variant === "qa_feedback" ? `${BASE}/qa/boot` : `${BASE}/boot`;
}

export function offboardingReviewClearedPath(
  variant: OffboardingReviewDashboardVariant = "task_writers",
): string {
  return variant === "qa_feedback" ? `${BASE}/qa/cleared` : `${BASE}/cleared`;
}

export function offboardingReviewOtherVariantPath(
  variant: OffboardingReviewDashboardVariant,
): string {
  return offboardingReviewActivePath(
    variant === "qa_feedback" ? "task_writers" : "qa_feedback",
  );
}
