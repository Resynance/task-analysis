import { describe, expect, it } from "vitest";
import {
  compareOffboardingRosterExport,
  formatCompareSnapshotsAsSheetCsv,
  type OffboardingRosterCompareSnapshot,
} from "@/lib/offboarding-review-roster-compare";

function dashboardMap(
  rows: OffboardingRosterCompareSnapshot[],
): Map<string, OffboardingRosterCompareSnapshot> {
  const map = new Map<string, OffboardingRosterCompareSnapshot>();
  for (const row of rows) {
    const key = row.email ? `email:${row.email}` : `name:${row.name}`;
    map.set(key, row);
  }
  return map;
}

describe("offboarding-review-roster-compare", () => {
  it("finds missing users, extras, and field differences", () => {
    const exportCsv = `Name,Email,Conclusion,Notes,Status
Alice,alice@example.com,New conclusion,Updated note,Monitoring
Carol,carol@example.com,,,Cleared`;

    const result = compareOffboardingRosterExport({
      exportCsvContent: exportCsv,
      dashboardSnapshot: dashboardMap([
        {
          email: "alice@example.com",
          name: "Alice",
          conclusion: "Old conclusion",
          source: "Slack",
          notes: "Old note",
          relevantTaskIds: [],
          workflowStatus: "pending",
          userId: "user-1",
          addedManually: false,
        },
        {
          email: "bob@example.com",
          name: "Bob",
          conclusion: null,
          source: null,
          notes: null,
          relevantTaskIds: [],
          workflowStatus: "boot",
          userId: "user-2",
          addedManually: true,
        },
      ]),
    });

    expect(result.missingFromDashboard).toHaveLength(1);
    expect(result.missingFromDashboard[0]?.email).toBe("carol@example.com");
    expect(result.onlyOnDashboard).toHaveLength(1);
    expect(result.onlyOnDashboard[0]?.email).toBe("bob@example.com");
    expect(result.onlyOnDashboardCsv).toContain("bob@example.com");
    expect(result.onlyOnDashboardCsv).toContain("Bob");
    expect(result.differing).toHaveLength(1);
    expect(result.differing[0]?.email).toBe("alice@example.com");
    expect(result.differing[0]?.changes.some((c) => c.field === "conclusion")).toBe(true);
    expect(result.inSyncCount).toBe(0);
  });

  it("reports in sync when values match", () => {
    const exportCsv = `Name,Email,Status
Bob,bob@example.com,Pending`;

    const result = compareOffboardingRosterExport({
      exportCsvContent: exportCsv,
      dashboardSnapshot: dashboardMap([
        {
          email: "bob@example.com",
          name: "Bob",
          conclusion: null,
          source: null,
          notes: null,
          relevantTaskIds: [],
          workflowStatus: "pending",
          userId: null,
          addedManually: false,
        },
      ]),
    });

    expect(result.inSyncCount).toBe(1);
    expect(result.missingFromDashboard).toHaveLength(0);
    expect(result.onlyOnDashboard).toHaveLength(0);
    expect(result.differing).toHaveLength(0);
  });

  it("uses export header column order for only-on-dashboard csv", () => {
    const exportCsv = `Email,Name,Status
x@example.com,X,Pending`;

    const { csv } = formatCompareSnapshotsAsSheetCsv(
      [
        {
          email: "bob@example.com",
          name: "Bob",
          conclusion: null,
          source: "Manual",
          notes: null,
          relevantTaskIds: [],
          workflowStatus: "boot",
          userId: null,
          addedManually: true,
        },
      ],
      exportCsv,
    );

    expect(csv.startsWith("Email,Name,Status")).toBe(true);
    expect(csv).toContain("bob@example.com,Bob");
  });
});
