import { describe, expect, it, vi } from "vitest";
import { spreadsheetStubIdForEmail } from "@/lib/users-with-join-dates-stubs";
import {
  menteeAuthorMatchKeys,
  resolvePodMemberUserKey,
} from "@/lib/mentorship-user-key-resolve";

vi.mock("@/lib/users-with-join-dates-export", () => ({
  loadUsersWithJoinDatesExport: () => ({
    fileRelativePath: "users/users_with_join_dates.json",
    fileAbsolutePath: "/tmp/users_with_join_dates.json",
    fileExists: true,
    sourceTotal: 1,
    members: [
      {
        id: spreadsheetStubIdForEmail("tommyad2025@gmail.com"),
        email: "tommyad2025@gmail.com",
        displayName: "Motunrola Adesakin",
        dateJoinedLabel: "May 26, 2026",
        dateJoinedIso: "2026-05-26T12:00:00.000Z",
      },
    ],
  }),
}));

describe("mentorship-user-key-resolve", () => {
  const profiles = [
    {
      id: "9d0bda59-b142-4272-b325-a935ea9d3886",
      fullName: "Motunrola Adesakin",
      email: "tommyad2025@gmail.com",
    },
  ];

  it("prefers real Fleet id from users.json for pod membership keys", () => {
    expect(resolvePodMemberUserKey("tommyad2025@gmail.com", profiles)).toBe(
      "id:9d0bda59-b142-4272-b325-a935ea9d3886",
    );
  });

  it("expands spreadsheet stub membership ids to real task author ids", () => {
    const stubId = spreadsheetStubIdForEmail("tommyad2025@gmail.com");
    const keys = menteeAuthorMatchKeys(`id:${stubId}`, profiles);
    expect(keys.has("email:tommyad2025@gmail.com")).toBe(true);
    expect(keys.has("id:9d0bda59-b142-4272-b325-a935ea9d3886")).toBe(true);
  });
});
