import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { AiDetectionLlmResult } from "@/lib/ai-detection-types";

const RELATIVE_DEFAULT = "projects/ai-detection/detection-results.json";

const riskSchema = z.enum(["low", "medium", "high"]);

const llmResultSchema = z.object({
  risk: riskSchema,
  aiGeneratedScore: z.number().min(0).max(100),
  rationale: z.string().min(1),
  evidence: z.array(z.string()).default([]),
});

const storedEntrySchema = z.object({
  promptId: z.string().min(1),
  analyzedAtIso: z.string().min(1),
  llm: llmResultSchema,
});

const resultsFileSchema = z.object({
  updatedAtIso: z.string().min(1),
  byPromptId: z.record(z.string(), storedEntrySchema),
});

export type AiDetectionStoredResult = {
  promptId: string;
  analyzedAtIso: string;
  llm: AiDetectionLlmResult;
};

type AiDetectionResultsFile = z.infer<typeof resultsFileSchema>;

function getAiDetectionResultsAbsolutePath(): string {
  const configured = (process.env.TASK_ANALYSIS_AI_DETECTION_RESULTS_JSON ?? "").trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...RELATIVE_DEFAULT.split("/"));
}

function readAiDetectionResultsFile(): AiDetectionResultsFile {
  const file = getAiDetectionResultsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byPromptId: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return resultsFileSchema.parse(parsed);
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byPromptId: {} };
  }
}

export function loadAiDetectionResultsUpdatedAtIso(): string | null {
  const file = readAiDetectionResultsFile();
  if (Object.keys(file.byPromptId).length === 0) return null;
  return file.updatedAtIso;
}

export function loadAiDetectionResultsForPromptIds(
  promptIds: string[],
): Map<string, AiDetectionStoredResult> {
  const file = readAiDetectionResultsFile();
  const out = new Map<string, AiDetectionStoredResult>();
  for (const promptId of promptIds) {
    const entry = file.byPromptId[promptId];
    if (entry) out.set(promptId, entry);
  }
  return out;
}

export async function saveAiDetectionResults(
  entries: AiDetectionStoredResult[],
): Promise<void> {
  if (entries.length === 0) return;

  const file = readAiDetectionResultsFile();
  for (const entry of entries) {
    file.byPromptId[entry.promptId] = entry;
  }
  file.updatedAtIso = new Date().toISOString();

  const outPath = getAiDetectionResultsAbsolutePath();
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
}

export function getAiDetectionResultsAbsolutePathForUi(): string {
  return getAiDetectionResultsAbsolutePath();
}
