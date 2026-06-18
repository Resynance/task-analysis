import { describe, expect, it } from "vitest";
import {
  fleetUserIdsFromPodMemberKeys,
  podMemberKeysNeedingFleetDisplayNameResolution,
} from "@/lib/mentorship-fleet-display-names";

describe("mentorship-fleet-display-names", () => {
  it("extracts fleet user ids from id-prefixed pod member keys", () => {
    expect(
      fleetUserIdsFromPodMemberKeys([
        "id:fcc41022-c41a-48c5-9686-e6f341b3dce2",
        "email:alice@example.com",
        "id:not-a-uuid",
      ]),
    ).toEqual(["fcc41022-c41a-48c5-9686-e6f341b3dce2"]);
  });

  it("flags id keys whose display name is still the raw uuid", () => {
    const userId = "fcc41022-c41a-48c5-9686-e6f341b3dce2";
    const nameByUserId = new Map<string, string>([[userId, userId]]);
    const needing = podMemberKeysNeedingFleetDisplayNameResolution(
      [`id:${userId}`, "email:alice@example.com"],
      nameByUserId,
    );
    expect(needing).toEqual([`id:${userId}`]);
  });
});
