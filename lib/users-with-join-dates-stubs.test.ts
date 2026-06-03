import { describe, expect, it } from "vitest";

import {
  buildSpreadsheetStubMember,
  mergeFleetExportPreservingSpreadsheetStubs,
  spreadsheetStubIdForEmail,
} from "@/lib/users-with-join-dates-stubs";

describe("users-with-join-dates-stubs", () => {
  it("uses a stable id per email", () => {
    const a = spreadsheetStubIdForEmail("test@example.com");
    const b = spreadsheetStubIdForEmail("test@example.com");
    expect(a).toBe(b);
    expect(a).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it("builds a minimal export member from spreadsheet fields", () => {
    const member = buildSpreadsheetStubMember({
      email: "jdangelolee@gmail.com",
      name: "Jared Burkhalter",
      joinDateIso: "2026-03-19",
    });
    expect(member.spreadsheet_stub).toBe(true);
    expect(member.email).toBe("jdangelolee@gmail.com");
    expect(member.date_joined).toBe("Mar 19, 2026");
    expect(member.date_joined_raw).toBe("2026-03-19T12:00:00.000Z");
  });

  it("drops stubs when Fleet fetch includes the same email", () => {
    const stub = buildSpreadsheetStubMember({
      email: "missing@example.com",
      joinDateIso: "2026-05-18",
    });
    const fetched = [
      {
        id: "real-id",
        email: "found@example.com",
        full_name: "Found User",
      },
    ];
    const merged = mergeFleetExportPreservingSpreadsheetStubs(fetched, [
      stub,
      buildSpreadsheetStubMember({ email: "found@example.com" }),
    ]);
    expect(merged).toHaveLength(2);
    expect(merged.some((m) => m.email === "missing@example.com")).toBe(true);
    expect(merged.some((m) => m.email === "found@example.com" && !("spreadsheet_stub" in m && m.spreadsheet_stub))).toBe(true);
  });
});
