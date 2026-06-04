import { describe, expect, it } from "vitest";
import {
  annotateFleetFeedbackWithIngestStatus,
  fleetFeedbackSourceId,
  fleetProvidedFeedbackToImportRow,
  summarizeFleetFeedbackIngest,
} from "@/lib/offboarding-fleet-feedback-ingest";
import type { FleetUserProvidedQaFeedbackRow } from "@/lib/fleet-user-provided-feedback";

function sampleRow(
  overrides: Partial<FleetUserProvidedQaFeedbackRow> = {},
): FleetUserProvidedQaFeedbackRow {
  return {
    kind: "feedback",
    id: 1112151,
    createdAt: "2026-05-27T15:43:28.135168+00:00",
    feedbackContent: "Task approved by QA reviewer",
    isPositive: true,
    isAdmin: false,
    isSystem: false,
    createdBy: "6fb01142-0cd6-42da-a4b9-d4689201506e",
    rejectionReasonLabel: null,
    promptQualityRating: "top_10",
    evalTaskId: "1a58a747-329c-4b78-97b2-cfaa7e59c56b",
    taskKey: "task_qz8jqb9swugd_n_1779815770041_jsedy6898",
    taskLifecycleStatus: "production",
    projectName: "FosHR Tryout",
    projectKey: "fos-hr",
    taskScenarioId: null,
    scenarioTitle: null,
    userStory: null,
    envKey: null,
    feedbackData: { prompt_quality_rating: "top_10" },
    qaToolUseWorkflow: null,
    proposedPromptChanges: null,
    proposedVerifierChanges: null,
    ...overrides,
  };
}

describe("offboarding fleet feedback ingest", () => {
  it("uses Fleet numeric id as sourceFeedbackId string", () => {
    expect(fleetFeedbackSourceId(1112151)).toBe("1112151");
  });

  it("annotates ingest status from lookup", () => {
    const lookup = new Map([["1112151", "local-cuid-1"]]);
    const [row] = annotateFleetFeedbackWithIngestStatus([sampleRow()], lookup);
    expect(row.ingestStatus).toBe("ingested");
    expect(row.localFeedbackId).toBe("local-cuid-1");
  });

  it("maps Fleet row to Prisma import shape", () => {
    const imported = fleetProvidedFeedbackToImportRow(
      sampleRow({
        taskScenarioId: 18973,
        scenarioTitle: "Demo scenario",
        userStory: "As a user, I want …",
      }),
      {
      userId: "6fb01142-0cd6-42da-a4b9-d4689201506e",
      displayName: "Nicholas Doherty",
      email: "nicholasdoherty95@gmail.com",
    });
    expect(imported).toMatchObject({
      sourceFeedbackId: "1112151",
      body: "Task approved by QA reviewer",
      taskId: "1a58a747-329c-4b78-97b2-cfaa7e59c56b",
      taskKey: "task_qz8jqb9swugd_n_1779815770041_jsedy6898",
      createdById: "6fb01142-0cd6-42da-a4b9-d4689201506e",
      projectKey: "fos-hr",
      extra: {
        task_scenario_id: 18973,
        scenario_title: "Demo scenario",
        user_story: "As a user, I want …",
      },
    });
  });

  it("skips empty feedback bodies", () => {
    const imported = fleetProvidedFeedbackToImportRow(
      sampleRow({ feedbackContent: "  " }),
      { userId: "u1", displayName: null, email: null },
    );
    expect(imported).toBeNull();
  });

  it("summarizes ingest counts", () => {
    const summary = summarizeFleetFeedbackIngest([
      { ingestStatus: "ingested", localFeedbackId: "a" } as never,
      { ingestStatus: "missing", localFeedbackId: null } as never,
    ]);
    expect(summary).toEqual({ ingestedCount: 1, missingCount: 1 });
  });
});
