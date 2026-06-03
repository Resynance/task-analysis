import { describe, expect, it } from "vitest";
import {
  authenticityMetaFromPromptRow,
  enrichAuthenticityTaskResultsFromPromptRows,
} from "@/lib/user-task-authenticity-task-meta";
import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

function bareTask(id: string): UserTaskAuthenticityTaskResult {
  return {
    id,
    sourceIndex: 0,
    title: null,
    createdBy: "user-1",
    project: null,
    environment: null,
    createdAtIso: null,
    aht: null,
    text: "Prompt text",
    textPreview: "Prompt text",
    deterministicScore: 10,
    risk: "low",
    signals: [],
    nearestNeighbor: null,
    templateGroupSize: 1,
    llm: null,
    llmReviews: [],
  };
}

describe("user-task-authenticity-task-meta", () => {
  it("reads project, environment, and created date from prompt rows", () => {
    const meta = authenticityMetaFromPromptRow({
      id: "cuid-1",
      sourceId: "task-uuid",
      sourceKey: "TASK-100",
      projectKey: "finance-lh",
      envKey: null,
      extra: {
        project_name: "Finance Long Horizon",
        created_at: "2026-02-15T12:00:00.000Z",
        eval_task_versions: { env_key: "harbor" },
      },
      sourceCreated: new Date("2026-02-15T12:00:00.000Z"),
      createdAt: new Date("2026-03-01T00:00:00.000Z"),
    });

    expect(meta).toEqual({
      project: "Finance Long Horizon (finance-lh)",
      environment: "harbor",
      createdAtIso: "2026-02-15T12:00:00.000Z",
    });
  });

  it("enriches cached authenticity tasks by source key", () => {
    const enriched = enrichAuthenticityTaskResultsFromPromptRows(
      [bareTask("TASK-100")],
      [
        {
          id: "cuid-1",
          sourceId: "task-uuid",
          sourceKey: "TASK-100",
          projectKey: "finance-lh",
          envKey: "harbor",
          extra: {
            project_name: "Finance Long Horizon",
            created_at: "2026-02-15T12:00:00.000Z",
          },
          sourceCreated: new Date("2026-02-15T12:00:00.000Z"),
          createdAt: new Date("2026-03-01T00:00:00.000Z"),
        },
      ],
    );

    expect(enriched[0]).toMatchObject({
      project: "Finance Long Horizon (finance-lh)",
      environment: "harbor",
      createdAtIso: "2026-02-15T12:00:00.000Z",
    });
  });
});
