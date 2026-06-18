import {
  OFFBOARDING_REVIEW_SLACK_CHANNEL_ID,
  OFFBOARDING_REVIEW_SLACK_WORKSPACE,
} from "@/lib/offboarding-review-slack-channel";
import type { WeeklySlackMessageRow } from "@/lib/weekly-slack-summary-messages";

export type OffboardingSlackThreadSearchInput = {
  matchedDisplayName: string | null;
  csvName: string | null;
  csvEmail: string | null;
};

export type OffboardingSlackThreadMatch = {
  threadUrl: string;
  threadTs: string;
  matchedMessageTs: number;
  previewText: string;
  matchCount: number;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildOffboardingSlackSearchTerms(
  input: OffboardingSlackThreadSearchInput,
): string[] {
  const terms = new Set<string>();
  for (const raw of [input.matchedDisplayName, input.csvName, input.csvEmail]) {
    const v = raw?.trim();
    if (!v) continue;
    terms.add(v.toLowerCase());
  }
  const email = input.csvEmail?.trim();
  if (email?.includes("@")) {
    const local = email.split("@")[0]?.trim();
    if (local && local.length >= 2) terms.add(local.toLowerCase());
  }
  return [...terms];
}

export function buildSlackThreadPermalink(input: {
  channelId?: string;
  threadTs: string;
  workspace?: string;
}): string {
  const channelId = input.channelId?.trim() || OFFBOARDING_REVIEW_SLACK_CHANNEL_ID;
  const workspace = input.workspace?.trim() || OFFBOARDING_REVIEW_SLACK_WORKSPACE;
  const tsForUrl = input.threadTs.replace(".", "");
  const threadTs = encodeURIComponent(input.threadTs);
  return `https://${workspace}.slack.com/archives/${channelId}/p${tsForUrl}?thread_ts=${threadTs}&cid=${channelId}`;
}

export function slackMessageTextMatchesSearchTerms(
  text: string,
  terms: string[],
): boolean {
  for (const term of terms) {
    if (term.includes("@")) {
      if (text.toLowerCase().includes(term)) return true;
      continue;
    }
    if (term.length < 3) continue;
    const re = new RegExp(`\\b${escapeRegex(term)}\\b`, "i");
    if (re.test(text)) return true;
  }
  return false;
}

function messageMatchesTerms(text: string, terms: string[]): boolean {
  return slackMessageTextMatchesSearchTerms(text, terms);
}

function threadRootTs(msg: WeeklySlackMessageRow): string {
  return msg.threadTs?.trim() || msg.tsRaw?.trim() || String(msg.ts);
}

function previewText(text: string, maxLen = 120): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen)}…`;
}

/**
 * Find the best matching Slack thread in #offboarding-task-designers for a person.
 * Prefers threads whose root message mentions them, then newest thread by activity.
 */
export function findOffboardingSlackThreadForUser(
  messages: WeeklySlackMessageRow[],
  input: OffboardingSlackThreadSearchInput,
  options?: { channelId?: string; workspace?: string },
): OffboardingSlackThreadMatch | null {
  const terms = buildOffboardingSlackSearchTerms(input);
  if (terms.length === 0) return null;

  const messagesByTs = new Map(
    messages.map((m) => [m.tsRaw?.trim() || String(m.ts), m] as const),
  );
  const byThread = new Map<string, WeeklySlackMessageRow[]>();

  for (const msg of messages) {
    if (!messageMatchesTerms(msg.text, terms)) continue;
    const root = threadRootTs(msg);
    const list = byThread.get(root) ?? [];
    list.push(msg);
    byThread.set(root, list);
  }

  if (byThread.size === 0) return null;

  let best: {
    rootTs: string;
    score: number;
    matches: WeeklySlackMessageRow[];
  } | null = null;

  for (const [rootTs, matches] of byThread) {
    const rootMsg = messagesByTs.get(rootTs) ?? matches[0]!;
    const rootMatches = messageMatchesTerms(rootMsg.text, terms);
    const replyCount = messages.filter((m) => threadRootTs(m) === rootTs).length;
    const score =
      (rootMatches ? 1_000_000 : 0) +
      (replyCount > 1 ? 10_000 : 0) +
      replyCount * 100 +
      rootMsg.ts;
    if (!best || score > best.score) {
      best = { rootTs, score, matches };
    }
  }

  if (!best) return null;

  const primary = best.matches.sort((a, b) => b.ts - a.ts)[0]!;
  return {
    threadUrl: buildSlackThreadPermalink({
      channelId: options?.channelId,
      threadTs: best.rootTs,
      workspace: options?.workspace,
    }),
    threadTs: best.rootTs,
    matchedMessageTs: primary.ts,
    previewText: previewText(primary.text),
    matchCount: best.matches.length,
  };
}
