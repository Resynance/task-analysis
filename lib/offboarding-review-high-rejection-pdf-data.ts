import { offboardingReviewFlagContextFromPerson } from "@/lib/offboarding-review-flag-context";
import type { OffboardingHighRejectionPdfInput } from "@/lib/offboarding-review-high-rejection-pdf";
import { loadOffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection-store";

function resolveHighRejectionFlagReason(input: {
  flagReason?: string | null;
  notes?: string | null;
  source?: string | null;
  conclusion?: string | null;
}): string | null {
  if (input.flagReason?.trim()) return input.flagReason.trim();
  return offboardingReviewFlagContextFromPerson({
    notes: input.notes ?? null,
    source: input.source ?? null,
    conclusion: input.conclusion ?? null,
    relevantTaskIds: [],
  }).reason;
}

export function loadOffboardingHighRejectionPdfInputSync(input: {
  userId: string;
  displayName: string | null;
  email: string | null;
  flagReason?: string | null;
  notes?: string | null;
  source?: string | null;
  conclusion?: string | null;
}): OffboardingHighRejectionPdfInput {
  const report = loadOffboardingHighRejectionReport({
    userId: input.userId,
    email: input.email,
  });
  if (!report) {
    throw new Error(
      "No high rejection report found. Run the task rejection report first.",
    );
  }

  return {
    generatedAtIso: new Date().toISOString(),
    user: {
      userId: input.userId,
      displayName: input.displayName?.trim() || input.userId,
      email: input.email,
    },
    flagReason: resolveHighRejectionFlagReason(input),
    report,
  };
}

export async function loadOffboardingHighRejectionPdfInput(input: {
  userId: string;
  displayName: string | null;
  email: string | null;
  flagReason?: string | null;
  notes?: string | null;
  source?: string | null;
  conclusion?: string | null;
}): Promise<OffboardingHighRejectionPdfInput> {
  return loadOffboardingHighRejectionPdfInputSync(input);
}
