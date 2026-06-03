import type { PrismaClient } from "@/generated/prisma/client";
import { getCreatedByIdFromExtra } from "@/lib/explore/creator-from-extra";
import { FINANCE_LONG_HORIZON_PROJECT } from "@/lib/project-lifecycle-by-env-report";
import { getTaskLifecycleStatusFromExtra } from "@/lib/task-lifecycle";

export const FINANCE_LH_ENV = "finance-lh";
export const FINANCE_LH_WORKLOAD_DEFAULT_CUTOFF = "2026-05-14";

export type FinanceLhWorkloadTierRow = {
  label: string;
  people: number;
  tasks: number;
  pctOfVolume: number;
};

export type FinanceLhWorkloadSlice = {
  totalTasks: number;
  uniqueAuthors: number;
  topAuthorLabel: string;
  topAuthorCount: number;
  topAuthorPct: number;
  top10Pct: number;
  medianPerAuthor: number;
  gini: number;
  hhi: number;
  powerAuthors: number;
  powerAuthorVolumePct: number;
  tiers: FinanceLhWorkloadTierRow[];
  topAuthors: Array<{ label: string; count: number; pct: number }>;
};

export type FinanceLhAuthorCrosswalk = {
  label: string;
  authorKey: string;
  created: number;
  production: number;
  productionRatePct: number | null;
};

export type FinanceLhWorkloadReport = {
  generatedAtIso: string;
  cutoffDate: string;
  projectKey: string;
  envKey: string;
  created: FinanceLhWorkloadSlice & {
    lifecycle: Array<{ status: string; count: number; pct: number }>;
    authorsWithNoProduction: number;
  };
  production: FinanceLhWorkloadSlice;
  prodPctOfCreated: number;
  authorsWithProduction: number;
  topAuthorsCrosswalk: FinanceLhAuthorCrosswalk[];
  takeaway: string;
};

type PromptRow = {
  extra: unknown;
  sourceCreated: Date | null;
};

function authorKeyFromExtra(extra: unknown): string {
  const id = getCreatedByIdFromExtra(extra);
  if (id) return id;
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return "";
  const row = extra as Record<string, unknown>;
  const name = typeof row.created_by_name === "string" ? row.created_by_name.trim() : "";
  const email =
    typeof row.created_by_email === "string" ? row.created_by_email.trim() : "";
  return name || email || "";
}

function resolveLabel(
  key: string,
  nameByUserId: Map<string, string>,
): string {
  if (!key) return "Unknown";
  return nameByUserId.get(key.toLowerCase()) ?? key;
}

function giniCoefficient(counts: number[]): number {
  if (counts.length <= 1) return 0;
  const sorted = [...counts].sort((a, b) => a - b);
  const total = sorted.reduce((sum, n) => sum + n, 0);
  if (total <= 0) return 0;
  let sum = 0;
  for (let i = 0; i < sorted.length; i++) {
    sum += (2 * (i + 1) - sorted.length - 1) * sorted[i]!;
  }
  return sum / (sorted.length * total);
}

function hhi(counts: number[], total: number): number {
  if (total <= 0) return 0;
  return Math.round(
    counts.reduce((sum, c) => sum + (c / total) ** 2, 0) * 10_000,
  );
}

function buildTiers(counts: number[]): FinanceLhWorkloadTierRow[] {
  const total = counts.reduce((sum, c) => sum + c, 0);
  const people = (min: number, max: number) =>
    counts.filter((c) => c >= min && c <= max).length;
  const tasks = (min: number, max: number) =>
    counts.filter((c) => c >= min && c <= max).reduce((sum, c) => sum + c, 0);
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);

  const defs: Array<{ label: string; min: number; max: number }> = [
    { label: "21+ tasks", min: 21, max: Number.MAX_SAFE_INTEGER },
    { label: "11–20 tasks", min: 11, max: 20 },
    { label: "6–10 tasks", min: 6, max: 10 },
    { label: "2–5 tasks", min: 2, max: 5 },
    { label: "1 task", min: 1, max: 1 },
  ];

  return defs
    .map((def) => {
      const p = people(def.min, def.max);
      const t = tasks(def.min, def.max);
      if (p === 0 && t === 0) return null;
      return {
        label: `${def.label} (${p} people)`,
        people: p,
        tasks: t,
        pctOfVolume: pct(t),
      };
    })
    .filter((row): row is FinanceLhWorkloadTierRow => row != null);
}

