import { describe, expect, it } from "vitest";
import {
  formatApplicantSlackTranscript,
  type ApplicantSlackChannelMessages,
} from "@/lib/core-team-applications-slack-messages";

describe("core-team-applications-slack-messages", () => {
  it("formats channel sections with post/reply labels", () => {
    const channels: ApplicantSlackChannelMessages[] = [
      {
        channelName: "ext-fleet-task-designers",
        messages: [
          { ts: 1_700_000_000, text: "Here is a rubric tip.", isReply: false },
          { ts: 1_700_000_100, text: "Thanks, that helped.", isReply: true },
        ],
      },
    ];

    const formatted = formatApplicantSlackTranscript(channels, "Jane Writer");
    expect(formatted.includedMessageCount).toBe(2);
    expect(formatted.transcript).toContain("#task-designers");
    expect(formatted.transcript).toContain("Jane Writer (post)");
    expect(formatted.transcript).toContain("Jane Writer (reply)");
  });
});
