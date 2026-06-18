import { describe, expect, it } from "vitest";
import {
  buildOffboardingInvestigateSteps,
  normalizeOffboardingInvestigateRunForResume,
} from "@/lib/offboarding-review-investigate-run";
import type { OffboardingInvestigateRun } from "@/lib/offboarding-review-investigate-run-types";

describe("buildOffboardingInvestigateSteps", () => {
  it("runs Pangram authenticity and task rejection by default for task writers", () => {
    expect(
      buildOffboardingInvestigateSteps({
        notes: null,
        source: null,
        conclusion: null,
      }),
    ).toEqual([
      "pangram_writer_authenticity",
      "similarity",
      "templating",
      "high_rejection",
    ]);
  });

  it("runs LLM authenticity for the QA feedback roster", () => {
    expect(
      buildOffboardingInvestigateSteps(
        {
          notes: null,
          source: null,
          conclusion: null,
        },
        "qa_feedback",
      ),
    ).toEqual(["authenticity", "similarity", "templating"]);
  });

  it("adds feedback follow-through when ignores-feedback flag is present", () => {
    expect(
      buildOffboardingInvestigateSteps({
        notes: "Flag: repeatedly ignores QA feedback",
        source: null,
        conclusion: null,
      }),
    ).toEqual([
      "pangram_writer_authenticity",
      "similarity",
      "templating",
      "high_rejection",
      "feedback_follow_through",
    ]);
  });

  it("adds high rejection for QA roster when rejection flag is present", () => {
    expect(
      buildOffboardingInvestigateSteps(
        {
          notes: "high task rejection rate",
          source: null,
          conclusion: null,
        },
        "qa_feedback",
      ),
    ).toEqual(["authenticity", "similarity", "templating", "high_rejection"]);
  });

  it("does not add high rejection for QA roster without a rejection flag", () => {
    expect(
      buildOffboardingInvestigateSteps(
        {
          notes: null,
          source: null,
          conclusion: null,
        },
        "qa_feedback",
      ),
    ).toEqual(["authenticity", "similarity", "templating"]);
  });

  it("includes feedback follow-through after default task rejection when both flags are present", () => {
    expect(
      buildOffboardingInvestigateSteps({
        notes: "repeatedly ignores qa feedback; high rejection rate on tasks",
        source: "senior review",
        conclusion: null,
      }),
    ).toEqual([
      "pangram_writer_authenticity",
      "similarity",
      "templating",
      "high_rejection",
      "feedback_follow_through",
    ]);
  });

  it("resets interrupted running steps to pending", () => {
    const run: OffboardingInvestigateRun = {
      runId: "run-1",
      userKey: "id:user-1",
      userId: "user-1",
      email: null,
      displayName: "User",
      relevantTaskIds: [],
      status: "running",
      startedAtIso: "2026-01-01T00:00:00.000Z",
      finishedAtIso: null,
      error: null,
      steps: [
        {
          id: "pangram_writer_authenticity",
          label: "Pangram authenticity report",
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
      ],
    };

    const normalized = normalizeOffboardingInvestigateRunForResume(run);
    expect(normalized.steps[1]?.status).toBe("pending");
    expect(normalized.status).toBe("running");
    expect(normalized.error).toBeNull();
  });

  it("marks run failed when a fatal step already failed", () => {
    const run: OffboardingInvestigateRun = {
      runId: "run-2",
      userKey: "id:user-2",
      userId: "user-2",
      email: null,
      displayName: "User",
      relevantTaskIds: [],
      status: "running",
      startedAtIso: "2026-01-01T00:00:00.000Z",
      finishedAtIso: null,
      error: null,
      steps: [
        {
          id: "pangram_writer_authenticity",
          label: "Pangram authenticity report",
          status: "failed",
          startedAtIso: "2026-01-01T00:00:00.000Z",
          finishedAtIso: "2026-01-01T00:01:00.000Z",
          error: "Pangram unavailable",
        },
      ],
    };

    const normalized = normalizeOffboardingInvestigateRunForResume(run);
    expect(normalized.status).toBe("failed");
    expect(normalized.error).toBe("Pangram unavailable");
  });
});
