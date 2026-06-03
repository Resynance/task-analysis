import type { PrismaClient } from "@/generated/prisma/client";
import {
  canonicalKeyFromPromptExtra,
  getCreatedByEmailFromExtra,
} from "@/lib/explore/creator-from-extra";
import { getFeedbackQaOutcome } from "@/lib/feedback-qa-outcome";
import { reviewerMatchKeys } from "@/lib/qa-rejection-metrics";
import type { UserLookupProfile } from "@/lib/users-lookup";
import { loadUserLookupProfiles } from "@/lib/users-lookup";
import {
  fetchPromptLibraryMeta,
  type PromptLibraryMetaRow,
} from "@/lib/prompt-library-page";
import {
  computePodLifecycleCounts,
  incrementPromptLifecycle,
  lifecycleCountsFromMap,
  type PodLifecycleCount,
} from "@/lib/mentorship-pod-lifecycle";
import { menteeAuthorMatchKeys } from "@/lib/mentorship-user-key-resolve";
import {
  getDisplayNameForUserKey,
  normalizeCanonicalUserKeyString,
} from "@/lib/users-directory-keys";

export { menteeAuthorMatchKeys } from "@/lib/mentorship-user-key-resolve";

export type { PodLifecycleCount } from "@/lib/mentorship-pod-lifecycle";

export type MenteePodMetricRow = {
  userKey: string;
  label: string;
  /** Tasks (prompt library rows) attributed to this mentee. */
  promptCount: number;
  /** QA reviews this mentee performed on others' iterations (`createdBy*` on import). */
  feedbackCount: number;
  /** Reviews where the mentee approved the iteration (`is_positive`). */
  qaFeedbackApproved: number;
  /** Reviews where the mentee rejected the iteration and left corrective feedback. */
  qaFeedbackRejected: number;
  /** Review rows without a classified approve/reject outcome. */
  qaFeedbackUnclassified: number;
  /** `rejected / (approved + rejected)` — share of reviewed iterations they rejected. */
  qaRejectionRatePercent: number | null;
  /** Task counts by import lifecycle status for this mentee. */
  lifecycleCounts: PodLifecycleCount[];
};

export type PodMenteeMetricsSnapshot = {
  mentees: MenteePodMetricRow[];
  totals: {
    promptCount: number;
    feedbackCount: number;
    qaFeedbackApproved: number;
    qaFeedbackRejected: number;
    qaFeedbackUnclassified: number;
    qaRejectionRatePercent: number | null;
    lifecycleCounts: PodLifecycleCount[];
  };
};

/** Plain-language QA feedback outcomes for coaching context and UI footnotes. */
export function formatPodQaFeedbackOutcomeSummary(input: {
  feedbackCount: number;
  qaFeedbackApproved: number;
  qaFeedbackRejected: number;
  qaFeedbackUnclassified: number;
  qaRejectionRatePercent: number | null;
}): string {
  const {
    feedbackCount,
    qaFeedbackApproved,
    qaFeedbackRejected,
    qaFeedbackUnclassified,
    qaRejectionRatePercent,
  } = input;
  if (feedbackCount === 0) {
    return "no QA reviews performed (many mentees lack QA access — expected)";
  }
  const classified = qaFeedbackApproved + qaFeedbackRejected;
  const parts = [`${feedbackCount} QA review(s) of others' iterations`];
  if (classified > 0) {
    parts.push(
      `${qaFeedbackRejected} iteration rejection(s) with corrective feedback, ${qaFeedbackApproved} iteration approval(s)` +
        (qaRejectionRatePercent != null
          ? ` (${qaRejectionRatePercent}% of classified reviews were iteration rejections)`
          : ""),
    );
  }
  if (qaFeedbackUnclassified > 0) {
    parts.push(`${qaFeedbackUnclassified} without approve/reject outcome`);
  }
  return parts.join("; ");
}

export type ComputePodMenteeMetricsOptions = {
  /** Only count feedback/prompts on or after this instant (uses sourceCreated, else createdAt). */
  since?: Date;
};

