import { describe, expect, it } from "vitest";
import {
  buildFeedbackFollowThroughReportContext,
  buildFeedbackFollowThroughTaskContext,
  feedbackFollowThroughSourceItemsById,
  feedbackFollowThroughTasksByKey,
} from "@/lib/offboarding-feedback-follow-through-report-context";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import {
  nextVersionAfterTimelineIndex,
  revisionWriterNotesFromVersion,
  revisionWriterNotesFromVersionMetadata,
  writerNotesFromVersionMetadata,
} from "@/lib/fleet-recent-task-timeline";

function taskWithTimeline(
  timeline: FleetRecentTaskSummary["timeline"],
  overrides: Partial<FleetRecentTaskSummary> = {},
): FleetRecentTaskSummary {
  return {
    id: "task-1",
    key: "TASK-1",
    taskLifecycleStatus: "production",
    taskModality: null,
    createdAt: "2026-05-20T12:00:00.000Z",
    envKey: "harbor",
    projectName: "Finance",
    projectKey: "finance",
    currentVersionNo: 2,
    versionCount: 2,
    feedbackCount: 1,
    timeline,
    ...overrides,
  };
}

describe("writerNotesFromVersionMetadata", () => {
  it("reads writer_notes from metadata", () => {
    expect(
      writerNotesFromVersionMetadata({
        writer_notes: "This rejection is incorrect. The task was fully documented.",
      }),
    ).toBe("This rejection is incorrect. The task was fully documented.");
  });

  it("finds nested writer_notes", () => {
    expect(
      writerNotesFromVersionMetadata({
        submission: { writer_notes: "Updated per review." },
      }),
    ).toBe("Updated per review.");
  });

  it("parses JSON-string metadata", () => {
    expect(
      writerNotesFromVersionMetadata(
        JSON.stringify({ writer_notes: "Notes from a string metadata blob." }),
      ),
    ).toBe("Notes from a string metadata blob.");
  });
});

describe("revisionWriterNotesFromVersion", () => {
  it("reads resubmission_notes from the version row", () => {
    expect(
      revisionWriterNotesFromVersion({
        resubmissionNotes:
          "This rejection is incorrect. The task was fully documented.",
        metadata: null,
      }),
    ).toBe("This rejection is incorrect. The task was fully documented.");
  });

  it("falls back to metadata when resubmission_notes is empty", () => {
    expect(
      revisionWriterNotesFromVersion({
        resubmissionNotes: null,
        metadata: { writer_notes: "Notes in metadata." },
      }),
    ).toBe("Notes in metadata.");
  });
});

describe("revisionWriterNotesFromVersionMetadata", () => {
  it("prefers writer_notes over other comment keys", () => {
    expect(
      revisionWriterNotesFromVersionMetadata({
        writer_notes: "Primary writer notes.",
        comment_for_qa: "Secondary comment.",
      }),
    ).toBe("Primary writer notes.");
  });
});

describe("buildFeedbackFollowThroughTaskContext", () => {
  it("captures task metadata and latest prompt", () => {
    const context = buildFeedbackFollowThroughTaskContext(
      taskWithTimeline([
        {
          kind: "version",
          versionId: "v1",
          versionNo: 1,
          createdAt: "2026-05-20T12:00:00.000Z",
          envKey: "harbor",
          prompt: "First draft prompt.",
          metadata: null,
          resubmissionNotes: null,
        },
        {
          kind: "version",
          versionId: "v2",
          versionNo: 2,
          createdAt: "2026-05-21T12:00:00.000Z",
          envKey: "harbor",
          prompt: "Revised prompt text.",
          metadata: null,
          resubmissionNotes: null,
        },
      ]),
    );

    expect(context.taskLifecycleStatus).toBe("production");
    expect(context.projectName).toBe("Finance");
    expect(context.envKey).toBe("harbor");
    expect(context.prompt).toBe("Revised prompt text.");
  });
});

describe("buildFeedbackFollowThroughReportContext", () => {
  it("captures QA feedback text and writer comment on the next version", () => {
    const context = buildFeedbackFollowThroughReportContext([
      taskWithTimeline([
        {
          kind: "version",
          versionId: "v1",
          versionNo: 1,
          createdAt: "2026-05-20T12:00:00.000Z",
          envKey: "harbor",
          prompt: "First draft",
          metadata: null,
          resubmissionNotes: null,
        },
        {
          kind: "feedback",
          id: 42,
          createdAt: "2026-05-21T12:00:00.000Z",
          feedbackContent: "Clarify step 3 and fix the JQL filter.",
          isPositive: false,
          isAdmin: false,
          isSystem: false,
          createdBy: "qa-1",
          rejectionReasonLabel: "Prompt is unclear",
          promptQualityRating: "bottom_10",
          attemptedActions: "Could not complete the import flow.",
          taskFeedbackDetail: "JQL returned an error.",
          generalFeedback: null,
        },
        {
          kind: "version",
          versionId: "v2",
          versionNo: 2,
          createdAt: "2026-05-22T12:00:00.000Z",
          envKey: "harbor",
          prompt: "Revised draft",
          metadata: null,
          resubmissionNotes:
            "Updated the JQL and clarified step 3.",
        },
      ]),
    ]);

    const item = feedbackFollowThroughSourceItemsById(context).get("42");
    expect(item?.feedbackContent).toContain("Clarify step 3");
    expect(item?.attemptedActions).toContain("Could not complete");
    expect(item?.revisionWriterNotes).toContain("Updated the JQL");
    expect(item?.revisionWriterNotesVersionNo).toBe(2);

    const task = feedbackFollowThroughTasksByKey(context).get("TASK-1");
    expect(task?.projectName).toBe("Finance");
    expect(task?.envKey).toBe("harbor");
  });

  it("finds the next version after feedback in timeline order", () => {
    const timeline = taskWithTimeline([
      {
        kind: "version",
        versionId: "v1",
        versionNo: 1,
        createdAt: "2026-05-20T12:00:00.000Z",
        envKey: null,
        prompt: null,
        metadata: null,
        resubmissionNotes: null,
      },
      {
        kind: "feedback",
        id: 1,
        createdAt: "2026-05-21T12:00:00.000Z",
        feedbackContent: "Revise",
        isPositive: false,
        isAdmin: false,
        isSystem: false,
        createdBy: null,
        rejectionReasonLabel: null,
        promptQualityRating: null,
        attemptedActions: null,
        taskFeedbackDetail: null,
        generalFeedback: null,
      },
      {
        kind: "version",
        versionId: "v2",
        versionNo: 2,
        createdAt: "2026-05-22T12:00:00.000Z",
        envKey: null,
        prompt: null,
        metadata: { submission_comment: "Ready for another look." },
        resubmissionNotes: null,
      },
    ]).timeline;

    const next = nextVersionAfterTimelineIndex(timeline, 1);
    expect(next?.versionNo).toBe(2);
    expect(revisionWriterNotesFromVersion(next)).toBe(
      "Ready for another look.",
    );
  });
});
