import { describe, expect, it } from "vitest";
import {
  sanitizeFleetProfileSearchTerm,
} from "@/lib/fleet-profiles-lookup";
import {
  applyOffboardingFleetProfileIdentity,
  offboardingReviewPersonLabel,
  offboardingUserNeedsFleetProfileResolution,
  type OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";

describe("sanitizeFleetProfileSearchTerm", () => {
  it("strips PostgREST special characters like Fleet dashboard search", () => {
    expect(sanitizeFleetProfileSearchTerm("max.turner+test@fleet.so")).toBe(
      "maxturner+test@fleetso",
    );
  });

  it("returns empty string for punctuation-only input", () => {
    expect(sanitizeFleetProfileSearchTerm("...")).toBe("");
  });
});

function minimalPerson(
  patch: Partial<OffboardingReviewPerson>,
): OffboardingReviewPerson {
  return {
    id: "row-1",
    csvName: null,
    csvEmail: null,
    userId: null,
    matchedDisplayName: null,
    conclusion: null,
    source: null,
    notes: null,
    relevantTaskIds: [],
    promptCount: 0,
    latestPromptCreatedAtIso: null,
    expertTaskStats: {
      fetchedAtIso: null,
      avgCreationTimeSeconds: null,
      firstDraftAhtByEnvironment: [],
    },
    providedFeedback: null,
    qaFeedbackConflicts: {
      fetchedAtIso: null,
      conflictCount: 0,
      tasksWithConflicts: 0,
      sampleTaskIds: [],
    },
    feedbackFollowThrough: {
      fetchedAtIso: null,
      recentTaskCount: 0,
      tasksWithFeedback: 0,
      followThroughRate: null,
      summaryText: null,
    },
    results: {
      authenticity: {
        status: "not_run",
        checkedAtIso: null,
        taskCount: 0,
        highRiskCount: 0,
        maxAiScore: null,
        error: null,
      },
      similarity: {
        status: "not_run",
        checkedAtIso: null,
        taskCount: 0,
        flaggedPairCount: 0,
        maxSimilarityPercent: null,
        error: null,
      },
      templating: {
        status: "not_run",
        checkedAtIso: null,
        taskCount: 0,
        suspectedTaskCount: 0,
        templateGroupCount: 0,
        maxTemplateGroupSize: null,
        maxPairwiseOverlapPercent: null,
        error: null,
      },
    },
    workflowStatus: "pending",
    monitoringStartedAtIso: null,
    recheckAtIso: null,
    ...patch,
  };
}

describe("offboardingUserNeedsFleetProfileResolution", () => {
  const userId = "223e3e40-7d0a-4394-8676-70c9c1f6eb4b";

  it("flags rows with user id but no name or email", () => {
    expect(
      offboardingUserNeedsFleetProfileResolution(
        minimalPerson({ userId, csvName: null, csvEmail: null }),
      ),
    ).toBe(true);
  });

  it("flags rows where the display name is the raw user id", () => {
    expect(
      offboardingUserNeedsFleetProfileResolution(
        minimalPerson({
          userId,
          csvName: userId,
          csvEmail: "max@example.com",
        }),
      ),
    ).toBe(true);
  });

  it("does not flag rows with both real name and email", () => {
    expect(
      offboardingUserNeedsFleetProfileResolution(
        minimalPerson({
          userId,
          matchedDisplayName: "Max Turner",
          csvEmail: "max@example.com",
        }),
      ),
    ).toBe(false);
  });
});

describe("applyOffboardingFleetProfileIdentity", () => {
  const userId = "223e3e40-7d0a-4394-8676-70c9c1f6eb4b";

  it("replaces uuid placeholder names with Fleet profile names", () => {
    expect(
      applyOffboardingFleetProfileIdentity({
        userId,
        csvName: userId,
        matchedDisplayName: userId,
        csvEmail: null,
        fleetProfile: {
          fullName: "Max Turner",
          email: "maxwellturner@gmail.com",
        },
      }),
    ).toEqual({
      csvName: "Max Turner",
      matchedDisplayName: "Max Turner",
      csvEmail: "maxwellturner@gmail.com",
    });
  });

  it("keeps an existing real csv name over Fleet", () => {
    expect(
      applyOffboardingFleetProfileIdentity({
        userId,
        csvName: "CSV Name",
        matchedDisplayName: null,
        csvEmail: "csv@example.com",
        fleetProfile: {
          fullName: "Fleet Name",
          email: "fleet@example.com",
        },
      }),
    ).toEqual({
      csvName: "CSV Name",
      matchedDisplayName: "Fleet Name",
      csvEmail: "csv@example.com",
    });
  });

  it("skips users.json uuid placeholders in favor of added-user or Fleet names", () => {
    expect(
      applyOffboardingFleetProfileIdentity({
        userId,
        csvName: "Jared Bautista",
        matchedDisplayName: userId,
        csvEmail: "info@jaredbautista.com",
        usersJsonFullName: userId,
        usersJsonEmail: "info@jaredbautista.com",
        fleetProfile: {
          fullName: "Jared Bautista",
          email: "info@jaredbautista.com",
        },
      }),
    ).toEqual({
      csvName: "Jared Bautista",
      matchedDisplayName: "Jared Bautista",
      csvEmail: "info@jaredbautista.com",
    });
  });
});

describe("offboardingReviewPersonLabel", () => {
  it("prefers Fleet-resolved matchedDisplayName over uuid csvName", () => {
    expect(
      offboardingReviewPersonLabel({
        userId: "223e3e40-7d0a-4394-8676-70c9c1f6eb4b",
        matchedDisplayName: "Max Turner",
        csvName: "223e3e40-7d0a-4394-8676-70c9c1f6eb4b",
      }),
    ).toBe("Max Turner");
  });
});
