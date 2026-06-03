import { describe, expect, it } from "vitest";
import { PodMemberRole } from "@/generated/prisma/enums";
import {
  buildMentorshipSlackImportPlan,
  inferPodMemberRole,
  parseMentoringChannelMembersCsv,
  resolveUserKeyForSlackMember,
  shouldIncludeSlackMemberInPod,
} from "@/lib/mentorship-slack-import";
import type { UserDirectoryEntry } from "@/lib/users-directory-keys";

const csv = `channel_id,channel_name,user_id,slack_username,real_name,email
C1,ext-fleet-mentoring-1-promptonauts,U_MENTOR,mentor1,Mentor One,mentor@example.com
C1,ext-fleet-mentoring-1-promptonauts,U_MENTEE,mentee1,Mentee One,
C2,ext-fleet-mentoring-fleet-team-6,U_STAFF,staff1,Staff Person,
C2,ext-fleet-mentoring-fleet-team-6,U_MENTOR,mentor1,Mentor One,mentor@example.com
`;

describe("mentorship-slack-import", () => {
  it("parses export CSV", () => {
    const rows = parseMentoringChannelMembersCsv(csv);
    expect(rows).toHaveLength(4);
    expect(rows[0]?.channelName).toBe("ext-fleet-mentoring-1-promptonauts");
  });

  it("resolves user keys via directory email", () => {
    const directory: UserDirectoryEntry[] = [
      {
        key: "email:mentor@example.com",
        displayName: "Mentor One",
        contactEmail: "mentor@example.com",
        promptCount: 1,
        feedbackCount: 0,
      },
    ];
    const rows = parseMentoringChannelMembersCsv(csv);
    const resolved = resolveUserKeyForSlackMember(rows[0]!, directory);
    expect(resolved.userKey).toBe("email:mentor@example.com");
    expect(resolved.directoryMatched).toBe(true);
  });

  it("marks cross-pod staff as mentors when no message mentors", () => {
    expect(
      inferPodMemberRole(
        "U_MENTOR",
        "C1",
        "ext-fleet-mentoring-1-promptonauts",
        2,
        { crossPodMentorThreshold: 2 },
      ),
    ).toBe(PodMemberRole.MENTOR);
    expect(
      inferPodMemberRole(
        "U_MENTEE",
        "C1",
        "ext-fleet-mentoring-1-promptonauts",
        1,
        { crossPodMentorThreshold: 2 },
      ),
    ).toBe(PodMemberRole.MENTEE);
  });

  it("uses message-derived mentors for a channel", () => {
    const byChannel = new Map([
      ["C1", new Set(["u_mentor"])],
    ]);
    expect(
      inferPodMemberRole("U_MENTOR", "C1", "ext-fleet-mentoring-1", 1, {
        mentorSlackIdsByChannel: byChannel,
        crossPodMentorThreshold: 1,
      }),
    ).toBe(PodMemberRole.MENTOR);
    expect(
      inferPodMemberRole("U_MENTEE", "C1", "ext-fleet-mentoring-1", 5, {
        mentorSlackIdsByChannel: byChannel,
        crossPodMentorThreshold: 1,
      }),
    ).toBe(PodMemberRole.MENTEE);
  });

  it("marks fleet-team channel members as mentors without message map", () => {
    expect(
      inferPodMemberRole(
        "U_STAFF",
        "C2",
        "ext-fleet-mentoring-fleet-team-6",
        1,
        {},
      ),
    ).toBe(PodMemberRole.MENTOR);
  });

  it("excludes multi-pod members unless message-mentor in channel", () => {
    const multiCsv = `channel_id,channel_name,user_id,slack_username,real_name,email
C1,pod-a,U_STAFF,staff,Staff Person,staff@example.com
C2,pod-b,U_STAFF,staff,Staff Person,staff@example.com
C1,pod-a,U_LOCAL,local,Local Mentee,
`;
    const rows = parseMentoringChannelMembersCsv(multiCsv);
    const byChannel = new Map([["C1", new Set(["u_staff"])]]);
    expect(
      shouldIncludeSlackMemberInPod(
        rows[0]!,
        "email:staff@example.com",
        new Map([["email:staff@example.com", 2]]),
        { mentorSlackIdsByChannel: byChannel },
      ),
    ).toBe(true);
    expect(
      shouldIncludeSlackMemberInPod(
        rows[1]!,
        "email:staff@example.com",
        new Map([["email:staff@example.com", 2]]),
        { mentorSlackIdsByChannel: byChannel },
      ),
    ).toBe(false);
    expect(
      shouldIncludeSlackMemberInPod(
        rows[2]!,
        "name:local mentee",
        new Map([["name:local mentee", 1]]),
        { mentorSlackIdsByChannel: byChannel },
      ),
    ).toBe(true);

    const plan = buildMentorshipSlackImportPlan(rows, [], {
      mentorSlackIdsByChannel: byChannel,
      preferMessageMentors: true,
    });
    const podA = plan.pods.find((p) => p.slackChannelId === "C1");
    const podB = plan.pods.find((p) => p.slackChannelId === "C2");
    expect(podA?.members.map((m) => m.slackUserId).sort()).toEqual([
      "U_LOCAL",
      "U_STAFF",
    ]);
    expect(podB?.members).toEqual([]);
    expect(plan.stats.skippedMultiPodMembers).toBe(1);
  });

  it("builds one pod per channel", () => {
    const plan = buildMentorshipSlackImportPlan(
      parseMentoringChannelMembersCsv(csv),
      [],
      {
        crossPodMentorThreshold: 2,
        preferMessageMentors: false,
        excludeMultiPodUnlessChannelMentor: false,
      },
    );
    expect(plan.pods).toHaveLength(2);
    const pod1 = plan.pods.find((p) => p.slackChannelId === "C1");
    expect(pod1?.podName).toBe("promptonauts");
    expect(pod1?.members.some((m) => m.role === PodMemberRole.MENTOR)).toBe(true);
    expect(pod1?.members.some((m) => m.role === PodMemberRole.MENTEE)).toBe(true);
  });
});
