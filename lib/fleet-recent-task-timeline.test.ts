import { describe, expect, it } from "vitest";
import {
  buildTaskVersionFeedbackTimeline,
  rejectionReasonFromFeedbackData,
  type FleetTaskFeedbackItem,
  type FleetTaskVersionItem,
} from "@/lib/fleet-recent-task-timeline";

function version(
  versionNo: number,
  createdAt: string,
  versionId = `ver-${versionNo}`,
): FleetTaskVersionItem {
  return {
    kind: "version",
    versionId,
    versionNo,
    createdAt,
    envKey: "demo",
    prompt: `Prompt v${versionNo}`,
    metadata: null,
    resubmissionNotes: null,
  };
}

function feedback(
  id: number,
  createdAt: string,
  content: string,
): FleetTaskFeedbackItem {
  return {
    kind: "feedback",
    id,
    createdAt,
    feedbackContent: content,
    isPositive: false,
    isAdmin: false,
    isSystem: false,
    createdBy: "qa-1",
    rejectionReasonLabel: null,
    promptQualityRating: null,
    attemptedActions: null,
    taskFeedbackDetail: null,
    generalFeedback: null,
  };
}

describe("buildTaskVersionFeedbackTimeline", () => {
  it("places feedback after the version it chronologically follows", () => {
    const timeline = buildTaskVersionFeedbackTimeline(
      [version(1, "2026-01-01T00:00:00Z"), version(2, "2026-01-03T00:00:00Z")],
      [feedback(1, "2026-01-02T00:00:00Z", "Fix ambiguity")],
    );

    expect(timeline.map((entry) => entry.kind)).toEqual([
      "version",
      "feedback",
      "version",
    ]);
    expect(
      timeline[1]?.kind === "feedback" ? timeline[1].feedbackContent : null,
    ).toBe("Fix ambiguity");
  });

  it("places feedback before the first version when it predates v1", () => {
    const timeline = buildTaskVersionFeedbackTimeline(
      [version(1, "2026-01-02T00:00:00Z")],
      [feedback(1, "2026-01-01T00:00:00Z", "Early note")],
    );

    expect(timeline.map((entry) => entry.kind)).toEqual(["feedback", "version"]);
  });

  it("appends feedback that comes after the last version", () => {
    const timeline = buildTaskVersionFeedbackTimeline(
      [version(1, "2026-01-01T00:00:00Z")],
      [feedback(1, "2026-01-05T00:00:00Z", "Approved")],
    );

    expect(timeline.map((entry) => entry.kind)).toEqual(["version", "feedback"]);
  });
});

describe("rejectionReasonFromFeedbackData", () => {
  it("reads rejection_reason_label from feedback_data", () => {
    expect(
      rejectionReasonFromFeedbackData({
        rejection_reason_label: "Prompt is unclear or ambiguous",
      }),
    ).toBe("Prompt is unclear or ambiguous");
  });
});
