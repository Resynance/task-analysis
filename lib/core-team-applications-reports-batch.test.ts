import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { loadExistingBatchReports } from "@/lib/core-team-applications-reports-batch";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

describe("core-team-applications-reports-batch", () => {
  it("loads existing applicant reports from a prior batch zip", async () => {
    const zip = new JSZip();
    zip.file("reports/Jane Writer - 2026-06-04.pdf", Buffer.from("pdf-bytes"));
    zip.file(
      "manifest.json",
      JSON.stringify({
        applicants: [
          {
            userId: "user-1",
            displayName: "Jane Writer",
            email: "jane@example.com",
            reportFile: "reports/Jane Writer - 2026-06-04.pdf",
            errors: [],
          },
          {
            userId: "user-2",
            displayName: "Failed Writer",
            email: "fail@example.com",
            reportFile: null,
            errors: ["Report: generation failed"],
          },
        ],
      }),
    );

    const dir = await mkdtemp(path.join(tmpdir(), "core-team-batch-"));
    const zipPath = path.join(dir, "core-team-application-reports-latest.zip");
    await writeFile(zipPath, await zip.generateAsync({ type: "nodebuffer" }));

    const existing = await loadExistingBatchReports(zipPath);
    expect(existing.size).toBe(1);
    expect(existing.get("user-1")?.reportFile).toBe("reports/Jane Writer - 2026-06-04.pdf");
    expect(existing.get("user-1")?.pdf.toString()).toBe("pdf-bytes");
    expect(existing.has("user-2")).toBe(false);
  });
});
