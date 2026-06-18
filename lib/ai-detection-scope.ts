import type { PromptLibraryMetaRow } from "@/lib/prompt-library-page";
import { isProductionLifecycleFromPromptExtra } from "@/lib/task-lifecycle";
import { isTryoutsImportProject } from "@/lib/task-project";

export function promptCreatedAt(row: Pick<PromptLibraryMetaRow, "sourceCreated" | "createdAt">): Date {
  return row.sourceCreated ?? row.createdAt;
}

export function isAiDetectionScopedRow(input: {
  extra: unknown;
  projectKey: string;
  sourceCreated: Date | null;
  createdAt: Date;
  windowStart: Date;
  windowEnd: Date;
}): boolean {
  if (isTryoutsImportProject(input.projectKey)) return false;
  if (!isProductionLifecycleFromPromptExtra(input.extra)) return false;
  const at = promptCreatedAt(input);
  return at >= input.windowStart && at <= input.windowEnd;
}
