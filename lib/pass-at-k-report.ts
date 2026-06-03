import type { PrismaClient } from "@/generated/prisma/client";
import { getPassAtKFromExtra } from "@/lib/pass-at-k-from-extra";
import type {
  PassAtKLifecycleFilter,
  PassAtKReport,
  PassAtKReportAggregate,
  PassAtKReportEntry,
} from "@/lib/pass-at-k-report-types";
import { getTaskLifecycleStatusFromExtra } from "@/lib/task-lifecycle";
import {
  projectFilterToDbKey,
  projectMatchesFilter,
  type ProjectFilter,
} from "@/lib/task-project";

export type { PassAtKLifecycleFilter, PassAtKReport, PassAtKReportEntry } from "@/lib/pass-at-k-report-types";
export { parsePassAtKLifecycleFilter } from "@/lib/pass-at-k-report-types";

const PREVIEW_CHARS = 160;

function truncateBody(body: string): string {
  const t = body.trim().replace(/\s+/g, " ");
  if (t.length <= PREVIEW_CHARS) return t;
  return `${t.slice(0, PREVIEW_CHARS)}…`;
}

function avg(scores: number[]): number | null {
  if (scores.length === 0) return null;
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

function buildAggregate(entries: PassAtKReportEntry[]): PassAtKReportAggregate {
  const withPassAtK = entries.filter((e) => e.passAtKScore != null);
  const production = entries.filter(
    (e) => e.lifecycleStatus?.trim().toLowerCase() === "production",
  );
  const productionScored = production.filter((e) => e.passAtKScore != null);

  return {
    totalPrompts: entries.length,
    withPassAtK: withPassAtK.length,
    productionCount: production.length,
    productionWithPassAtK: productionScored.length,
    avgPassAtK: avg(withPassAtK.map((e) => e.passAtKScore!)),
    avgPassAtKProduction: avg(productionScored.map((e) => e.passAtKScore!)),
  };
}

export async function buildPassAtKReport(
  prisma: PrismaClient,
  options: {
    projectFilter: ProjectFilter;
    lifecycleFilter: PassAtKLifecycleFilter;
  },
): Promise<PassAtKReport> {
  const rows = await prisma.prompt.findMany({
    select: {
      id: true,
      body: true,
      sourceId: true,
      sourceKey: true,
      projectKey: true,
      envKey: true,
      score: true,
      extra: true,
    },
    orderBy: [{ sourceCreated: "desc" }, { createdAt: "desc" }],
  });

  let lastFetchedAtIso: string | null = null;
  const entries: PassAtKReportEntry[] = [];

  for (const row of rows) {
    if (!projectMatchesFilter(row, options.projectFilter)) continue;

    const lifecycleStatus = getTaskLifecycleStatusFromExtra(row.extra);
    if (
      options.lifecycleFilter === "production" &&
      lifecycleStatus?.trim().toLowerCase() !== "production"
    ) {
      continue;
    }

    const pak = getPassAtKFromExtra(row.extra);
    if (pak.fetchedAtIso) {
      if (!lastFetchedAtIso || pak.fetchedAtIso > lastFetchedAtIso) {
        lastFetchedAtIso = pak.fetchedAtIso;
      }
    }

    entries.push({
      promptId: row.id,
      sourceId: row.sourceId,
      sourceKey: row.sourceKey,
      projectKey: row.projectKey || projectFilterToDbKey(options.projectFilter) || "unassigned",
      envKey: row.envKey,
      lifecycleStatus,
      rubricScore: row.score,
      passAtKScore: pak.passAtKScore,
      runStats: pak.runStats,
      passAtKFetchedAtIso: pak.fetchedAtIso,
      bodyPreview: truncateBody(row.body),
    });
  }

  entries.sort((a, b) => {
    const as = a.passAtKScore ?? Number.POSITIVE_INFINITY;
    const bs = b.passAtKScore ?? Number.POSITIVE_INFINITY;
    return as - bs || (a.sourceKey ?? "").localeCompare(b.sourceKey ?? "");
  });

  const missingFetchCount = entries.filter((e) => e.passAtKScore == null).length;

  return {
    projectFilter: options.projectFilter,
    lifecycleFilter: options.lifecycleFilter,
    entries,
    aggregate: buildAggregate(entries),
    lastFetchedAtIso,
    missingFetchCount,
  };
}
