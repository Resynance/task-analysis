import { describe, expect, it } from "vitest";

import {
  compareTopPromptsCandidates,
  isPassAtKWithinTopPromptsCap,
  isTopPromptsEligible,
  resolveFeedbackForPrompt,
  selectTopPromptsCandidates,
  taskKeysForPrompt,
} from "./top-prompts-report";
import {
  TOP_PROMPTS_MAX_ENTRIES,
  TOP_PROMPTS_MAX_PASS_AT_K_SCORE,
} from "./top-prompts-report-types";

describe("TOP_PROMPTS_MAX_ENTRIES", () => {
  it("limits the report to five prompts", () => {
    expect(TOP_PROMPTS_MAX_ENTRIES).toBe(5);
  });
});

describe("isPassAtKWithinTopPromptsCap", () => {
  it("accepts scores strictly below 50%", () => {
    expect(isPassAtKWithinTopPromptsCap(0.499)).toBe(true);
    expect(isPassAtKWithinTopPromptsCap(0)).toBe(true);
  });

  it("rejects null and scores at or above 50%", () => {
    expect(isPassAtKWithinTopPromptsCap(null)).toBe(false);
    expect(isPassAtKWithinTopPromptsCap(0.5)).toBe(false);
    expect(isPassAtKWithinTopPromptsCap(0.75)).toBe(false);
  });

  it("uses a 50% cap constant", () => {
    expect(TOP_PROMPTS_MAX_PASS_AT_K_SCORE).toBe(0.5);
  });
});

describe("isTopPromptsEligible", () => {
  it("allows pass@k + Excellent without QA Top 10%", () => {
    expect(
      isTopPromptsEligible({
        passAtKScore: 0.3,
        rubricExcellent: true,
        hasTop10Feedback: false,
      }),
    ).toBe(true);
  });

  it("rejects pass@k at or above 50% even with Excellent", () => {
    expect(
      isTopPromptsEligible({
        passAtKScore: 0.5,
        rubricExcellent: true,
        hasTop10Feedback: false,
      }),
    ).toBe(false);
  });

  it("allows Excellent + QA Top 10% without pass@k", () => {
    expect(
      isTopPromptsEligible({
        passAtKScore: null,
        rubricExcellent: true,
        hasTop10Feedback: true,
      }),
    ).toBe(true);
  });

  it("rejects Excellent alone without pass@k or QA Top 10%", () => {
    expect(
      isTopPromptsEligible({
        passAtKScore: null,
        rubricExcellent: true,
        hasTop10Feedback: false,
      }),
    ).toBe(false);
  });

  it("rejects QA Top 10% alone", () => {
    expect(
      isTopPromptsEligible({
        passAtKScore: null,
        rubricExcellent: false,
        hasTop10Feedback: true,
      }),
    ).toBe(false);
  });

  it("allows pass@k alone for fill when under 50%", () => {
    expect(
      isTopPromptsEligible({
        passAtKScore: 0.49,
        rubricExcellent: false,
        hasTop10Feedback: false,
      }),
    ).toBe(true);
  });
});

describe("selectTopPromptsCandidates", () => {
  const t = (iso: string) => new Date(iso);

  const base = {
    sortAt: t("2026-05-10"),
    rubricExcellent: false,
    hasTop10Feedback: false,
  };

  it("prefers pass@k over rubric and QA signals", () => {
    const selected = selectTopPromptsCandidates(
      [
        {
          id: "excellent-qa",
          ...base,
          sortAt: t("2026-05-20"),
          passAtKScore: null,
          rubricExcellent: true,
          hasTop10Feedback: true,
        },
        {
          id: "passk-only",
          ...base,
          sortAt: t("2026-05-01"),
          passAtKScore: 0.4,
        },
      ].map((c) => ({ ...c })),
      1,
    );
    expect((selected[0] as { id: string }).id).toBe("passk-only");
  });

  it("prefers Excellent rubric over QA when pass@k is equal", () => {
    const selected = selectTopPromptsCandidates(
      [
        {
          id: "qa-only",
          ...base,
          passAtKScore: 0.5,
          rubricExcellent: false,
          hasTop10Feedback: true,
        },
        {
          id: "excellent",
          ...base,
          passAtKScore: 0.5,
          rubricExcellent: true,
          hasTop10Feedback: false,
        },
      ].map((c) => ({ ...c })),
      1,
    );
    expect((selected[0] as { id: string }).id).toBe("excellent");
  });

  it("prefers QA Top 10% when pass@k and rubric match", () => {
    const selected = selectTopPromptsCandidates(
      [
        {
          id: "no-qa",
          ...base,
          passAtKScore: 0.5,
          rubricExcellent: true,
          hasTop10Feedback: false,
        },
        {
          id: "with-qa",
          ...base,
          passAtKScore: 0.5,
          rubricExcellent: true,
          hasTop10Feedback: true,
        },
      ].map((c) => ({ ...c })),
      1,
    );
    expect((selected[0] as { id: string }).id).toBe("with-qa");
  });

  it("among scored tasks, prefers lower pass@k then recency", () => {
    const selected = selectTopPromptsCandidates(
      [
        { id: "high", sortAt: t("2026-05-20"), passAtKScore: 0.8, rubricExcellent: true, hasTop10Feedback: true },
        { id: "low-recent", sortAt: t("2026-05-19"), passAtKScore: 0.2, rubricExcellent: true, hasTop10Feedback: true },
        { id: "low-old", sortAt: t("2026-05-01"), passAtKScore: 0.2, rubricExcellent: true, hasTop10Feedback: true },
      ].map((c) => ({ ...c })),
      2,
    );
    expect(selected.map((c) => (c as { id: string }).id)).toEqual([
      "low-recent",
      "low-old",
    ]);
  });
});

describe("resolveFeedbackForPrompt", () => {
  it("matches feedback indexed by task_id when prompt only has sourceId", () => {
    const feedback = {
      taskKey: null,
      taskId: "fleet-uuid-1",
      sourceCreated: null,
      createdAt: new Date("2026-05-01"),
      extra: {},
    };
    const byTaskKey = new Map([["fleet-uuid-1", feedback]]);
    const hit = resolveFeedbackForPrompt(
      { sourceKey: "task_abc_long_key", sourceId: "fleet-uuid-1" },
      byTaskKey,
    );
    expect(hit).toBe(feedback);
  });

  it("tries both sourceKey and sourceId on the prompt", () => {
    expect(
      taskKeysForPrompt({
        sourceKey: "task_a",
        sourceId: "id-b",
      }),
    ).toEqual(["task_a", "id-b"]);
  });
});

describe("compareTopPromptsCandidates", () => {
  it("returns zero for equal inputs", () => {
    const at = new Date("2026-05-10");
    expect(
      compareTopPromptsCandidates(
        {
          sortAt: at,
          passAtKScore: 0.5,
          rubricExcellent: true,
          hasTop10Feedback: true,
        },
        {
          sortAt: at,
          passAtKScore: 0.5,
          rubricExcellent: true,
          hasTop10Feedback: true,
        },
      ),
    ).toBe(0);
  });
});
