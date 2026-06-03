import { describe, expect, it } from "vitest";
import type { RecentOnboardPromptSummary, RecentOnboardSummary } from "@/lib/recent-onboards-analysis";

// Test helpers mirror index logic in new-users-feedback-report.ts
function normalizeTaskKey(value: string): string {
  return value.trim().toLowerCase();
}

function taskKeysForPrompt(prompt: RecentOnboardPromptSummary): string[] {
  const keys: string[] = [];
  if (prompt.sourceKey?.trim()) keys.push(normalizeTaskKey(prompt.sourceKey));
  if (prompt.sourceId?.trim()) keys.push(normalizeTaskKey(prompt.sourceId));
  return [...new Set(keys)];
}

function buildPromptTaskIndex(
  summaries: RecentOnboardSummary[],
): Map<string, { promptId: string }> {
  const index = new Map<string, { promptId: string }>();
  for (const summary of summaries) {
    for (const prompt of summary.prompts) {
      for (const key of taskKeysForPrompt(prompt)) {
        index.set(key, { promptId: prompt.id });
      }
    }
  }
  return index;
}

function prompt(
  id: string,
  sourceKey: string | null,
  sourceId: string | null = null,
): RecentOnboardPromptSummary {
  return {
    id,
    sourceKey,
    sourceId,
    projectKey: "tryouts",
    envKey: "quickbooks",
    score: null,
    taskModality: null,
    analyzedAtIso: null,
    lifecycleStatus: "staging",
    lifecycleLabel: "staging",
    sourceCreatedIso: "2026-05-01T00:00:00.000Z",
    createdAtIso: "2026-05-01T00:00:00.000Z",
  };
}

describe("new users feedback task index", () => {
  it("matches feedback task_key to prompt sourceKey case-insensitively", () => {
    const summaries: RecentOnboardSummary[] = [
      {
        email: "writer@example.com",
        rowNumber: 1,
        dateJoinedLabel: null,
        dateJoinedIso: "2026-05-10",
        userId: "u1",
        userKey: "id:u1",
        encodedUserKey: "id-u1",
        displayName: "Writer",
        feedbackCount: 0,
        prompts: [prompt("p1", "TASK-ABC", null)],
        scores: {
          total: 1,
          scored: 0,
          pending: 1,
          excellent: 0,
          average: 0,
          poor: 0,
          pruned: 0,
          classified: 0,
          poorPercent: null,
        },
        latestTaskIso: null,
        projectCounts: [],
        environmentCounts: [],
        lifecycleCounts: [],
      },
    ];

    const index = buildPromptTaskIndex(summaries);
    expect(index.get("task-abc")?.promptId).toBe("p1");
    expect(index.get("task-abc".toUpperCase())).toBeUndefined();
    expect(index.get(normalizeTaskKey("TASK-ABC"))?.promptId).toBe("p1");
  });

  it("indexes both sourceKey and sourceId", () => {
    const summaries: RecentOnboardSummary[] = [
      {
        email: "w@x.com",
        rowNumber: 1,
        dateJoinedLabel: null,
        dateJoinedIso: "2026-05-10",
        userId: "u2",
        userKey: null,
        encodedUserKey: null,
        displayName: null,
        feedbackCount: 0,
        prompts: [prompt("p2", "key-a", "id-b")],
        scores: {
          total: 1,
          scored: 0,
          pending: 1,
          excellent: 0,
          average: 0,
          poor: 0,
          pruned: 0,
          classified: 0,
          poorPercent: null,
        },
        latestTaskIso: null,
        projectCounts: [],
        environmentCounts: [],
        lifecycleCounts: [],
      },
    ];

    const index = buildPromptTaskIndex(summaries);
    expect(index.get("key-a")?.promptId).toBe("p2");
    expect(index.get("id-b")?.promptId).toBe("p2");
  });
});
