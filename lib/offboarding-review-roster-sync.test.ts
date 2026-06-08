import { describe, expect, it } from "vitest";
import {
  parseOffboardingRosterCsv,
  parseSheetWorkflowStatus,
  planOffboardingRosterSync,
  serializeOffboardingRosterCsv,
} from "@/lib/offboarding-review-roster-sync";

describe("offboarding-review-roster-sync", () => {
  it("parses roster CSV columns including status", () => {
    const content = `Name,Email,Conclusion,Source,Notes,Relevant Task IDs,Status
Alice,alice@example.com,Review,Slack,Note one,task_abc,Monitoring
Bob,bob@example.com,,,,,Pending`;

    const parsed = parseOffboardingRosterCsv(content);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.email).toBe("alice@example.com");
    expect(parsed.rows[0]?.status).toBe("monitoring");
    expect(parsed.rows[1]?.status).toBe("pending");
  });

  it("maps human-readable status labels", () => {
    expect(parseSheetWorkflowStatus("Thread created")).toBe("thread_created");
    expect(parseSheetWorkflowStatus("Cleared")).toBe("cleared");
  });

  it("plans new rows and csv updates without applying", () => {
    const local = `Name,Email,Conclusion,Source,Notes
Alice,alice@example.com,Old conclusion,Slack,Old notes`;

    const source = `Name,Email,Conclusion,Source,Notes,Status
Alice,alice@example.com,New conclusion,Slack,Updated notes,Monitoring
Carol,carol@example.com,,Sheet,,Cleared`;

    const plan = planOffboardingRosterSync({
      sourceContent: source,
      sourceKind: "manual_csv",
      sourceLabel: "test-source.csv",
      statusPolicy: "fill_missing",
      localCsvContent: local,
    });

    expect(plan.addedToCsv).toEqual([{ email: "carol@example.com", name: "Carol" }]);
    expect(plan.updatedInCsv).toHaveLength(1);
    expect(plan.updatedInCsv[0]?.email).toBe("alice@example.com");
    expect(plan.applied).toBe(false);
  });

  it("round-trips serialize after parse", () => {
    const content = `Name,Email,Status
Zed,zed@example.com,Boot`;
    const parsed = parseOffboardingRosterCsv(content);
    const out = serializeOffboardingRosterCsv(parsed);
    const reparsed = parseOffboardingRosterCsv(out);
    expect(reparsed.rows[0]?.email).toBe("zed@example.com");
    expect(reparsed.rows[0]?.status).toBe("boot");
  });

  it("plans status updates when sheet_wins", () => {
    const source = `Name,Email,Status
Alice,alice@example.com,Cleared`;

    const plan = planOffboardingRosterSync({
      sourceContent: source,
      sourceKind: "manual_csv",
      sourceLabel: "source.csv",
      statusPolicy: "sheet_wins",
    });

    expect(plan.statusUpdates).toHaveLength(1);
    expect(plan.statusUpdates[0]?.to).toBe("cleared");
  });

  it("skips status import when dashboard_wins", () => {
    const source = `Name,Email,Status
Alice,alice@example.com,Cleared`;

    const plan = planOffboardingRosterSync({
      sourceContent: source,
      sourceKind: "manual_csv",
      sourceLabel: "source.csv",
      statusPolicy: "dashboard_wins",
    });

    expect(plan.statusUpdates).toHaveLength(0);
    expect(plan.statusSkipped).toBe(1);
  });
});
