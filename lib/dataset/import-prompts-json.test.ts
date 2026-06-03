import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { ingestPromptsFromPromptsDirectories } from "@/lib/dataset/import-prompts-json";

describe("ingestPromptsFromPromptsDirectories", () => {
  let tmp: string;
  let prevCwd: string;

  afterEach(() => {
    process.chdir(prevCwd);
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it("skips non-task JSON files and still imports task exports", async () => {
    prevCwd = process.cwd();
    tmp = mkdtempSync(path.join(os.tmpdir(), "ta-prompt-ingest-"));
    const promptsDir = path.join(tmp, "prompts");
    mkdirSync(promptsDir);

    writeFileSync(
      path.join(promptsDir, "tasks.json"),
      JSON.stringify([
        {
          id: "task-1",
          key: "TASK-1",
          created_at: "2026-01-01T00:00:00.000Z",
          eval_task_versions: {
            id: "v1",
            prompt: "Do something",
            env_key: "test",
          },
        },
      ]),
    );
    writeFileSync(
      path.join(promptsDir, "pass_at_k_scores.json"),
      JSON.stringify({
        fetchedAt: "2026-01-01T00:00:00.000Z",
        results: [{ fleetTaskId: "x", passAtKScore: 0.5 }],
      }),
    );

    process.chdir(tmp);

    const result = await ingestPromptsFromPromptsDirectories({
      guideline: {
        findFirst: async () => ({ id: "g1" }),
        create: async () => {
          throw new Error("should not create");
        },
      },
      prompt: {
        upsert: async () => ({}),
      },
    } as never);

    expect(result.synced).toBe(1);
    expect(
      result.skippedFiles.some((f) =>
        f.filePath.includes("pass_at_k_scores.json"),
      ),
    ).toBe(true);
    expect(result.message).toMatch(/Skipped \d+ non-task file/);
  });
});
