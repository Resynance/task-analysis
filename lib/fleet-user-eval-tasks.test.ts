import { describe, expect, it } from "vitest";
import {
  flattenFleetUserEvalTask,
  flattenFleetUserEvalTaskDetail,
} from "@/lib/fleet-user-eval-tasks";

describe("flattenFleetUserEvalTask", () => {
  it("maps nested project and version fields", () => {
    const flat = flattenFleetUserEvalTask({
      id: "task-1",
      key: "TASK-42",
      task_lifecycle_status: "published",
      created_at: "2026-01-01T00:00:00Z",
      task_project_target_id: "tgt-1",
      eval_task_versions: { env_key: "harbor" },
      task_project_targets: {
        id: "tgt-1",
        project_id: "proj-1",
        task_projects: { id: "proj-1", name: "Demo", project_key: "DEMO" },
      },
    });
    expect(flat).toMatchObject({
      id: "task-1",
      key: "TASK-42",
      env_key: "harbor",
      project_name: "Demo",
      project_key: "DEMO",
    });
  });

  it("includes full version and task fields on detail flatten", () => {
    const flat = flattenFleetUserEvalTaskDetail({
      id: "task-1",
      key: "TASK-42",
      created_by: "user-abc",
      task_modality: "computer_use",
      team_id: "team-1",
      task_lifecycle_status: "production",
      eval_task_versions: {
        id: "ver-1",
        env_key: "harbor",
        prompt: "Do the thing",
        version_no: 3,
        metadata: { verifier_key: "vk-1" },
        factual_answer: null,
      },
    });
    expect(flat).toMatchObject({
      id: "task-1",
      evalVersionId: "ver-1",
      prompt: "Do the thing",
      versionNo: 3,
      env_key: "harbor",
      taskModality: "computer_use",
      createdBy: "user-abc",
      teamId: "team-1",
      metadata: { verifier_key: "vk-1" },
    });
  });
});
