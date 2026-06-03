import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  listFeedbackCsvFilesUnderRoot,
  projectAndEnvFromFeedbackCsvPath,
} from "@/lib/dataset/feedback-csv";

describe("listFeedbackCsvFilesUnderRoot", () => {
  let tmp: string;

  afterEach(() => {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("collects top-level csv files and one level under subfolders", () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ta-feedback-csv-"));
    fs.writeFileSync(path.join(tmp, "export_drop.csv"), "x");
    fs.mkdirSync(path.join(tmp, "myproject"));
    fs.writeFileSync(path.join(tmp, "myproject", "prod.csv"), "y");
    fs.mkdirSync(path.join(tmp, "samples"));
    fs.writeFileSync(path.join(tmp, "samples", "fixture.csv"), "z");
    fs.mkdirSync(path.join(tmp, "emptydir"));

    const files = listFeedbackCsvFilesUnderRoot(tmp);
    expect(files.sort()).toEqual(
      [
        path.join(tmp, "export_drop.csv"),
        path.join(tmp, "myproject", "prod.csv"),
        path.join(tmp, "samples", "fixture.csv"),
      ].sort(),
    );
  });
});

describe("projectAndEnvFromFeedbackCsvPath", () => {
  it("uses folder name as project for nested csv", () => {
    const root = path.join("/repo", "feedback");
    const file = path.join(root, "tryouts", "april.csv");
    expect(projectAndEnvFromFeedbackCsvPath(file, root)).toEqual({
      projectKey: "tryouts",
      envKey: "april",
    });
  });

  it("uses file stem for top-level csv when relative path is a single segment", () => {
    const root = path.join("/repo", "feedback");
    const file = path.join(root, "Fleet_export.csv");
    expect(projectAndEnvFromFeedbackCsvPath(file, root)).toEqual({
      projectKey: "fleet_export",
      envKey: "fleet_export",
    });
  });
});
