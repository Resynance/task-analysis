import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("ai-detection-store", () => {
  let tempDir = "";
  let previousEnv: string | undefined;

  beforeEach(() => {
    tempDir = mkdtempSync(path.join(tmpdir(), "ai-detection-store-"));
    previousEnv = process.env.TASK_ANALYSIS_AI_DETECTION_RESULTS_JSON;
    process.env.TASK_ANALYSIS_AI_DETECTION_RESULTS_JSON = path.join(
      tempDir,
      "detection-results.json",
    );
  });

  afterEach(() => {
    if (previousEnv === undefined) {
      delete process.env.TASK_ANALYSIS_AI_DETECTION_RESULTS_JSON;
    } else {
      process.env.TASK_ANALYSIS_AI_DETECTION_RESULTS_JSON = previousEnv;
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("saves and reloads detection results by prompt id", async () => {
    const store = await import("@/lib/ai-detection-store");

    await store.saveAiDetectionResults([
      {
        promptId: "prompt-1",
        analyzedAtIso: "2026-06-01T12:00:00.000Z",
        llm: {
          risk: "high",
          aiGeneratedScore: 88,
          rationale: "Overly polished phrasing.",
          evidence: ["leverage", "comprehensive"],
        },
      },
    ]);

    const loaded = store.loadAiDetectionResultsForPromptIds(["prompt-1", "prompt-2"]);
    expect(loaded.get("prompt-1")?.llm.aiGeneratedScore).toBe(88);
    expect(loaded.has("prompt-2")).toBe(false);
    expect(store.loadAiDetectionResultsUpdatedAtIso()).toBeTruthy();

    await store.saveAiDetectionResults([
      {
        promptId: "prompt-2",
        analyzedAtIso: "2026-06-02T12:00:00.000Z",
        llm: {
          risk: "low",
          aiGeneratedScore: 12,
          rationale: "Conversational and specific.",
          evidence: [],
        },
      },
    ]);

    const file = JSON.parse(
      readFileSync(path.join(tempDir, "detection-results.json"), "utf8"),
    ) as { byPromptId: Record<string, unknown> };
    expect(Object.keys(file.byPromptId)).toEqual(["prompt-1", "prompt-2"]);
  });
});
