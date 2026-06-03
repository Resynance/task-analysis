import { describe, expect, it } from "vitest";
import { buildExtra } from "@/lib/dataset/prompts-json";
import { fleetTaskToImportedPromptRow } from "@/lib/offboarding-fleet-task-row";
import type { FleetUserEvalTaskDetailRow } from "@/lib/fleet-user-eval-tasks";

const fleetTask: FleetUserEvalTaskDetailRow = {
  id: "task-uuid",
  key: "TASK-100",
  task_lifecycle_status: "production",
  created_at: "2026-02-15T12:00:00.000Z",
  env_key: "harbor",
  task_project_target_id: "target-1",
  project_id: "proj-1",
  project_name: "Finance Long Horizon",
  project_key: "finance-lh",
  evalVersionId: "ver-1",
  prompt: "Do the thing",
  versionNo: 2,
  metadata: { verifier_key: "vk-1" },
  factualAnswer: null,
  taskModality: "computer_use",
  createdBy: "user-abc",
  teamId: "team-1",
};

describe("fleetTaskToImportedPromptRow", () => {
  it("maps project, environment, and created date for prompt ingest", () => {
    const imported = fleetTaskToImportedPromptRow(fleetTask, {
      userId: "user-abc",
      displayName: "Ada Lovelace",
      email: "ada@example.com",
      teamId: "team-1",
    });

    expect(imported).not.toBeNull();
    expect(imported?.projectKey).toBe("finance-lh");
    expect(imported?.row).toMatchObject({
      created_at: "2026-02-15T12:00:00.000Z",
      project_name: "Finance Long Horizon",
      project_key: "finance-lh",
      project_id: "proj-1",
      eval_task_versions: {
        env_key: "harbor",
        prompt: "Do the thing",
      },
    });

    const extra = buildExtra(imported!.row, imported!.projectKey);
    expect(extra).toMatchObject({
      created_at: "2026-02-15T12:00:00.000Z",
      project_name: "Finance Long Horizon",
      project_key: "finance-lh",
      project_id: "proj-1",
      eval_task_versions: {
        env_key: "harbor",
      },
    });
  });

  it("uses task-level env_key when version embed has no env", () => {
    const imported = fleetTaskToImportedPromptRow(
      {
        ...fleetTask,
        env_key: "quickbooks",
      },
      {
        userId: "user-abc",
        displayName: null,
        email: null,
        teamId: null,
      },
    );

    expect(imported?.row.eval_task_versions?.env_key).toBe("quickbooks");
  });
});
