import { describe, expect, it } from "vitest";
import type { WriterQualityFlaggedWriter } from "@/lib/writer-quality-analysis-types";
import {
  relevantTaskIdsFromWriter,
} from "@/lib/writer-quality-analysis-offboarding-import";

function writer(
  overrides: Partial<WriterQualityFlaggedWriter> = {},
): WriterQualityFlaggedWriter {
  return {
    key: "writer-1",
    displayLabel: "Jane Writer",
    email: "jane@example.com",
    userId: "user-1",
    userKey: "id:user-1",
    encodedUserKey: "id%3Auser-1",
    matchedInUsersJson: true,
    flagCount: 2,
    latestFlagIso: "2026-01-01T00:00:00.000Z",
    slackMentions: [],
    flagEvents: [{ tsIso: "2026-01-01T00:00:00.000Z", textExcerpt: "Quality alert" }],
    tasksLast7Days: [
      {
        id: "prompt-1",
        sourceKey: "task_abc123",
        projectKey: "proj",
        envKey: "prod",
        envLabel: "Production",
        score: "POOR",
        lifecycleStatus: "completed",
        lifecycleLabel: "Completed",
        createdAtIso: "2026-01-01T00:00:00.000Z",
        sourceCreatedIso: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "prompt-2",
        sourceKey: null,
        projectKey: "proj",
        envKey: "prod",
        envLabel: "Production",
        score: null,
        lifecycleStatus: null,
        lifecycleLabel: "No status (legacy)",
        createdAtIso: "2026-01-02T00:00:00.000Z",
        sourceCreatedIso: null,
      },
    ],
    taskCountLast7Days: 2,
    ...overrides,
  };
}

describe("writer-quality-analysis-offboarding-import", () => {
  it("collects source keys and falls back to prompt ids", () => {
    expect(relevantTaskIdsFromWriter(writer())).toEqual([
      "task_abc123",
      "prompt-2",
    ]);
  });
});