function analyzeSlice(
  authorCounts: Map<string, number>,
  nameByUserId: Map<string, string>,
): FinanceLhWorkloadSlice {
  const entries = [...authorCounts.entries()]
    .map(([key, count]) => ({ key, label: resolveLabel(key, nameByUserId), count }))
    .sort((a, b) => b.count - a.count);
  const counts = entries.map((e) => e.count);
  const total = counts.reduce((sum, c) => sum + c, 0);
  const top = entries[0];
  const top10 = entries.slice(0, 10).reduce((sum, e) => sum + e.count, 0);
  const vol21 = counts.filter((c) => c >= 21).reduce((sum, c) => sum + c, 0);
  const sorted = [...counts].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;

  return {
    totalTasks: total,
    uniqueAuthors: entries.length,
    topAuthorLabel: top?.label ?? "—",
    topAuthorCount: top?.count ?? 0,
    topAuthorPct: total > 0 && top ? Math.round((top.count / total) * 1000) / 10 : 0,
    top10Pct: total > 0 ? Math.round((top10 / total) * 1000) / 10 : 0,
    medianPerAuthor: median,
    gini: Math.round(giniCoefficient(counts) * 1000) / 1000,
    hhi: hhi(counts, total),
    powerAuthors: counts.filter((c) => c >= 21).length,
    powerAuthorVolumePct: total > 0 ? Math.round((vol21 / total) * 1000) / 10 : 0,
    tiers: buildTiers(counts),
    topAuthors: entries.slice(0, 15).map((e) => ({
      label: e.label,
      count: e.count,
      pct: total > 0 ? Math.round((e.count / total) * 1000) / 10 : 0,
    })),
  };
}

function lifecycleBreakdown(
  rows: PromptRow[],
): Array<{ status: string; count: number; pct: number }> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const status =
      getTaskLifecycleStatusFromExtra(row.extra)?.toLowerCase() ?? "(unset)";
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const total = rows.length;
  return [...counts.entries()]
    .map(([status, count]) => ({
      status,
      count,
      pct: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count);
}

export async function buildFinanceLhWorkloadReport(
  prisma: PrismaClient,
  opts: {
    cutoffDate?: string;
    nameByUserId?: Map<string, string>;
  } = {},
): Promise<FinanceLhWorkloadReport> {
  const cutoffDate = opts.cutoffDate ?? FINANCE_LH_WORKLOAD_DEFAULT_CUTOFF;
  const cutoff = new Date(`${cutoffDate}T00:00:00.000Z`);

  const rows = await prisma.prompt.findMany({
    where: {
      projectKey: FINANCE_LONG_HORIZON_PROJECT,
      envKey: FINANCE_LH_ENV,
      sourceCreated: { gte: cutoff },
    },
    select: { extra: true, sourceCreated: true },
  });

  const nameByUserId = opts.nameByUserId ?? new Map<string, string>();
  const createdCounts = new Map<string, number>();
  const productionCounts = new Map<string, number>();

  for (const row of rows) {
    const key = authorKeyFromExtra(row.extra);
    const author = key || "__unknown__";
    createdCounts.set(author, (createdCounts.get(author) ?? 0) + 1);
    const lifecycle = getTaskLifecycleStatusFromExtra(row.extra);
    if (lifecycle?.toLowerCase() === "production") {
      productionCounts.set(author, (productionCounts.get(author) ?? 0) + 1);
    }
  }

  const created = analyzeSlice(createdCounts, nameByUserId);
  const production = analyzeSlice(productionCounts, nameByUserId);

  let authorsWithNoProduction = 0;
  for (const key of createdCounts.keys()) {
    if (!productionCounts.has(key) || (productionCounts.get(key) ?? 0) === 0) {
      authorsWithNoProduction += 1;
    }
  }

  const topAuthorsCrosswalk = [...createdCounts.entries()]
    .map(([key, createdCount]) => {
      const prodCount = productionCounts.get(key) ?? 0;
      return {
        label: resolveLabel(key, nameByUserId),
        authorKey: key,
        created: createdCount,
        production: prodCount,
        productionRatePct:
          createdCount > 0
            ? Math.round((prodCount / createdCount) * 1000) / 10
            : null,
      };
    })
    .sort((a, b) => b.created - a.created)
    .slice(0, 20);

  const prodPctOfCreated =
    created.totalTasks > 0
      ? Math.round((production.totalTasks / created.totalTasks) * 1000) / 10
      : 0;

  const takeaway =
    `Created volume is spread across ${created.uniqueAuthors} authors (top writer ${created.topAuthorPct}% of ${created.totalTasks} tasks). ` +
    `Production is ${production.totalTasks} tasks (${prodPctOfCreated}% of created), somewhat more concentrated (top 10 = ${production.top10Pct}%) but still without a dominant author (max ${production.topAuthorCount} production tasks). ` +
    `${authorsWithNoProduction} authors have created tasks in this window with none in production yet.`;

  return {
    generatedAtIso: new Date().toISOString(),
    cutoffDate,
    projectKey: FINANCE_LONG_HORIZON_PROJECT,
    envKey: FINANCE_LH_ENV,
    created: {
      ...created,
      lifecycle: lifecycleBreakdown(rows),
      authorsWithNoProduction,
    },
    production,
    prodPctOfCreated,
    authorsWithProduction: productionCounts.size,
    topAuthorsCrosswalk,
    takeaway,
  };
}
