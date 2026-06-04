import { describe, expect, it } from "vitest";
import type { FleetUserEvalTaskWithIngest } from "@/lib/offboarding-fleet-task-ingest";

function selectQaReviewedFleetTasks(
  tasks: FleetUserEvalTaskWithIngest[],
  maxTasks: number,
): FleetUserEvalTaskWithIngest[] {
  return [...tasks]
    .filter((task) => task.hasQaFeedback === true)
    .sort((a, b) => {
      const aT = a.created_at ? Date.parse(a.created_at) : 0;
      const bT = b.created_at ? Date.parse(b.created_at) : 0;
      return bT - aT;
    })
    .slice(0, maxTasks);
}

const baseTask = (): FleetUserEvalTaskWithIngest => ({
  id: "task-1",
  key: "TASK-1",
  task_lifecycle_status: "staging",
  created_at: "2026-01-01T00:00:00.000Z",
  env_key: "harbor",
  task_project_target_id: null,
  project_id: null,
  project_name: null,
  project_key: null,
  taskScenarioId: null,
  scenarioTitle: null,
  userStory: null,
  hasQaFeedback: false,
  ingestStatus: "missing",
  localPromptId: null,
});

describe("extended authenticity task selection", () => {
  it("keeps QA-reviewed tasks in recency order regardless of lifecycle", () => {
    const selected = selectQaReviewedFleetTasks(
      [
        { ...baseTask(), id: "old-reviewed", created_at: "2026-01-01T00:00:00.000Z", hasQaFeedback: true },
        { ...baseTask(), id: "new-production", created_at: "2026-05-01T00:00:00.000Z", task_lifecycle_status: "production", hasQaFeedback: true },
        { ...baseTask(), id: "new-unreviewed", created_at: "2026-06-01T00:00:00.000Z", hasQaFeedback: false },
      ],
      30,
    );

    expect(selected.map((task) => task.id)).toEqual(["new-production", "old-reviewed"]);
  });
});
