import { describe, expect, it } from "vitest";
import { insufficientDataSlackEngagementResult } from "@/lib/core-team-applications-slack-engagement-analysis";

describe("core-team-applications-slack-engagement-analysis", () => {
  it("returns insufficient_data without calling the model when transcript is empty", () => {
    const result = insufficientDataSlackEngagementResult("No messages.", {
      channelCount: 0,
      messageCount: 0,
      responseCount: 0,
      transcriptMessageCount: 0,
      transcriptTruncated: false,
    });

    expect(result.helpfulnessGrade).toBe("insufficient_data");
    expect(result.engagementGrade).toBe("insufficient_data");
    expect(result.dataNote).toBe("No messages.");
  });
});