export type PodFeedbackRow = {
  id: string;
  extra: unknown;
  taskKey: string | null;
  taskId: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdByEmail: string | null;
  createdAt: Date;
  sourceCreated: Date | null;
};

export type MenteeActivityMatcher = {
  rawKey: string;
  matchKeys: Set<string>;
  matchesPrompt: (m: PromptLibraryMetaRow) => boolean;
  matchesAuthorKeys: (authorKeys: Set<string>) => boolean;
};

export type PodMenteeActivityBundle = {
  feedbackRows: PodFeedbackRow[];
  promptMeta: PromptLibraryMetaRow[];
  menteeMatchers: MenteeActivityMatcher[];
  feedbackTaskKeys: (row: {
    taskKey: string | null;
    taskId: string | null;
  }) => string[];
};

function normalizeTaskKey(value: string): string {
  return value.trim().toLowerCase();
}

function taskKeysForPrompt(m: PromptLibraryMetaRow): string[] {
  const keys: string[] = [];
  if (m.sourceKey?.trim()) keys.push(normalizeTaskKey(m.sourceKey));
  if (m.sourceId?.trim()) keys.push(normalizeTaskKey(m.sourceId));
  return [...new Set(keys)];
}

function authorKeysForPrompt(m: PromptLibraryMetaRow): string[] {
  const keys = [canonicalKeyFromPromptExtra(m.extra)];
  const email = getCreatedByEmailFromExtra(m.extra);
  if (email) keys.push(`email:${email}`);
  return [...new Set(keys.map((k) => normalizeCanonicalUserKeyString(k)))];
}

function feedbackTaskKeys(row: {
  taskKey: string | null;
  taskId: string | null;
}): string[] {
  const keys: string[] = [];
  if (row.taskKey?.trim()) keys.push(normalizeTaskKey(row.taskKey));
  if (row.taskId?.trim()) keys.push(normalizeTaskKey(row.taskId));
  return [...new Set(keys)];
}

/** Whether this feedback row was created by the mentee (QA reviewer identity). */
export function feedbackReviewerMatchesMentee(
  row: Pick<PodFeedbackRow, "createdById" | "createdByName" | "createdByEmail">,
  matcher: MenteeActivityMatcher,
): boolean {
  return matcher.matchesAuthorKeys(reviewerMatchKeys(row));
}

function classifiedRejectionPercent(
  approved: number,
  rejected: number,
): number | null {
  const classified = approved + rejected;
  if (classified === 0) return null;
  return Math.round((rejected / classified) * 1000) / 10;
}

function rowActivityAt(
  sourceCreated: Date | null | undefined,
  createdAt: Date,
): Date {
  return sourceCreated ?? createdAt;
}

export function isOnOrAfterSince(
  sourceCreated: Date | null | undefined,
  createdAt: Date,
  since: Date | undefined,
): boolean {
  if (!since) return true;
  return rowActivityAt(sourceCreated, createdAt) >= since;
}

function promptMetaMatchesMenteeKeys(
  m: PromptLibraryMetaRow,
  matchKeys: Set<string>,
): boolean {
  return authorKeysForPrompt(m).some((k) => matchKeys.has(k));
}

function buildMenteeMatchers(
  menteeUserKeys: string[],
  profiles: UserLookupProfile[],
): MenteeActivityMatcher[] {
  return menteeUserKeys.map((rawKey) => {
    const matchKeys = menteeAuthorMatchKeys(rawKey, profiles);
    return {
      rawKey,
      matchKeys,
      matchesPrompt: (m) => promptMetaMatchesMenteeKeys(m, matchKeys),
      matchesAuthorKeys: (authorKeys) =>
        [...authorKeys].some((ak) => matchKeys.has(ak)),
    };
  });
}

