import type { PromptScore } from "@/generated/prisma/enums";
import type { FleetPassAtKRunStats } from "@/lib/fleet-pass-at-k";
import type { ProjectFilter } from "@/lib/task-project";

export type PassAtKReportEntry = {
  promptId: string;
  sourceId: string | null;
  sourceKey: string | null;
  projectKey: string;
  envKey: string | null;
  lifecycleStatus: string | null;
  rubricScore: PromptScore | null;
  passAtKScore: number | null;
  runStats: FleetPassAtKRunStats | null;
  passAtKFetchedAtIso: string | null;
  bodyPreview: string;
};

export type PassAtKReportAggregate = {
  totalPrompts: number;
  withPassAtK: number;
  productionCount: number;
  productionWithPassAtK: number;
  avgPassAtK: number | null;
  avgPassAtKProduction: number | null;
};

export type PassAtKReport = {
  projectFilter: ProjectFilter;
  lifecycleFilter: PassAtKLifecycleFilter;
  entries: PassAtKReportEntry[];
  aggregate: PassAtKReportAggregate;
  lastFetchedAtIso: string | null;
  missingFetchCount: number;
};

export type PassAtKLifecycleFilter = "all" | "production";

export function parsePassAtKLifecycleFilter(
  raw: Record<string, string | string[] | undefined>,
): PassAtKLifecycleFilter {
  const v = typeof raw.lifecycle === "string" ? raw.lifecycle.trim().toLowerCase() : "";
  return v === "production" ? "production" : "all";
}
