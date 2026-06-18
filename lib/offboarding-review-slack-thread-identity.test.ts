import { describe, expect, it } from "vitest";
import type { OffboardingSlackChannelMessage } from "@/lib/offboarding-review-slack-messages";
import { analyzeOffboardingSlackThread } from "@/lib/offboarding-review-slack-thread-analysis";
import {
  deriveOffboardingSlackThreadIdentity,
  matchDashboardUserToThread,
} from "@/lib/offboarding-review-slack-thread-identity";

function msg(
  tsRaw: string,
  text: string,
  threadTs: string | null = tsRaw,
): OffboardingSlackChannelMessage {
  return {
    id: Number.parseFloat(tsRaw),
    ts: Number.parseFloat(tsRaw),
    tsRaw,
    userId: "U1",
    text,
    threadTs,
    parentId: threadTs && threadTs !== tsRaw ? 1 : null,
    reactions: [],
  };
}

describe("offboarding-review-slack-thread-identity", () => {
  it("matches dashboard users from reply text and uploaded file names", () => {
    const messages = [
      msg("1780768040.380589", "Hey team, please review this expert"),
      msg(
        "1780776456.243749",
        "After a quick look…\nOffboarding combined reports — Toby Belfield.pdf",
        "1780768040.380589",
      ),
    ];
    const matched = matchDashboardUserToThread(messages, [
      {
        id: "toby",
        userId: "19c3207b-de93-428c-b9b2-7dcb616d31a1",
        matchedDisplayName: "Toby Belfield",
        csvName: null,
        csvEmail: "toby.belfield@gmail.com",
      },
    ]);
    expect(matched?.id).toBe("toby");
  });

  it("derives a display name from file titles when no dashboard match exists", () => {
    const rootTs = "1780768040.380589";
    const messages = [
      msg(rootTs, "Hey team, please review this expert"),
      msg(
        "1780776456.243749",
        "Report attached\nOffboarding combined reports — Toby Belfield.pdf",
        rootTs,
      ),
    ];
    const analysis = analyzeOffboardingSlackThread(messages, rootTs);
    const identity = deriveOffboardingSlackThreadIdentity({
      messages,
      analysis,
      dashboardUser: null,
    });
    expect(identity.displayName).toBe("Toby Belfield");
    expect(identity.dashboardRowId).toBeNull();
  });

  it("derives a display name from pod member mentions", () => {
    const rootTs = "1780775766.160199";
    const messages = [
      msg(
        rootTs,
        "Someone in my pod, Jacquelynne Field, has been trying to DM me back and forth.",
      ),
    ];
    const analysis = analyzeOffboardingSlackThread(messages, rootTs);
    const identity = deriveOffboardingSlackThreadIdentity({
      messages,
      analysis,
      dashboardUser: null,
    });
    expect(identity.displayName).toBe("Jacquelynne Field");
  });

  it("derives a display name from warned Slack mentions using quoted DM text", () => {
    const rootTs = "1780945159.023719";
    const messages = [
      msg(
        rootTs,
        "<@U0AEPU145NE> warned for duplicating feedback in both textboxes",
      ),
      msg(
        "1780945200.0",
        "Hi Serban I just came across a QA feedback you did (photo attached).",
        rootTs,
      ),
    ];
    const analysis = analyzeOffboardingSlackThread(messages, rootTs);
    const identity = deriveOffboardingSlackThreadIdentity({
      messages,
      analysis,
      dashboardUser: null,
    });
    expect(identity.displayName).toBe("Serban");
  });

  it("links dashboard users when only a extracted name matches", () => {
    const rootTs = "1780775766.160199";
    const messages = [
      msg(
        rootTs,
        "Someone in my pod, Jacquelynne Field, has been trying to DM me back and forth.",
      ),
    ];
    const analysis = analyzeOffboardingSlackThread(messages, rootTs);
    const identity = deriveOffboardingSlackThreadIdentity({
      messages,
      analysis,
      dashboardUsers: [
        {
          id: "jf",
          userId: "uuid-jf",
          matchedDisplayName: "Jacquelynne Field",
          csvName: null,
          csvEmail: "jacquelynne.field@example.com",
        },
      ],
    });
    expect(identity.displayName).toBe("Jacquelynne Field");
    expect(identity.email).toBe("jacquelynne.field@example.com");
    expect(identity.dashboardRowId).toBe("jf");
  });

  it("resolves multiple Slack mentions in fallback thread labels", () => {
    const rootTs = "1781000000.0";
    const messages = [
      msg(
        rootTs,
        "<@U0A1MP150BG> <@U0A4DNF4FBN> Can one of you check on how many hours they worked?",
      ),
    ];
    const analysis = analyzeOffboardingSlackThread(messages, rootTs);
    const identity = deriveOffboardingSlackThreadIdentity({
      messages,
      analysis,
      dashboardUser: null,
      slackDisplayNames: new Map([
        ["U0A1MP150BG", "Alex Mentor (@alex)"],
        ["U0A4DNF4FBN", "Sam Lead (@sam)"],
      ]),
    });
    expect(identity.displayName).toContain("Alex Mentor (@alex)");
    expect(identity.displayName).toContain("Sam Lead (@sam)");
    expect(identity.displayName).not.toContain("<@U0A1MP150BG>");
  });
});
