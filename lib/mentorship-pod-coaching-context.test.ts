import { describe, expect, it } from "vitest";
import {
  buildMentorshipPodCoachingContextBlock,
  collectPodCoachingFeedbackSamples,
} from "@/lib/mentorship-pod-coaching-context";
import type { PodMenteeActivityBundle } from "@/lib/mentorship-metrics";

const matcher = {
  rawKey: "email:ada@example.com",
  matchKeys: new Set(["email:ada@example.com"]),
  matchesPrompt: () => true,
  matchesAuthorKeys: (keys: Set<string>) => keys.has("email:ada@example.com"),
};

const bundle: PodMenteeActivityBundle = {
  feedbackRows: [],
  promptMeta: [
    {
      id: "p1",
      projectKey: "proj",
      envKey: null,
      guidelineId: "g1",
      extra: {
        created_by: "u1",
        created_by_email: "ada@example.com",
        task_lifecycle_status: "production",
      },
      createdAt: new Date("2026-05-10T00:00:00.000Z"),
      analyzedAt: null,
      score: null,
      rationale: null,
      sourceKey: "task-a",
      sourceId: null,
      taskModality: null,
      sourceCreated: null,
    },
  ],
  menteeMatchers: [matcher],
  feedbackTaskKeys: (r) => (r.taskKey ? [r.taskKey.toLowerCase()] : []),
};

describe("mentorship-pod-coaching-context", () => {
  it("builds context with mentee metrics and feedback samples", () => {
    const nameByUserId = new Map<string, string>();
    const block = buildMentorshipPodCoachingContextBlock({
      bundle,
      nameByUserId,
      slack: null,
      feedbackSamples: collectPodCoachingFeedbackSamples(bundle, nameByUserId, [
        {
          body: "Task needs clearer success criteria.",
          extra: { is_positive: false },
          createdById: null,
          createdByName: null,
          createdByEmail: "ada@example.com",
          createdAt: new Date("2026-05-11T00:00:00.000Z"),
          sourceCreated: null,
        },
      ]),
    });

    expect(block).toContain("All time");
    expect(block).toContain("Last 30 days");
    expect(block).toContain("ada@example.com");
    expect(block).toContain("Production: 1");
    expect(block).toContain("[feedback rejected]");
  });
});
