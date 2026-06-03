import { describe, expect, it } from "vitest";
import {
  parseSlackChannelIdFromPodDescription,
  parseSlackChannelNameFromPodDescription,
  resolveSlackChannelForPod,
} from "@/lib/mentorship-slack-channel";
import {
  mentoringChannelSlug,
  podSlugFromPodName,
} from "@/lib/mentorship-slack-channels";
import type { SqliteQuery } from "@/lib/slackdump-mentoring-export";

describe("mentorship-slack-channels", () => {
  it("derives timelords slug from full channel name", () => {
    expect(mentoringChannelSlug("ext-fleet-mentoring-3-timelords")).toBe("timelords");
    expect(podSlugFromPodName("Timelords")).toBe("timelords");
  });
});

describe("mentorship-slack-channel", () => {
  it("parses channel id anywhere in description", () => {
    expect(
      parseSlackChannelIdFromPodDescription(
        "Notes: Slack channel #ext-fleet-mentoring-3-timelords (C0AMGTU4ETT) — active pod",
      ),
    ).toBe("C0AMGTU4ETT");
  });

  it("parses channel name from description hash", () => {
    expect(
      parseSlackChannelNameFromPodDescription(
        "Slack channel #ext-fleet-mentoring-3-timelords (C0AMGTU4ETT)",
      ),
    ).toBe("ext-fleet-mentoring-3-timelords");
  });

  it("resolves Timelords pod by slug when channel metadata is missing", () => {
    const db: SqliteQuery = {
      prepare: (sql: string) => ({
        all: (params?: Record<string, string>) => {
          if (sql.includes("LIKE 'ext-fleet-mentoring%'")) return [];
          if (sql.includes("WHERE c.ID = @id")) {
            expect(params?.id).toBe("C0AMGTU4ETT");
            return [];
          }
          if (sql.includes("LOWER(TRIM(COALESCE(c.NAME")) return [];
          return [];
        },
      }),
    };

    const resolved = resolveSlackChannelForPod(db, "Timelords", null);
    expect(resolved).toEqual({
      channelId: "C0AMGTU4ETT",
      channelName: "ext-fleet-mentoring-3-timelords",
    });
  });

  it("resolves by slug against mentoring channels in archive", () => {
    const db: SqliteQuery = {
      prepare: (sql: string) => ({
        all: (params?: Record<string, string>) => {
          if (sql.includes("LIKE 'ext-fleet-mentoring%'")) {
            return [
              {
                channel_id: "C_OTHER",
                channel_name: "ext-fleet-mentoring-1-promptonauts",
              },
              {
                channel_id: "C0AMGTU4ETT",
                channel_name: "ext-fleet-mentoring-3-timelords",
              },
            ];
          }
          if (sql.includes("LOWER(TRIM(COALESCE(c.NAME") && params?.name) {
            return [];
          }
          return [];
        },
      }),
    };

    expect(resolveSlackChannelForPod(db, "timelords", null)).toEqual({
      channelId: "C0AMGTU4ETT",
      channelName: "ext-fleet-mentoring-3-timelords",
    });
  });
});
