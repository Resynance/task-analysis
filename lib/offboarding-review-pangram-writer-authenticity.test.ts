import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { analyzeOffboardingPangramWriterAuthenticity } from "@/lib/offboarding-review-pangram-writer-authenticity";
import { analyzeUserTaskAuthenticity } from "@/lib/user-task-authenticity-analysis";
import { detectAiWithPangramBatch } from "@/lib/pangram-ai-detection";

vi.mock("@/lib/offboarding-review-flagged-authenticity-tasks", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/lib/offboarding-review-flagged-authenticity-tasks")
  >();
  return {
    ...actual,
    loadFlaggedAuthenticityInputTasks: vi.fn(async () => ({
      tasks: [],
      unresolvedRefs: [],
      skippedNoPrompt: 0,
    })),
  };
});

vi.mock("@/lib/user-task-authenticity-analysis", () => ({
  analyzeUserTaskAuthenticity: vi.fn(),
  deterministicAuthenticityResultsFromInputTasks: vi.fn((tasks: { id: string }[]) =>
    tasks.map((task) => makeTask(task.id)),
  ),
}));

vi.mock("@/lib/pangram-ai-detection", () => ({
  detectAiWithPangramBatch: vi.fn(),
  pangramAiScorePercent: vi.fn(() => 42),
  topPangramWindows: vi.fn(() => []),
}));

function makeTask(id: string) {
  return {
    id,
    sourceIndex: 0,
    title: null,
    createdBy: "user-1",
    project: "proj",
    environment: "prod",
    createdAtIso: "2026-01-01T00:00:00.000Z",
    aht: null,
    text: `Prompt for ${id}`,
    textPreview: `Prompt for ${id}`,
    deterministicScore: 0,
    risk: "low" as const,
    signals: [],
    nearestNeighbor: null,
    templateGroupSize: 0,
    llm: null,
    llmReviews: [],
  };
}

describe("analyzeOffboardingPangramWriterAuthenticity", () => {
  const prisma = {} as PrismaClient;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses production tasks when at least 10 are available", async () => {
    const productionTasks = Array.from({ length: 10 }, (_, index) =>
      makeTask(`prod-${index}`),
    );
    vi.mocked(analyzeUserTaskAuthenticity).mockResolvedValueOnce({
      loadError: null,
      tasks: productionTasks,
      summary: {} as never,
      truncated: false,
      promptCount: 10,
      skippedEmptyBody: 0,
    });
    vi.mocked(detectAiWithPangramBatch).mockResolvedValue(
      productionTasks.map(() => ({
        headline: "Human",
        predictionShort: null,
        prediction: null,
        fractionAi: 0.1,
        fractionAiAssisted: 0,
        fractionHuman: 0.9,
        windows: [],
        error: null,
      })),
    );

    const result = await analyzeOffboardingPangramWriterAuthenticity(prisma, {
      userId: "user-1",
      maxTasks: 10,
    });

    expect(analyzeUserTaskAuthenticity).toHaveBeenCalledTimes(1);
    expect(result.usedProductionOnly).toBe(true);
    expect(result.tasks).toHaveLength(10);
    expect(result.tasks[0]?.pangram?.aiScorePercent).toBe(42);
  });

  it("falls back to recent tasks when fewer than 10 production tasks exist", async () => {
    const productionTasks = [makeTask("prod-1"), makeTask("prod-2")];
    const recentTasks = Array.from({ length: 10 }, (_, index) =>
      makeTask(`recent-${index}`),
    );
    vi.mocked(analyzeUserTaskAuthenticity)
      .mockResolvedValueOnce({
        loadError: null,
        tasks: productionTasks,
        summary: {} as never,
        truncated: false,
        promptCount: 2,
        skippedEmptyBody: 0,
      })
      .mockResolvedValueOnce({
        loadError: null,
        tasks: recentTasks,
        summary: {} as never,
        truncated: false,
        promptCount: 12,
        skippedEmptyBody: 0,
      });
    vi.mocked(detectAiWithPangramBatch).mockResolvedValue(
      recentTasks.map(() => ({
        headline: "Mixed",
        predictionShort: null,
        prediction: null,
        fractionAi: 0.5,
        fractionAiAssisted: 0,
        fractionHuman: 0.5,
        windows: [],
        error: null,
      })),
    );

    const result = await analyzeOffboardingPangramWriterAuthenticity(prisma, {
      userId: "user-1",
      maxTasks: 10,
    });

    expect(analyzeUserTaskAuthenticity).toHaveBeenCalledTimes(2);
    expect(result.usedProductionOnly).toBe(false);
    expect(result.tasks.map((task) => task.id)).toEqual(
      recentTasks.map((task) => task.id),
    );
  });

  it("includes flagged tasks even when standard selection is capped", async () => {
    const { loadFlaggedAuthenticityInputTasks } = await import(
      "@/lib/offboarding-review-flagged-authenticity-tasks"
    );
    vi.mocked(loadFlaggedAuthenticityInputTasks).mockResolvedValueOnce({
      tasks: [
        {
          id: "TASK-flagged",
          sourceIndex: 0,
          title: null,
          text: "flagged prompt",
          createdBy: "user-1",
          project: null,
          environment: null,
          createdAtIso: null,
        },
      ],
      unresolvedRefs: [],
      skippedNoPrompt: 0,
    });

    const productionTasks = Array.from({ length: 10 }, (_, index) =>
      makeTask(`prod-${index}`),
    );
    vi.mocked(analyzeUserTaskAuthenticity).mockResolvedValueOnce({
      loadError: null,
      tasks: productionTasks,
      summary: {} as never,
      truncated: false,
      promptCount: 10,
      skippedEmptyBody: 0,
    });
    vi.mocked(detectAiWithPangramBatch).mockResolvedValue(
      Array.from({ length: 11 }, () => ({
        headline: "Human",
        predictionShort: null,
        prediction: null,
        fractionAi: 0.1,
        fractionAiAssisted: 0,
        fractionHuman: 0.9,
        windows: [],
        error: null,
      })),
    );

    const result = await analyzeOffboardingPangramWriterAuthenticity(prisma, {
      userId: "user-1",
      maxTasks: 10,
      relevantTaskIds: ["TASK-flagged"],
    });

    expect(result.tasks.map((task) => task.id)).toContain("TASK-flagged");
    expect(result.tasks.length).toBe(11);
  });
});
