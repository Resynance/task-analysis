import {
  extractSlackUserIdFromReference,
  SLACK_MEMBER_ID_RE,
} from "@/lib/mentorship-slack-users";

export function normalizeManualSlackUserIds(
  raw: string[] | null | undefined,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of raw ?? []) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const id =
      extractSlackUserIdFromReference(trimmed) ??
      (SLACK_MEMBER_ID_RE.test(trimmed) ? trimmed.toUpperCase() : null);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Parse comma- or whitespace-separated Slack ids / mention tokens from user input. */
export function parseManualSlackUserIdsInput(raw: string): string[] {
  const parts = raw
    .split(/[,\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return normalizeManualSlackUserIds(parts);
}
