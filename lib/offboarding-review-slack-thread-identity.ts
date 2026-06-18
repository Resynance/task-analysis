import type { OffboardingSlackChannelMessage } from "@/lib/offboarding-review-slack-messages";
import type { OffboardingSlackThreadAnalysis } from "@/lib/offboarding-review-slack-thread-analysis";
import {
  extractSlackMentionLabelsFromText,
  replaceSlackUserMentionsInText,
  slackLabelIsUnresolvedId,
} from "@/lib/mentorship-slack-users";
import {
  buildOffboardingSlackSearchTerms,
  slackMessageTextMatchesSearchTerms,
  type OffboardingSlackThreadSearchInput,
} from "@/lib/offboarding-review-slack-thread-search";
import type { OffboardingSlackFlagReportUserInput } from "@/lib/offboarding-review-slack-flag-report-types";

export type OffboardingSlackThreadIdentity = {
  displayName: string;
  email: string | null;
  userId: string | null;
  dashboardRowId: string | null;
  linkedDashboardUser: OffboardingSlackFlagReportUserInput | null;
};

const EMAIL_RE = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi;

const NAME_FROM_THREAD_PATTERNS = [
  /writer quality alert\s*[—-]\s*(.+)/i,
  /offboarding combined reports\s*[—-]\s*(.+)\.pdf/i,
  /someone in my pod,\s*([\w .'-]{3,60}?)(?:,|\s+has\b)/i,
  /look into this person:\s*([\w .'-]{3,80}?)(?:\s*[•·]|$)/i,
  /(?:^|\n)([\w .'-]{2,60}?)\s*-\s*[\w.+-]+@[\w.-]+\.[a-z]{2,}/im,
  /([\w .'-]{2,60}?)\s*-\s*<mailto:[^>|]+(?:\|[^>]+)?>/i,
];

const WARNED_MENTION_RE =
  /<@(U[A-Z0-9]+)(?:\|([^>]+))?>\s*warned for\b/i;
const QUOTED_DM_GREETING_RE =
  /\bHi\s+([A-Z][\w .'-]{1,60}?)(?:\s+I just came across|\s+I wanted|\s+thanks|\s+thank you|[,.!?]|$)/g;

function threadMessagesText(messages: OffboardingSlackChannelMessage[]): string {
  return messages
    .map((msg) => msg.text.trim())
    .filter(Boolean)
    .join("\n");
}

function threadRootText(messages: OffboardingSlackChannelMessage[]): string {
  const root =
    messages.find((msg) => msg.tsRaw === (msg.threadTs?.trim() || msg.tsRaw)) ??
    messages[0];
  return root?.text.trim() ?? "";
}

function cleanSlackDisplayLabel(label: string): string {
  return label.replace(/\s*\(@[\w.-]+\)\s*$/, "").trim();
}

function extractFirstEmail(text: string): string | null {
  const match = text.match(EMAIL_RE);
  if (!match?.[0]) return null;
  return match[0].toLowerCase();
}

function extractNameFromThreadPatterns(text: string): string | null {
  for (const pattern of NAME_FROM_THREAD_PATTERNS) {
    const match = text.match(pattern);
    const name = match?.[1]?.trim();
    if (name && name.length >= 2) return name;
  }
  return null;
}

function extractWarnedSubjectName(
  rootText: string,
  combinedText: string,
  slackDisplayNames?: Map<string, string>,
): string | null {
  const warnedMatch = rootText.match(WARNED_MENTION_RE);
  if (warnedMatch) {
    const mentionLabel = warnedMatch[2]?.trim();
    if (mentionLabel) return mentionLabel;
    const slackUserId = warnedMatch[1]?.trim().toUpperCase();
    if (slackUserId && slackDisplayNames) {
      const label = slackDisplayNames.get(slackUserId);
      if (label && !slackLabelIsUnresolvedId(label, slackUserId)) {
        return cleanSlackDisplayLabel(label);
      }
    }
  }

  for (const match of combinedText.matchAll(QUOTED_DM_GREETING_RE)) {
    const name = match[1]?.trim();
    if (name && name.length >= 2) return name;
  }

  if (slackDisplayNames) {
    for (const [userId, label] of extractSlackMentionLabelsFromText(combinedText)) {
      if (label.trim()) return label.trim();
      const resolved = slackDisplayNames.get(userId);
      if (resolved && !slackLabelIsUnresolvedId(resolved, userId)) {
        return cleanSlackDisplayLabel(resolved);
      }
    }
  }

  return null;
}

function titleCaseFromEmailLocal(email: string): string {
  const local = email.split("@")[0]?.trim() ?? "";
  if (!local) return email;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function fallbackThreadLabel(
  analysis: OffboardingSlackThreadAnalysis,
  slackDisplayNames?: Map<string, string>,
): string {
  const preview = replaceSlackUserMentionsInText(
    analysis.previewText.trim(),
    slackDisplayNames,
  );
  if (preview.length >= 8) {
    return preview.length <= 72 ? preview : `${preview.slice(0, 69)}…`;
  }
  const created = new Date(analysis.threadRootTsSec * 1000);
  if (!Number.isNaN(created.getTime())) {
    return `Slack thread ${created.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })}`;
  }
  return `Slack thread ${analysis.threadTs}`;
}

export function scoreDashboardUserForThreadText(
  combinedText: string,
  user: OffboardingSlackThreadSearchInput,
): number {
  const terms = buildOffboardingSlackSearchTerms(user);
  let score = 0;
  for (const term of terms) {
    if (!slackMessageTextMatchesSearchTerms(combinedText, [term])) continue;
    score += term.includes("@") ? 10 : term.length >= 8 ? 6 : 4;
  }
  return score;
}

export function matchDashboardUserToThread(
  messages: OffboardingSlackChannelMessage[],
  users: OffboardingSlackFlagReportUserInput[],
): OffboardingSlackFlagReportUserInput | null {
  if (users.length === 0) return null;
  const combinedText = threadMessagesText(messages);
  if (!combinedText.trim()) return null;

  let best: { user: OffboardingSlackFlagReportUserInput; score: number } | null =
    null;
  for (const user of users) {
    const score = scoreDashboardUserForThreadText(combinedText, user);
    if (score <= 0) continue;
    if (!best || score > best.score) {
      best = { user, score };
    }
  }
  return best?.user ?? null;
}

export function matchDashboardUserByDisplayName(
  name: string,
  users: OffboardingSlackFlagReportUserInput[],
): OffboardingSlackFlagReportUserInput | null {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return null;

  for (const user of users) {
    for (const field of [user.matchedDisplayName, user.csvName]) {
      const candidate = field?.trim().toLowerCase();
      if (candidate && candidate === normalized) return user;
    }
  }

  for (const user of users) {
    const terms = buildOffboardingSlackSearchTerms(user).filter(
      (term) => !term.includes("@") && term.length >= 4,
    );
    if (terms.some((term) => normalized === term || normalized.includes(term))) {
      return user;
    }
  }

  return null;
}

export function deriveOffboardingSlackThreadIdentity(input: {
  messages: OffboardingSlackChannelMessage[];
  analysis: OffboardingSlackThreadAnalysis;
  dashboardUser?: OffboardingSlackFlagReportUserInput | null;
  dashboardUsers?: OffboardingSlackFlagReportUserInput[];
  slackDisplayNames?: Map<string, string>;
}): OffboardingSlackThreadIdentity {
  const combinedText = threadMessagesText(input.messages);
  const rootText = threadRootText(input.messages);
  const extractedEmail = extractFirstEmail(combinedText);
  const extractedName =
    extractNameFromThreadPatterns(combinedText) ??
    extractWarnedSubjectName(rootText, combinedText, input.slackDisplayNames);

  let dashboardUser = input.dashboardUser ?? null;
  if (!dashboardUser && extractedName && input.dashboardUsers?.length) {
    dashboardUser = matchDashboardUserByDisplayName(
      extractedName,
      input.dashboardUsers,
    );
  }

  const dashboardName =
    dashboardUser?.matchedDisplayName?.trim() ||
    dashboardUser?.csvName?.trim() ||
    null;
  const dashboardEmail = dashboardUser?.csvEmail?.trim() || null;

  const displayName =
    dashboardName ||
    extractedName ||
    (extractedEmail ? titleCaseFromEmailLocal(extractedEmail) : null) ||
    fallbackThreadLabel(input.analysis, input.slackDisplayNames);

  return {
    displayName,
    email: dashboardEmail || extractedEmail,
    userId: dashboardUser?.userId?.trim() || null,
    dashboardRowId: dashboardUser?.id ?? null,
    linkedDashboardUser: dashboardUser,
  };
}

/** Resolve raw Slack mention tokens in a label for display. */
export function resolveOffboardingThreadSubjectLabel(
  label: string,
  slackDisplayNames?: Map<string, string>,
): string {
  return replaceSlackUserMentionsInText(label.trim(), slackDisplayNames);
}
