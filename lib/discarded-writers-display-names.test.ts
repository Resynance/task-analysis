import { describe, expect, it } from "vitest";

import {
  fleetProfilesToDisplayNameByUserId,
  userIdsNeedingDisplayNameLookup,
} from "@/lib/discarded-writers-display-names";

describe("discarded-writers-display-names", () => {
  it("flags fleet uuids without a resolved display name", () => {
    const names = new Map([
      ["aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "Writer A"],
      ["bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"],
    ]);

    expect(
      userIdsNeedingDisplayNameLookup(
        [
          "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
          "not-a-uuid",
        ],
        names,
      ),
    ).toEqual(["bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"]);
  });

  it("maps fleet profiles to display names", () => {
    const map = fleetProfilesToDisplayNameByUserId([
      { userId: "88c8e5e2-7d2c-4ec0-85cb-ccdd88db226b", fullName: "Alex Writer" },
      { userId: "bad", fullName: "88c8e5e2-7d2c-4ec0-85cb-ccdd88db226b" },
    ]);

    expect(map.get("88c8e5e2-7d2c-4ec0-85cb-ccdd88db226b")).toBe("Alex Writer");
    expect(map.has("bad")).toBe(false);
  });
});
