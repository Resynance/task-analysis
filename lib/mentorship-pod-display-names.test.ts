import { describe, expect, it } from "vitest";
import {
  mentorshipPodDisplayNameForPodNumber,
  podDisplayNameFromSlackChannel,
  podNumberForPodDisplayName,
  podNumberForSlackChannelName,
} from "@/lib/mentorship-slack-channels";

describe("mentorship-slack-channels display names", () => {
  it("maps pod numbers to short local names", () => {
    expect(mentorshipPodDisplayNameForPodNumber(5)).toBe("wolfpack");
    expect(mentorshipPodDisplayNameForPodNumber(6)).toBe("ctrl-alt-elite");
  });

  it("strips ext-fleet-mentoring prefix from Slack channel names", () => {
    expect(
      podDisplayNameFromSlackChannel("ext-fleet-mentoring-3-timelords"),
    ).toBe("timelords");
    expect(
      podDisplayNameFromSlackChannel(
        "ext-fleet-mentoring-fleet-6-ctrl-alt-elite",
      ),
    ).toBe("ctrl-alt-elite");
  });

  it("resolves pod number from display or Slack channel name", () => {
    expect(podNumberForSlackChannelName("ext-fleet-mentoring-5-wolfpack")).toBe(
      5,
    );
    expect(podNumberForPodDisplayName("wolfpack")).toBe(5);
    expect(podNumberForPodDisplayName("Timelords")).toBe(3);
  });
});
