import { describe, expect, it } from "vitest";
import {
  parseProjectMassImportSelection,
  projectKeyFiltersForMassImport,
} from "@/lib/configuration-project-mass-import";
import {
  createdSinceFromWindowDays,
  parseProjectMassImportWindowDays,
} from "@/lib/configuration-project-mass-import-options";

describe("parseProjectMassImportSelection", () => {
  it("accepts concrete project slugs", () => {
    expect(parseProjectMassImportSelection("tryouts")).toBe("tryouts");
    expect(parseProjectMassImportSelection("long-horizon")).toBe("long-horizon");
  });

  it("trims whitespace and lowercases", () => {
    expect(parseProjectMassImportSelection("  Tryouts  ")).toBe("tryouts");
  });

  it("rejects all, unassigned, and empty values", () => {
    expect(parseProjectMassImportSelection("all")).toBeNull();
    expect(parseProjectMassImportSelection("_unassigned")).toBeNull();
    expect(parseProjectMassImportSelection("")).toBeNull();
    expect(parseProjectMassImportSelection(null)).toBeNull();
  });
});

describe("projectKeyFiltersForMassImport", () => {
  it("expands known alias groups", () => {
    const filters = projectKeyFiltersForMassImport("long-horizon");
    expect(filters).toContain("long-horizon");
    expect(filters).toContain("finance_long_horizon");
  });

  it("returns a single slug for ordinary projects", () => {
    expect(projectKeyFiltersForMassImport("tryouts")).toEqual(["tryouts"]);
  });
});

describe("parseProjectMassImportWindowDays", () => {
  it("accepts 7, 14, and 30", () => {
    expect(parseProjectMassImportWindowDays(7)).toBe(7);
    expect(parseProjectMassImportWindowDays("14")).toBe(14);
    expect(parseProjectMassImportWindowDays(30)).toBe(30);
  });

  it("rejects unsupported windows", () => {
    expect(parseProjectMassImportWindowDays(10)).toBeNull();
    expect(parseProjectMassImportWindowDays("")).toBeNull();
    expect(parseProjectMassImportWindowDays(null)).toBeNull();
  });
});

describe("createdSinceFromWindowDays", () => {
  it("subtracts whole days from now", () => {
    const now = new Date("2026-06-04T12:00:00.000Z");
    expect(createdSinceFromWindowDays(7, now).toISOString()).toBe(
      "2026-05-28T12:00:00.000Z",
    );
  });
});
