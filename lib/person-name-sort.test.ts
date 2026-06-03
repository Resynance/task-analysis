import { describe, expect, it } from "vitest";

import { compareByLastName, lastNameSortKey } from "./person-name-sort";

describe("lastNameSortKey", () => {
  it("sorts by last name token", () => {
    expect(
      compareByLastName(
        { displayName: "Zoe Adams", email: "z@example.com" },
        { displayName: "Bob Miller", email: "b@example.com" },
      ),
    ).toBeLessThan(0);
    expect(lastNameSortKey("Jane Smith", "j@example.com")).toContain("smith");
  });
});
