import { describe, expect, it } from "vitest";

import { parseUsersWithJoinDatesFileContent } from "./users-with-join-dates-export";

describe("users with join dates export", () => {
  it("parses member join dates from export JSON shape", () => {
    const content = JSON.stringify({
      total: 1,
      members: [
        {
          id: "user-1",
          full_name: "Test User",
          email: "test@example.com",
          date_joined: "May 1, 2026",
          date_joined_raw: "2026-05-01T12:00:00.000Z",
        },
      ],
    });
    const { members } = parseUsersWithJoinDatesFileContent(content);
    expect(members).toEqual([
      {
        id: "user-1",
        email: "test@example.com",
        displayName: "Test User",
        dateJoinedLabel: "May 1, 2026",
        dateJoinedIso: "2026-05-01T12:00:00.000Z",
      },
    ]);
  });
});
