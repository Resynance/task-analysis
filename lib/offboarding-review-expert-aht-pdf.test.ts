import { describe, expect, it } from "vitest";
import {
  buildOffboardingExpertAhtReportHtml,
  expertTaskStatsHasReportableAht,
  overallFirstDraftAhtLabel,
} from "@/lib/offboarding-review-expert-aht-pdf";

describe("buildOffboardingExpertAhtReportHtml", () => {
  it("renders overall and per-environment first-draft AHT", () => {
    const html = buildOffboardingExpertAhtReportHtml({
      generatedAtIso: "2026-06-01T12:00:00.000Z",
      user: {
        userId: "user-1",
        displayName: "Alex Example",
        email: "alex@example.com",
      },
      stats: {
        avgCreationTimeSeconds: 33 * 60,
        fetchedAtIso: "2026-05-31T10:00:00.000Z",
        totalSubmissions: 42,
        tasksCompleted: 38,
        acceptanceRate: 91,
        firstDraftAhtByEnvironment: [
          {
            groupKey: "finance",
            label: "Finance",
            avgCreationTimeSeconds: 33 * 60,
            taskCount: 12,
          },
          {
            groupKey: "harbor",
            label: "Harbor",
            avgCreationTimeSeconds: 20 * 60,
            taskCount: 8,
          },
        ],
      },
    });

    expect(html).toContain("First-draft AHT &amp; Fleet profile");
    expect(html).toContain("Overall first-draft AHT");
    expect(html).toContain(overallFirstDraftAhtLabel({
      avgCreationTimeSeconds: 33 * 60,
      fetchedAtIso: "2026-05-31T10:00:00.000Z",
      totalSubmissions: 42,
      tasksCompleted: 38,
      acceptanceRate: 91,
      firstDraftAhtByEnvironment: [
        {
          groupKey: "finance",
          label: "Finance",
          avgCreationTimeSeconds: 33 * 60,
          taskCount: 12,
        },
        {
          groupKey: "harbor",
          label: "Harbor",
          avgCreationTimeSeconds: 20 * 60,
          taskCount: 8,
        },
      ],
    }));
    expect(html).toContain("Finance");
    expect(html).toContain("Harbor");
    expect(html).toContain("91%");
    expect(html).toContain("Fleet profile fetched");
  });
});

describe("expertTaskStatsHasReportableAht", () => {
  it("returns false for an empty snapshot", () => {
    expect(
      expertTaskStatsHasReportableAht({
        avgCreationTimeSeconds: null,
        fetchedAtIso: null,
        totalSubmissions: null,
        tasksCompleted: null,
        acceptanceRate: null,
        firstDraftAhtByEnvironment: [],
      }),
    ).toBe(false);
  });

  it("returns true when first-draft buckets exist", () => {
    expect(
      expertTaskStatsHasReportableAht({
        avgCreationTimeSeconds: null,
        fetchedAtIso: "2026-01-01T00:00:00.000Z",
        totalSubmissions: null,
        tasksCompleted: null,
        acceptanceRate: null,
        firstDraftAhtByEnvironment: [
          {
            groupKey: "finance",
            label: "Finance",
            avgCreationTimeSeconds: 1800,
            taskCount: 3,
          },
        ],
      }),
    ).toBe(true);
  });
});