export async function loadPodMenteeActivityBundle(
  prisma: PrismaClient,
  menteeUserKeys: string[],
): Promise<PodMenteeActivityBundle> {
  const [feedbackRows, promptMeta] = await Promise.all([
    prisma.feedback.findMany({
      select: {
        id: true,
        extra: true,
        taskKey: true,
        taskId: true,
        createdById: true,
        createdByName: true,
        createdByEmail: true,
        createdAt: true,
        sourceCreated: true,
      },
    }),
    fetchPromptLibraryMeta(prisma),
  ]);

  const profiles = loadUserLookupProfiles();

  return {
    feedbackRows,
    promptMeta,
    menteeMatchers: buildMenteeMatchers(menteeUserKeys, profiles),
    feedbackTaskKeys,
  };
}

export function computePodMenteeMetricsFromBundle(
  bundle: PodMenteeActivityBundle,
  nameByUserId: Map<string, string>,
  options?: ComputePodMenteeMetricsOptions,
): PodMenteeMetricsSnapshot {
  const since = options?.since;
  const { feedbackRows, promptMeta } = bundle;

  const mentees: MenteePodMetricRow[] = [];
  let totalApproved = 0;
  let totalRejected = 0;
  let totalUnclassified = 0;

  for (const matcher of bundle.menteeMatchers) {
    const mk = normalizeCanonicalUserKeyString(matcher.rawKey);

    let feedbackCount = 0;
    let approved = 0;
    let rejected = 0;
    let unclassified = 0;
    const countedFeedbackIds = new Set<string>();

    for (const r of feedbackRows) {
      if (!isOnOrAfterSince(r.sourceCreated, r.createdAt, since)) continue;
      if (countedFeedbackIds.has(r.id)) continue;
      if (!feedbackReviewerMatchesMentee(r, matcher)) continue;

      countedFeedbackIds.add(r.id);
      feedbackCount += 1;
      const outcome = getFeedbackQaOutcome(r.extra);
      if (outcome === "approved") approved += 1;
      else if (outcome === "rejected") rejected += 1;
      else unclassified += 1;
    }

    let promptCount = 0;
    const countedPromptIds = new Set<string>();
    const lifecycleMap = new Map<string, number>();
    for (const m of promptMeta) {
      if (!isOnOrAfterSince(m.sourceCreated, m.createdAt, since)) continue;
      if (!matcher.matchesPrompt(m)) continue;
      if (countedPromptIds.has(m.id)) continue;
      countedPromptIds.add(m.id);
      promptCount += 1;
      incrementPromptLifecycle(lifecycleMap, m.extra);
    }

    totalApproved += approved;
    totalRejected += rejected;
    totalUnclassified += unclassified;

    mentees.push({
      userKey: matcher.rawKey,
      label: getDisplayNameForUserKey(mk, nameByUserId),
      promptCount,
      feedbackCount,
      qaFeedbackApproved: approved,
      qaFeedbackRejected: rejected,
      qaFeedbackUnclassified: unclassified,
      qaRejectionRatePercent:
        feedbackCount > 0 ? classifiedRejectionPercent(approved, rejected) : null,
      lifecycleCounts: lifecycleCountsFromMap(lifecycleMap),
    });
  }

  mentees.sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
  );

  const lifecycleCounts = computePodLifecycleCounts(
    promptMeta,
    bundle.menteeMatchers,
    { since },
  );

  const totals = {
    promptCount: mentees.reduce((n, m) => n + m.promptCount, 0),
    feedbackCount: mentees.reduce((n, m) => n + m.feedbackCount, 0),
    qaFeedbackApproved: totalApproved,
    qaFeedbackRejected: totalRejected,
    qaFeedbackUnclassified: totalUnclassified,
    qaRejectionRatePercent: classifiedRejectionPercent(totalApproved, totalRejected),
    lifecycleCounts,
  };

  return { mentees, totals };
}

export async function computePodMenteeMetrics(
  prisma: PrismaClient,
  menteeUserKeys: string[],
  nameByUserId: Map<string, string>,
  options?: ComputePodMenteeMetricsOptions,
): Promise<PodMenteeMetricsSnapshot> {
  const bundle = await loadPodMenteeActivityBundle(prisma, menteeUserKeys);
  return computePodMenteeMetricsFromBundle(bundle, nameByUserId, options);
}
