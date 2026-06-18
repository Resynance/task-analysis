import { isProductionLifecycleFromPromptExtra } from "@/lib/task-lifecycle";
import { isTryoutsImportProject } from "@/lib/task-project";

/** Alignment includes only explicit production lifecycle tasks (not draft, discarded, or unset). */
export function isTaskUserStoryAlignmentScopedRow(input: {
  extra: unknown;
  projectKey: string;
}): boolean {
  return (
    isProductionLifecycleFromPromptExtra(input.extra) &&
    !isTryoutsImportProject(input.projectKey)
  );
}
