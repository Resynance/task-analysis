import { describe, expect, it } from "vitest";

import { buildNewUsersReportPdfHtml } from "@/lib/new-users-report-pdf";
import type { NewUsersReport } from "@/lib/new-users-report-types";
import type { NewUsersTaskQualityReport } from "@/lib/new-users-themes";

const analysis: NewUsersTaskQualityReport = {
  overview: "Strong tasks anchor goals early.",
  strengths: [{ title: "Clear goals", body: "EXCELLENT prompts state success criteria." }],
  improvements: [{ title: "Scope creep", body: "Weaker tasks bundle unrelated steps." }],
};

function minimalReport(overrides: Partial<NewUsersReport> = {}): NewUsersReport {
  return {
    maxJoinDays: 14,
    projectFilter: "all",
    projectOptions: [{ value: "tryouts", label: "tryouts", count: 5 }],
    cohortSource: "fleet-export",
    fleetExportRelativePath: "users/users_with_join_dates.json",
    fleetExportExists: true,
    fleetExportMemberCount: 100,
    onboardCsvRelativePath: "onboard.csv",
    onboardCsvExists: false,
    onboardEmailCount: 0,
    cohortUserCount: 1,
    cohortWithoutJoinDate: 0,
    aggregate: {
      total: 5,
      scored: 4,
      excellent: 2,
      average: 1,
      poor: 1,
      pruned: 0,
      pending: 1,
      classified: 4,
      poorPercent: 25,
    },
    users: [
      {
        userId: null,
        userKey: null,
        encodedUserKey: null,
        email: "writer@example.com",
        displayName: "Ada Lovelace",
        dateJoinedIso: "2026-05-10T00:00:00.000Z",
        dateJoinedLabel: "May 10, 2026",
        daysSinceJoin: 6,
        tasksAllStatuses: 5,
        tasksProduction: 3,
        tasksProductionUnscored: 1,
        tasksNonProduction: 2,
        lifecycleCounts: [
          { key: "production", count: 3 },
          { key: "draft", count: 2 },
        ],
        scores: {
          total: 4,
          scored: 3,
          excellent: 2,
          average: 0,
          poor: 1,
          pruned: 0,
          pending: 1,
          classified: 3,
          poorPercent: 33,
        },
        scoresProduction: {
          total: 3,
          scored: 2,
          excellent: 2,
          average: 0,
          poor: 0,
          pruned: 0,
          pending: 1,
          classified: 2,
          poorPercent: 0,
        },
      },
    ],
    strongTaskSamples: [],
    weakTaskSamples: [],
    poorTaskSamples: [],
    ...overrides,
  };
}

describe("buildNewUsersReportPdfHtml", () => {
  it("places coaching before the writers table", () => {
    const html = buildNewUsersReportPdfHtml({
      report: minimalReport(),
      analysis,
      guidelineNames: ["Writer rubric"],
      generatedAtIso: "2026-05-16T12:00:00.000Z",
    });

    const coachingIdx = html.indexOf("Task quality coaching");
    const writersIdx = html.indexOf("Writers (1)");
    expect(coachingIdx).toBeGreaterThan(-1);
    expect(writersIdx).toBeGreaterThan(coachingIdx);
    expect(html).toContain("What strong tasks do well");
    expect(html).toContain("Clear goals");
    expect(html).toContain("Ada Lovelace");
    expect(html).toContain("writer@example.com");
    expect(html).toContain("Unscored 1");
    expect(html).toContain("Guidelines referenced");
    expect(html).not.toContain("<script>alert");
  });

  it("includes project scope when filtered", () => {
    const html = buildNewUsersReportPdfHtml({
      report: minimalReport({ projectFilter: "tryouts" }),
      analysis,
    });
    expect(html).toContain("Project scope:");
    expect(html).toContain("tryouts");
  });

  it("escapes HTML in user content", () => {
    const html = buildNewUsersReportPdfHtml({
      report: minimalReport({
        users: [
          {
            ...minimalReport().users[0]!,
            displayName: "<script>alert(1)</script>",
            email: "a<b@c.com",
          },
        ],
      }),
      analysis: {
        ...analysis,
        overview: "Overview & <em>emphasis</em>",
      },
    });

    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("a&lt;b@c.com");
  });
});
