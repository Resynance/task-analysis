import { describe, expect, it } from "vitest";
import { openclawIssueTrackerRunReportSchema } from "@/lib/openclaw-issue-tracker-saved";

describe("openclawIssueTrackerRunReportSchema", () => {
  it("accepts a minimal valid report", () => {
    const parsed = openclawIssueTrackerRunReportSchema.safeParse({
      version: 1,
      channelName: "openclaw-task-writing-sprint",
      channelId: "C0AP4QPB5BQ",
      sqlitePath: "/tmp/slackdump.sqlite",
      archiveUpdatedAtIso: null,
      fetchedFromSlack: true,
      isFirstRun: true,
      syncedThroughTs: 1710000000,
      syncedThroughIso: "2024-03-09T12:00:00.000Z",
      messagesAnalyzed: 10,
      totalMessagesInArchive: 10,
      newMessagesSinceLastRun: 10,
      priorRunId: null,
      issues: [
        {
          id: "export-timeout",
          title: "Export script times out",
          description: "Workflow export fails after 5 minutes.",
          status: "open",
          reportedAtIso: "2024-03-09T10:00:00.000Z",
          lastUpdatedAtIso: null,
          reportedBy: "Alice",
          sourceMessageTs: ["1710000000.123"],
          notes: null,
        },
      ],
      analysisNotes: null,
    });
    expect(parsed.success).toBe(true);
  });
});
