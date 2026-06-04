import { describe, expect, it } from "vitest";
import {
  annotateFleetTasksWithIngestStatus,
  resolveFleetTaskIngestStatus,
  summarizeFleetTaskIngest,
} from "@/lib/offboarding-fleet-task-ingest";
import type { FleetUserEvalTaskRow } from "@/lib/fleet-user-eval-tasks";

const task: FleetUserEvalTaskRow = {
  id: "fleet-uuid-1",
  key: "TASK-100",
  task_lifecycle_status: "published",
  created_at: null,
  env_key: null,
  task_project_target_id: null,
  project_id: null,
  project_name: null,
  project_key: null,
  taskScenarioId: null,
  scenarioTitle: null,
  userStory: null,
  hasQaFeedback: false,
};

describe("offboarding fleet task ingest", () => {
  it("matches by Fleet task id (sourceId)", () => {
    const lookup = {
      bySourceId: new Map([["fleet-uuid-1", "local-cuid"]]),
      bySourceKey: new Map(),
    };
    expect(resolveFleetTaskIngestStatus(task, lookup)).toEqual({
      ingestStatus: "ingested",
      localPromptId: "local-cuid",
    });
  });

  it("falls back to task key (sourceKey)", () => {
    const lookup = {
      bySourceId: new Map(),
      bySourceKey: new Map([["task-100", "local-by-key"]]),
    };
    expect(resolveFleetTaskIngestStatus(task, lookup)).toEqual({
      ingestStatus: "ingested",
      localPromptId: "local-by-key",
    });
  });

  it("marks missing when no local prompt", () => {
    const lookup = { bySourceId: new Map(), bySourceKey: new Map() };
    expect(resolveFleetTaskIngestStatus(task, lookup).ingestStatus).toBe("missing");
  });

  it("summarizes counts", () => {
    const lookup = {
      bySourceId: new Map([["fleet-uuid-1", "a"]]),
      bySourceKey: new Map(),
    };
    const annotated = annotateFleetTasksWithIngestStatus(
      [task, { ...task, id: "other" }],
      lookup,
    );
    expect(summarizeFleetTaskIngest(annotated)).toEqual({
      ingestedCount: 1,
      missingCount: 1,
    });
  });
});
