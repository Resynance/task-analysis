import type { PrismaClient } from "@/generated/prisma/client";
import type { FleetUserEvalTaskRow } from "@/lib/fleet-user-eval-tasks";

export type FleetTaskIngestStatus = "ingested" | "missing";

export type FleetUserEvalTaskWithIngest = FleetUserEvalTaskRow & {
  ingestStatus: FleetTaskIngestStatus;
  /** Local `Prompt.id` when ingested (for linking in this app). */
  localPromptId: string | null;
};

export type PromptIngestLookup = {
  bySourceId: Map<string, string>;
  bySourceKey: Map<string, string>;
};

export async function loadPromptIngestLookup(
  prisma: PrismaClient,
): Promise<PromptIngestLookup> {
  const prompts = await prisma.prompt.findMany({
    select: { id: true, sourceId: true, sourceKey: true },
  });

  const bySourceId = new Map<string, string>();
  const bySourceKey = new Map<string, string>();

  for (const prompt of prompts) {
    if (prompt.sourceId?.trim()) {
      bySourceId.set(prompt.sourceId.trim().toLowerCase(), prompt.id);
    }
    if (prompt.sourceKey?.trim()) {
      bySourceKey.set(prompt.sourceKey.trim().toLowerCase(), prompt.id);
    }
  }

  return { bySourceId, bySourceKey };
}

export function resolveFleetTaskIngestStatus(
  task: FleetUserEvalTaskRow,
  lookup: PromptIngestLookup,
): Pick<FleetUserEvalTaskWithIngest, "ingestStatus" | "localPromptId"> {
  const byId = lookup.bySourceId.get(task.id.trim().toLowerCase());
  if (byId) {
    return { ingestStatus: "ingested", localPromptId: byId };
  }

  const key = task.key?.trim().toLowerCase();
  if (key) {
    const byKey = lookup.bySourceKey.get(key);
    if (byKey) {
      return { ingestStatus: "ingested", localPromptId: byKey };
    }
  }

  return { ingestStatus: "missing", localPromptId: null };
}

export function annotateFleetTasksWithIngestStatus(
  tasks: FleetUserEvalTaskRow[],
  lookup: PromptIngestLookup,
): FleetUserEvalTaskWithIngest[] {
  return tasks.map((task) => ({
    ...task,
    ...resolveFleetTaskIngestStatus(task, lookup),
  }));
}

export function summarizeFleetTaskIngest(tasks: FleetUserEvalTaskWithIngest[]): {
  ingestedCount: number;
  missingCount: number;
} {
  let ingestedCount = 0;
  let missingCount = 0;
  for (const task of tasks) {
    if (task.ingestStatus === "ingested") ingestedCount += 1;
    else missingCount += 1;
  }
  return { ingestedCount, missingCount };
}
