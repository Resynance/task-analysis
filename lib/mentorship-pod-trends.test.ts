import { describe, expect, it } from "vitest";
import { computePodDailyTrendSeriesFromBundle } from "@/lib/mentorship-pod-trends";
import type { PodMenteeActivityBundle } from "@/lib/mentorship-metrics";

describe("computePodDailyTrendSeriesFromBundle", () => {
  it("buckets tasks and feedback by UTC day for pod mentees", () => {
    const bundle: PodMenteeActivityBundle = {
      feedbackRows: [
        {
          id: "f1",
          extra: { is_positive: false },
          taskKey: "task-a",
          taskId: null,
          createdById: null,
          createdByName: null,
          createdByEmail: "ada@example.com",
          createdAt: new Date("2026-05-17T12:00:00.000Z"),
          sourceCreated: null,
        },
      ],
      promptMeta: [
        {
          id: "p1",
          projectKey: "proj",
          envKey: null,
          guidelineId: "g1",
          extra: { created_by: "user-1", created_by_email: "ada@example.com" },
          createdAt: new Date("2026-05-17T10:00:00.000Z"),
          analyzedAt: null,
          score: null,
          rationale: null,
          sourceKey: "task-a",
          sourceId: null,
          taskModality: null,
          sourceCreated: null,
        },
      ],
      menteeMatchers: [
        {
          rawKey: "email:ada@example.com",
          matchKeys: new Set(["email:ada@example.com"]),
          matchesPrompt: () => true,
          matchesAuthorKeys: (keys) => keys.has("email:ada@example.com"),
        },
      ],
      feedbackTaskKeys: (r) => (r.taskKey ? [r.taskKey.toLowerCase()] : []),
    };

    const series = computePodDailyTrendSeriesFromBundle(bundle, {
      windowDays: 3,
      until: new Date("2026-05-17T23:59:59.000Z"),
    });

    expect(series.points).toHaveLength(3);
    const last = series.points[series.points.length - 1];
    expect(last?.tasks).toBe(1);
    expect(last?.feedback).toBe(1);
    expect(last?.qaRejectionRatePercent).toBe(100);
  });
});
