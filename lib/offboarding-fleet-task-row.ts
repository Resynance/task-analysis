import type { ImportedPromptTaskRow } from "@/lib/dataset/import-prompts-json";
import type { TaskRow } from "@/lib/dataset/prompts-json";
import { projectKeyFromFleetTask } from "@/lib/offboarding-fleet-project-key";
import type { FleetUserEvalTaskDetailRow } from "@/lib/fleet-user-eval-tasks";
import { isDiscardedTaskLifecycleStatus } from "@/lib/task-lifecycle";

/** Stored when Fleet has no version prompt for a discarded task (metadata-only ingest). */
export const DISCARDED_TASK_PLACEHOLDER_PROMPT =
  "[Discarded task — prompt text not available in Fleet]";

export function fleetTaskToImportedPromptRow(
  task: FleetUserEvalTaskDetailRow,
  input: {
    userId: string;
    displayName: string | null;
    email: string | null;
    teamId: string | null;
  },
): ImportedPromptTaskRow | null {
  let prompt = task.prompt?.trim() ?? "";
  if (!prompt && isDiscardedTaskLifecycleStatus(task.task_lifecycle_status)) {
    prompt = DISCARDED_TASK_PLACEHOLDER_PROMPT;
  }
  if (!prompt) return null;

  const envKey = task.env_key?.trim() || undefined;
  const createdAt = task.created_at?.trim();
  if (!createdAt) return null;

  const key = task.key?.trim() || task.id;
  const authorId = (task.createdBy?.trim() || input.userId).toLowerCase();

  const row: TaskRow = {
    id: task.id,
    key,
    created_at: createdAt,
    created_by: authorId,
    created_by_name: input.displayName ?? undefined,
    created_by_email: input.email ?? undefined,
    task_lifecycle_status: task.task_lifecycle_status ?? undefined,
    task_modality: task.taskModality ?? undefined,
    team_id: task.teamId ?? input.teamId ?? undefined,
    task_project_target_id: task.task_project_target_id ?? undefined,
    project_name: task.project_name?.trim() || undefined,
    project_key: task.project_key?.trim() || undefined,
    project_id: task.project_id?.trim() || undefined,
    task_scenario_id: task.taskScenarioId ?? undefined,
    scenario_title: task.scenarioTitle ?? undefined,
    user_story: task.userStory ?? undefined,
    revision_writer_notes: task.writerNotes?.trim() || undefined,
    revision_writer_notes_by_version: task.revisionWriterNotes?.length
      ? task.revisionWriterNotes.map((entry) => ({
          version_no: entry.versionNo,
          notes: entry.notes,
        }))
      : undefined,
    eval_task_versions: {
      id: task.evalVersionId ?? `${task.id}:eval`,
      prompt,
      env_key: envKey,
      version_no: task.versionNo ?? undefined,
      metadata: task.metadata ?? undefined,
      factual_answer: task.factualAnswer ?? undefined,
    },
  };

  return {
    row,
    projectKey: projectKeyFromFleetTask(task),
  };
}
