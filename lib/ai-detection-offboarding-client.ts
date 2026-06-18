import type { AiDetectionTaskRow } from "@/lib/ai-detection-types";
import type { SeniorReviewFlagsOffboardingPresenceSlice } from "@/lib/senior-review-flags-types";

export type AiDetectionOffboardingImportResult =
  | {
      kind: "imported";
      userId: string;
      displayName: string;
      email: string | null;
      relevantTaskIds: string[];
    }
  | {
      kind: "already_on_dashboard";
      userId: string;
      displayName: string;
      email: string | null;
      relevantTaskIds: string[];
    }
  | { kind: "not_in_users_json"; displayLabel: string; email: string | null }
  | { kind: "no_identity" };

export function isAiDetectionAuthorOnOffboardingDashboard(input: {
  authorUserId: string | null;
  authorEmail: string | null;
  presence: SeniorReviewFlagsOffboardingPresenceSlice;
  importedUserIds?: Set<string>;
}): boolean {
  const id = input.authorUserId?.trim().toLowerCase();
  if (id) {
    if (input.importedUserIds?.has(id)) return true;
    if (input.presence.userIds.some((userId) => userId.toLowerCase() === id)) return true;
  }
  const email = input.authorEmail?.trim().toLowerCase();
  if (email && input.presence.emails.some((row) => row.toLowerCase() === email)) {
    return true;
  }
  return false;
}

export function relevantTaskIdsFromAiDetectionRows(rows: AiDetectionTaskRow[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    const id = row.sourceKey?.trim() || row.promptId.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
