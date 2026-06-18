import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePromptsCsvFile } from "@/lib/dataset/prompts-csv";

describe("parsePromptsCsvFile (tryouts-style)", () => {
  it("reads env_key from tryouts export columns", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tryouts-csv-"));
    const filePath = path.join(dir, "tryouts.csv");
    writeFileSync(
      filePath,
      [
        "task_id,task_key,created_at,created_by_id,created_by_name,created_by_email,lifecycle_status,prompt,env_key,environment_name",
        '"id-1","task_1","2026-01-01T00:00:00Z","u1","Ada","a@example.com","production","Do the thing","fos-hr","FOS HR"',
        '"id-2","task_2","2026-01-01T00:00:00Z","u2","Bob","b@example.com","production","Another task","sre","SRE"',
      ].join("\n"),
      "utf8",
    );

    const rows = parsePromptsCsvFile(filePath);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.eval_task_versions?.env_key).toBe("fos-hr");
    expect(rows[1]?.eval_task_versions?.env_key).toBe("sre");

    rmSync(dir, { recursive: true, force: true });
  });

  it("falls back to slug from environment_name when env_key is empty", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tryouts-csv-"));
    const filePath = path.join(dir, "tryouts.csv");
    writeFileSync(
      filePath,
      [
        "task_id,task_key,created_at,lifecycle_status,prompt,env_key,environment_name",
        '"id-3","task_3","2026-01-01T00:00:00Z","production","Hello","","Quickbooks"',
      ].join("\n"),
      "utf8",
    );

    const rows = parsePromptsCsvFile(filePath);
    expect(rows[0]?.eval_task_versions?.env_key).toBe("quickbooks");

    rmSync(dir, { recursive: true, force: true });
  });

  it("reads user_story and scenario_title columns", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tryouts-csv-"));
    const filePath = path.join(dir, "tryouts.csv");
    writeFileSync(
      filePath,
      [
        "task_id,task_key,created_at,lifecycle_status,prompt,env_key,user_story,scenario_title,task_scenario_id",
        '"id-4","task_4","2026-01-01T00:00:00Z","production","Hello","harbor","As a user, I want …","Checkout",42',
      ].join("\n"),
      "utf8",
    );

    const rows = parsePromptsCsvFile(filePath);
    expect(rows[0]).toMatchObject({
      user_story: "As a user, I want …",
      scenario_title: "Checkout",
      task_scenario_id: 42,
    });

    rmSync(dir, { recursive: true, force: true });
  });
});
