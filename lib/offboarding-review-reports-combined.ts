import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import type { OffboardingReviewSeniorFlagDetail } from "@/lib/offboarding-review-senior-flag-notes";
import {
  buildOffboardingCombinedReportsHtml,
  offboardingReportEntryLabel,
} from "@/lib/offboarding-review-reports-combined-pdf";
import {
  collectOffboardingReportEntries,
  type OffboardingReportKind,
  type OffboardingUserReportsInput,
} from "@/lib/offboarding-review-reports-collect";

export type OffboardingCombinedReportsResult = {
  html: string;
  generatedAtIso: string;
  userId: string;
  email: string | null;
  displayName: string | null;
  included: Array<{ kind: OffboardingReportKind; filename: string; label: string }>;
};

export async function buildOffboardingUserCombinedReports(
  prisma: PrismaClient,
  input: OffboardingUserReportsInput,
): Promise<
  OffboardingCombinedReportsResult | { error: string; status: 404 }
> {
  const entries = await collectOffboardingReportEntries(prisma, input);
  if (entries.length === 0) {
    return {
      error:
        "No reports found for this user. Run analyses and/or Get My Tasks first.",
      status: 404,
    };
  }

  const generatedAtIso = new Date().toISOString();
  const displayName = input.displayName?.trim() || input.email?.trim() || null;
  const sections = entries.map((entry) => ({
    filename: entry.filename,
    label: offboardingReportEntryLabel(entry.filename),
    html: entry.html,
  }));

  return {
    html: buildOffboardingCombinedReportsHtml({
      generatedAtIso,
      userId: input.userId,
      email: input.email,
      displayName,
      flagReason: input.flagReason ?? null,
      flaggedBy: input.flaggedBy ?? null,
      reviewerNotes: input.reviewerNotes ?? null,
      seniorFlagDetails: input.seniorFlagDetails ?? [],
      flaggedTaskIds: input.flaggedTaskIds ?? [],
      sections,
    }),
    generatedAtIso,
    userId: input.userId,
    email: input.email,
    displayName,
    included: entries.map((entry) => ({
      kind: entry.kind,
      filename: entry.filename,
      label: offboardingReportEntryLabel(entry.filename),
    })),
  };
}
