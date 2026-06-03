import { describe, expect, it } from "vitest";

import {
  buildPodMemberJoinLookup,
  classifyPodMemberJoinBucket,
  enrichPodMemberCardsWithJoinDates,
  resolvePodMemberJoinMeta,
} from "@/lib/mentorship-pod-member-join";
import type { UsersWithJoinDatesExport } from "@/lib/users-with-join-dates-export";

const NOW = new Date("2026-05-19T12:00:00.000Z");

const fleetExport: UsersWithJoinDatesExport = {
  fileRelativePath: "users/users_with_join_dates.json",
  fileAbsolutePath: "/tmp/users_with_join_dates.json",
  fileExists: true,
  sourceTotal: 3,
  members: [
    {
      id: "new-id",
      email: "new@example.com",
      displayName: "New User",
      dateJoinedLabel: "May 17, 2026",
      dateJoinedIso: "2026-05-17T00:00:00.000Z",
    },
    {
      id: "mid-id",
      email: "mid@example.com",
      displayName: "Mid User",
      dateJoinedLabel: "May 10, 2026",
      dateJoinedIso: "2026-05-10T00:00:00.000Z",
    },
    {
      id: "old-id",
      email: "old@example.com",
      displayName: "Old User",
      dateJoinedLabel: "Apr 1, 2026",
      dateJoinedIso: "2026-04-01T00:00:00.000Z",
    },
  ],
};

describe("mentorship-pod-member-join", () => {
  it("classifies join buckets relative to now", () => {
    expect(
      classifyPodMemberJoinBucket("2026-05-17T00:00:00.000Z", NOW),
    ).toBe("last_7_days");
    expect(
      classifyPodMemberJoinBucket("2026-05-10T00:00:00.000Z", NOW),
    ).toBe("last_8_to_14_days");
    expect(
      classifyPodMemberJoinBucket("2026-04-01T00:00:00.000Z", NOW),
    ).toBe("earlier");
    expect(classifyPodMemberJoinBucket(null, NOW)).toBe("unknown");
  });

  it("resolves join dates by email and id keys", () => {
    const lookup = buildPodMemberJoinLookup({ fleetExport });
    expect(
      resolvePodMemberJoinMeta("email:new@example.com", lookup, NOW).joinBucket,
    ).toBe("last_7_days");
    expect(
      resolvePodMemberJoinMeta("id:mid-id", lookup, NOW).daysSinceJoin,
    ).toBe(9);
    expect(
      resolvePodMemberJoinMeta("id:old-id", lookup, NOW).joinBucket,
    ).toBe("earlier");
  });

  it("enriches pod member cards", () => {
    const cards = enrichPodMemberCardsWithJoinDates(
      [
        {
          membershipId: "m1",
          userKey: "email:new@example.com",
          displayName: "New User",
          role: "MENTEE",
        },
      ],
      { fleetExport, now: NOW },
    );
    expect(cards[0]?.joinBucket).toBe("last_7_days");
    expect(cards[0]?.daysSinceJoin).toBe(2);
  });
});
