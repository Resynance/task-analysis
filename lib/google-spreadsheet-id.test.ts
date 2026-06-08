import { describe, expect, it } from "vitest";
import { extractGoogleSpreadsheetId } from "@/lib/google-spreadsheet-id";
import { sheetValuesToCsv } from "@/lib/google-sheets-read";

describe("google-spreadsheet-id", () => {
  it("extracts id from docs URL", () => {
    expect(
      extractGoogleSpreadsheetId(
        "https://docs.google.com/spreadsheets/d/abc123XYZ/edit#gid=0",
      ),
    ).toBe("abc123XYZ");
  });

  it("accepts bare id", () => {
    expect(extractGoogleSpreadsheetId("abc123XYZ_abcdefghij")).toBe(
      "abc123XYZ_abcdefghij",
    );
  });
});

describe("google-sheets-read", () => {
  it("converts values to csv", () => {
    const csv = sheetValuesToCsv([
      ["Name", "Email"],
      ["Alice", "alice@example.com"],
    ]);
    expect(csv).toContain("Name,Email");
    expect(csv).toContain("alice@example.com");
  });
});
