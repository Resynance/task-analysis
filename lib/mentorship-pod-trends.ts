import type { PrismaClient } from "@/generated/prisma/client";
import { getFeedbackQaOutcome } from "@/lib/feedback-qa-outcome";
import {
  feedbackReviewerMatchesMentee,
  loadPodMenteeActivityBundle,
  type PodMenteeActivityBundle,
} from "@/lib/mentorship-metrics";

const MS_PER_DAY = 86400000;

export type PodDailyTrendPoint = {
  dateKey: string;
  label: string;
  tasks: number;
  feedback: number;
  qaApproved: number;
  qaRejected: number;
  qaRejectionRatePercent: number | null;
};

export type PodTrendSeries = {
  windowDays: number;
  sinceIso: string;
  untilIso: string;
  points: PodDailyTrendPoint[];
};

export type ComputePodTrendSeriesOptions = {
  windowDays?: number;
  /** End of the window (defaults to now). */
  until?: Date;
};

function buildUtcDayKeys(windowDays: number, until: Date): string[] {
  const endUtc = Date.UTC(
    until.getUTCFullYear(),
    until.getUTCMonth(),
    until.getUTCDate(),
  );
  const keys: string[] = [];
  for (let offset = windowDays - 1; offset >= 0; offset -= 1) {
    const d = new Date(endUtc - offset * MS_PER_DAY);
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

function shortUtcLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00.000Z`);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function activityDateKey(
  sourceCreated: Date | null | undefined,
  createdAt: Date,
): string {
  return (sourceCreated ?? createdAt).toISOString().slice(0, 10);
}

function classifiedRejectionPercent(
  approved: number,
  rejected: number,
): number | null {
  const classified = approved + rejected;
  if (classified === 0) return null;
  return Math.round((rejected / classified) * 1000) / 10;
}

export function computePodDailyTrendSeriesFromBundle(
  bundle: PodMenteeActivityBundle,
  options?: ComputePodTrendSeriesOptions,
): PodTrendSeries {
  const windowDays = options?.windowDays ?? 90;
  const until = options?.until ?? new Date();
  const dayKeys = buildUtcDayKeys(windowDays, until);
  const dayKeySet = new Set(dayKeys);
  const sinceIso = `${dayKeys[0]}T00:00:00.000Z`;
  const untilIso = until.toISOString();

  type DayBucket = {
    tasks: number;
    feedbackIds: Set<string>;
    approved: number;
    rejected: number;
  };

  const buckets = new Map<string, DayBucket>();
  for (const k of dayKeys) {
    buckets.set(k, {
      tasks: 0,
      feedbackIds: new Set(),
      approved: 0,
      rejected: 0,
    });
  }

  const { feedbackRows, promptMeta, menteeMatchers } = bundle;

  for (const m of promptMeta) {
    const dk = activityDateKey(m.sourceCreated, m.createdAt);
    if (!dayKeySet.has(dk)) continue;
    if (!menteeMatchers.some((matcher) => matcher.matchesPrompt(m))) continue;
    const bucket = buckets.get(dk);
    if (bucket) bucket.tasks += 1;
  }

  for (const r of feedbackRows) {
    const dk = activityDateKey(r.sourceCreated, r.createdAt);
    if (!dayKeySet.has(dk)) continue;

    if (
      !menteeMatchers.some((matcher) => feedbackReviewerMatchesMentee(r, matcher))
    ) {
      continue;
    }

    const bucket = buckets.get(dk);
    if (!bucket || bucket.feedbackIds.has(r.id)) continue;
    bucket.feedbackIds.add(r.id);
    const outcome = getFeedbackQaOutcome(r.extra);
    if (outcome === "approved") bucket.approved += 1;
    else if (outcome === "rejected") bucket.rejected += 1;
  }

  const points: PodDailyTrendPoint[] = dayKeys.map((dateKey) => {
    const b = buckets.get(dateKey)!;
    return {
      dateKey,
      label: shortUtcLabel(dateKey),
      tasks: b.tasks,
      feedback: b.feedbackIds.size,
      qaApproved: b.approved,
      qaRejected: b.rejected,
      qaRejectionRatePercent: classifiedRejectionPercent(b.approved, b.rejected),
    };
  });

  return {
    windowDays,
    sinceIso,
    untilIso,
    points,
  };
}

export async function computePodDailyTrendSeries(
  prisma: PrismaClient,
  menteeUserKeys: string[],
  options?: ComputePodTrendSeriesOptions,
): Promise<PodTrendSeries> {
  const bundle = await loadPodMenteeActivityBundle(prisma, menteeUserKeys);
  return computePodDailyTrendSeriesFromBundle(bundle, options);
}
