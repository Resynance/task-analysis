import { describe, expect, it } from "vitest";

import {
  buildMentorshipPodFleetSyncMembers,
  dedupeMentorshipFleetSyncTargets,
} from "@/lib/mentorship-pod-fleet-sync";
import { buildPodMemberJoinLookup } from "@/lib/mentorship-pod-member-join";
import type { UsersWithJoinDatesExport } from "@/lib/users-with-join-dates-export";

const fleetExport: UsersWithJoinDatesExport = {
  fileRelativePath: "users/users_with_join_dates.json",
  fileAbsolutePath: "/tmp/users_with_join_dates.json",
  fileExists: true,
  sourceTotal: 1,
  members: [
    {
      id: "fleet-abc",
      email: "mentee@example.com",
      displayName: "Mentee Example",
      dateJoinedLabel: "May 1, 2026",
      dateJoinedIso: "2026-05-01T00:00:00.000Z",
    },
  ],
};

describe("mentorship-pod-fleet-sync", () => {
  it("resolves fleet ids from join export and profile email keys", () => {
    const lookup = buildPodMemberJoinLookup({ fleetExport });
    const members = buildMentorshipPodFleetSyncMembers(
      [
        {
          userKey: "email:mentee@example.com",
          displayName: "Mentee Example",
          role: "MENTEE",
        },
        {
          userKey: "id:fleet-abc",
          displayName: "By Id",
          role: "MENTOR",
        },
        {
          userKey: "email:unknown@example.com",
          displayName: "Unknown",
          role: "MENTEE",
        },
      ],
      {
        lookup,
        profiles: [
          { id: "profile-only-id", fullName: "Profile User", email: "profile@example.com" },
        ],
      },
    );

    expect(members[0]?.fleetUserId).toBe("fleet-abc");
    expect(members[0]?.fleetEmail).toBe("mentee@example.com");
    expect(members[1]?.fleetUserId).toBe("fleet-abc");
    expect(members[2]?.fleetUserId).toBeNull();
  });

  it("dedupes cross-pod members by fleet user id", () => {
    const deduped = dedupeMentorshipFleetSyncTargets([
      {
        userKey: "id:shared-id",
        displayName: "Cross Pod Lead",
        role: "MENTOR",
        fleetUserId: "shared-id",
        fleetEmail: "lead@example.com",
        podName: "wolfpack",
      },
      {
        userKey: "id:shared-id",
        displayName: "Cross Pod Lead",
        role: "MENTOR",
        fleetUserId: "shared-id",
        fleetEmail: "lead@example.com",
        podName: "timelords",
      },
      {
        userKey: "email:mentee@example.com",
        displayName: "Mentee Example",
        role: "MENTEE",
        fleetUserId: "fleet-abc",
        fleetEmail: "mentee@example.com",
        podName: "wolfpack",
      },
    ]);

    expect(deduped).toHaveLength(2);
    expect(deduped.find((m) => m.fleetUserId === "shared-id")?.podNames).toEqual([
      "wolfpack",
      "timelords",
    ]);
  });
});
