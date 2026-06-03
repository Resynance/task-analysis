import { describe, expect, it } from "vitest";

import { mergeDisplayNameByUserId } from "@/lib/display-name-by-user-id";
import { getDisplayNameForUserKey } from "@/lib/users-directory-keys";

describe("display-name-by-user-id", () => {
  it("replaces uuid placeholders with fleet export names", () => {
    const id = "9414ee65-1ce8-4f54-9399-09290585dcf4";
    const merged = mergeDisplayNameByUserId(
      new Map([[id, id]]),
      new Map([[id, "Raiyan Ahmed"]]),
    );
    expect(getDisplayNameForUserKey(`id:${id}`, merged)).toBe("Raiyan Ahmed");
  });

  it("falls back to feedback names when users.json has no entry", () => {
    const id = "e73e794c-79cd-4cee-868c-e055a821ced7";
    const merged = mergeDisplayNameByUserId(
      new Map(),
      new Map([[id, "Soumyadip Sanyal"]]),
    );
    expect(getDisplayNameForUserKey(`id:${id}`, merged)).toBe("Soumyadip Sanyal");
  });
});
