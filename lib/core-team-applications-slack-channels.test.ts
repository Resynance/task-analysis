import { describe, expect, it } from "vitest";
import {
  CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES,
  normalizeCoreTeamApplicationsSlackChannelNames,
} from "@/lib/core-team-applications-slack-channels";

describe("core-team-applications-slack-channels", () => {
  it("includes ext-fleet-environment-qa", () => {
    expect(CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES).toContain("ext-fleet-environment-qa");
  });

  it("defaults to all channels when no subset is given", () => {
    expect(normalizeCoreTeamApplicationsSlackChannelNames()).toEqual([
      ...CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES,
    ]);
  });

  it("normalizes a channel subset", () => {
    expect(
      normalizeCoreTeamApplicationsSlackChannelNames([
        "EXT-FLEET-ENVIRONMENT-QA",
        "ext-fleet-task-designers",
      ]),
    ).toEqual(["ext-fleet-environment-qa", "ext-fleet-task-designers"]);
  });

  it("rejects unknown channels", () => {
    expect(() =>
      normalizeCoreTeamApplicationsSlackChannelNames(["not-a-real-channel"]),
    ).toThrow(/Unknown Slack channel/);
  });
});
