import { describe, expect, it } from "vitest";
import type { OffboardingSlackChannelMessage } from "@/lib/offboarding-review-slack-messages";
import {
  extractOffboardingSlackReactionFlagsForThread,
  formatOffboardingSlackReactionFlagSummary,
  offboardingSlackReactionFlagKindFromName,
} from "@/lib/offboarding-review-slack-reaction-flags";

function msg(
  tsRaw: string,
  reactions: OffboardingSlackChannelMessage["reactions"],
  threadTs: string | null = tsRaw,
): OffboardingSlackChannelMessage {
  return {
    id: 1,
    ts: Number.parseFloat(tsRaw),
    tsRaw,
    userId: "U1",
    text: "Offboarding thread",
    threadTs,
    parentId: threadTs && threadTs !== tsRaw ? 1 : null,
    reactions,
  };
}

describe("offboarding slack reaction flags", () => {
  it("maps slack reaction names from the legend", () => {
    expect(offboardingSlackReactionFlagKindFromName("red_circle")).toBe("offboard");
    expect(offboardingSlackReactionFlagKindFromName("large_yellow_circle")).toBe("warn");
    expect(offboardingSlackReactionFlagKindFromName("large_green_circle")).toBe("clear");
    expect(offboardingSlackReactionFlagKindFromName("large_blue_square")).toBe(
      "ui_contributor",
    );
    expect(offboardingSlackReactionFlagKindFromName("white_check_mark")).toBe(
      "action_completed",
    );
    expect(offboardingSlackReactionFlagKindFromName("checkered_flag")).toBe(
      "follow_up_completed",
    );
    expect(offboardingSlackReactionFlagKindFromName("eyes")).toBeNull();
  });

  it("extracts primary status flag from thread root reactions", () => {
    const summary = extractOffboardingSlackReactionFlagsForThread(
      [
        msg("100.001", [{ name: "red_circle", count: 2, users: ["U2", "U3"] }]),
        msg("100.002", [{ name: "white_check_mark", count: 1, users: ["U4"] }], "100.001"),
      ],
      "100.001",
    );
    expect(summary.primaryStatusFlag).toBe("offboard");
    expect(summary.flags.map((flag) => flag.kind)).toEqual([
      "offboard",
      "action_completed",
    ]);
  });

  it("prefers offboard over warn when both appear on the root", () => {
    const summary = extractOffboardingSlackReactionFlagsForThread(
      [
        msg("100.001", [
          { name: "large_yellow_circle", count: 1, users: ["U2"] },
          { name: "red_circle", count: 1, users: ["U3"] },
        ]),
      ],
      "100.001",
    );
    expect(summary.primaryStatusFlag).toBe("offboard");
  });

  it("ignores reactions on other threads", () => {
    const summary = extractOffboardingSlackReactionFlagsForThread(
      [
        msg("100.001", [{ name: "large_green_circle", count: 1, users: ["U2"] }]),
        msg("200.001", [{ name: "red_circle", count: 1, users: ["U3"] }]),
      ],
      "100.001",
    );
    expect(summary.primaryStatusFlag).toBe("clear");
    expect(summary.flags).toHaveLength(1);
  });

  it("formats a readable summary line", () => {
    const text = formatOffboardingSlackReactionFlagSummary({
      primaryStatusFlag: "warn",
      flags: [
        {
          kind: "warn",
          label: "Warn",
          emoji: "🟡",
          count: 1,
          onThreadRoot: true,
        },
        {
          kind: "action_completed",
          label: "Action completed",
          emoji: "✅",
          count: 3,
          onThreadRoot: false,
        },
      ],
    });
    expect(text).toBe("🟡 Warn · ✅ Action completed (3)");
  });
});
