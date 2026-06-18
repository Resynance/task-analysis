import { describe, expect, it } from "vitest";
import { investigateRunSummaryLabel } from "@/lib/offboarding-review-investigate-run-display";
import type { OffboardingInvestigateRun } from "@/lib/offboarding-review-investigate-run-types";

function sampleRun(
  patch: Partial<OffboardingInvestigateRun> = {},
): OffboardingInvestigateRun {
  return {
    runId: "run-1",
    userKey: "id:user-1",
    userId: "user-1",
    email: null,
    displayName: "User One",
    relevantTaskIds: [],
    status: "running",
    startedAtIso: "2026-01-01T00:00:00.000Z",
    finishedAtIso: null,
    error: null,
    steps: [
      {
        id: "authenticity",
        label: "Authenticity report",
        status: "succeeded",
        startedAtIso: "2026-01-01T00:00:00.000Z",
        finishedAtIso: "2026-01-01T00:01:00.000Z",
        error: null,
      },
      {
        id: "similarity",
        label: "Similarity check",
        status: "running",
        startedAtIso: "2026-01-01T00:01:00.000Z",
        finishedAtIso: null,
        error: null,
      },
      {
        id: "templating",
        label: "Templating check",
        status: "pending",
        startedAtIso: null,
        finishedAtIso: null,
        error: null,
      },
    ],
    ...patch,
  };
}

describe("investigateRunSummaryLabel", () => {
  it("shows current running step with position", () => {
    expect(investigateRunSummaryLabel(sampleRun())).toBe("2/3 · Similarity check");
  });

  it("shows done label when run succeeded", () => {
    expect(
      investigateRunSummaryLabel(
        sampleRun({
          status: "succeeded",
          steps: sampleRun().steps.map((step) => ({
            ...step,
            status: "succeeded",
          })),
        }),
      ),
    ).toBe("Done · 3 steps");
  });
});
