import "server-only";

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { chromium } from "playwright";
import type { PrismaClient } from "@/generated/prisma/client";
import { loadCoreTeamApplicantRecords } from "@/lib/core-team-applications-applicants";
import { fetchCoreTeamApplicantFleetData } from "@/lib/core-team-applications";
import { loadCoreTeamApplicantReportPdfInput } from "@/lib/core-team-applications-report-pdf-data";
import { buildCoreTeamApplicantReportHtml } from "@/lib/core-team-applications-report-pdf";
import { runCoreTeamApplicantSlackEngagementInsight } from "@/lib/core-team-applications-slack-engagement-run";
import type {
  CoreTeamReportsBatchOptions,
  CoreTeamReportsBatchProgressEvent,
  CoreTeamReportsBatchStep,
} from "@/lib/core-team-applications-reports-batch-types";

const BATCH_DIR_RELATIVE = "projects/core-team-applications/reports-batch";
const LATEST_ZIP_BASENAME = "core-team-application-reports-latest.zip";

type ExistingApplicantReport = {
  userId: string;
  displayName: string;
  email: string | null;
  reportFile: string;
  pdf: Buffer;
};

type BatchManifestApplicant = {
  userId?: string;
  displayName?: string;
  email?: string | null;
  reportFile?: string | null;
  errors?: string[];
};

function normalizeUserId(userId: string): string {
  return userId.trim().toLowerCase();
}

function applicantReportGenerationFailed(errors: string[] | undefined): boolean {
  return (errors ?? []).some((entry) => entry.startsWith("Report:"));
}

export async function loadExistingBatchReports(
  zipPath = getCoreTeamReportsLatestZipPath(),
): Promise<Map<string, ExistingApplicantReport>> {
  if (!existsSync(zipPath)) {
    return new Map();
  }

  try {
    const archive = await readFile(zipPath);
    const zip = await JSZip.loadAsync(archive);
    const manifestFile = zip.file("manifest.json");
    if (!manifestFile) {
      return new Map();
    }

    const manifest = JSON.parse(await manifestFile.async("string")) as {
      applicants?: BatchManifestApplicant[];
    };

    const existing = new Map<string, ExistingApplicantReport>();
    for (const entry of manifest.applicants ?? []) {
      const userId = entry.userId?.trim();
      const reportFile = entry.reportFile?.trim();
      if (!userId || !reportFile) continue;
      if (applicantReportGenerationFailed(entry.errors)) continue;

      const pdfEntry = zip.file(reportFile);
      if (!pdfEntry) continue;

      const pdf = Buffer.from(await pdfEntry.async("nodebuffer"));
      existing.set(normalizeUserId(userId), {
        userId,
        displayName: entry.displayName?.trim() || userId,
        email: entry.email ?? null,
        reportFile,
        pdf,
      });
    }

    return existing;
  } catch {
    return new Map();
  }
}

function fileSafeName(value: string): string {
  const cleaned = value
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Unknown applicant";
}

async function renderPdfFromHtml(html: string): Promise<Buffer> {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle" });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "10mm", right: "10mm", bottom: "10mm", left: "10mm" },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

export function getCoreTeamReportsBatchDirectory(): string {
  return path.join(process.cwd(), ...BATCH_DIR_RELATIVE.split("/"));
}

export function getCoreTeamReportsLatestZipPath(): string {
  return path.join(getCoreTeamReportsBatchDirectory(), LATEST_ZIP_BASENAME);
}

export async function runCoreTeamApplicationsReportsBatch(
  prisma: PrismaClient,
  input: {
    cookie: string;
    options?: CoreTeamReportsBatchOptions;
    onEvent?: (event: CoreTeamReportsBatchProgressEvent) => void;
  },
): Promise<{
  zipAbsolutePath: string;
  filename: string;
  reportCount: number;
  generatedCount: number;
  skippedCount: number;
  failedCount: number;
}> {
  const refreshFleet = input.options?.refreshFleet ?? true;
  const runSlackAnalysis = input.options?.runSlackAnalysis ?? true;
  const skipExisting = input.options?.skipExisting ?? true;
  const emit = input.onEvent ?? (() => {});

  const records = loadCoreTeamApplicantRecords();
  const requestedIds = input.options?.userIds?.map((id) => id.trim().toLowerCase()) ?? null;
  const selected = requestedIds
    ? records.filter((row) => requestedIds.includes(normalizeUserId(row.userId)))
    : records;

  if (selected.length === 0) {
    throw new Error("No applicants selected for batch report generation.");
  }

  const existingReports = skipExisting
    ? await loadExistingBatchReports()
    : new Map<string, ExistingApplicantReport>();
  const skippedExisting = selected.filter((row) =>
    existingReports.has(normalizeUserId(row.userId)),
  ).length;
  const toProcess = selected.length - skippedExisting;

  emit({
    type: "start",
    total: selected.length,
    toProcess,
    skippedExisting,
  });

  const generatedAtIso = new Date().toISOString();
  const dateLabel = generatedAtIso.slice(0, 10);
  const zip = new JSZip();
  const manifestEntries: Array<{
    userId: string;
    displayName: string;
    email: string | null;
    reportFile: string | null;
    status: "generated" | "reused";
    errors: string[];
  }> = [];

  let reportCount = 0;
  let generatedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let processingIndex = 0;

  for (let index = 0; index < selected.length; index += 1) {
    const record = selected[index]!;
    const existing = existingReports.get(normalizeUserId(record.userId));

    if (skipExisting && existing) {
      zip.file(existing.reportFile, existing.pdf);
      reportCount += 1;
      skippedCount += 1;

      manifestEntries.push({
        userId: record.userId,
        displayName: record.displayName,
        email: record.email,
        reportFile: existing.reportFile,
        status: "reused",
        errors: [],
      });

      emit({
        type: "applicant_skipped",
        userId: record.userId,
        displayName: record.displayName,
        reportFile: existing.reportFile,
      });
      emit({
        type: "applicant_done",
        userId: record.userId,
        displayName: record.displayName,
        reportFile: existing.reportFile,
        errors: [],
        reused: true,
      });
      continue;
    }

    const applicantErrors: string[] = [];
    processingIndex += 1;
    emit({
      type: "applicant_start",
      index: processingIndex,
      total: toProcess,
      userId: record.userId,
      displayName: record.displayName,
    });

    if (refreshFleet) {
      emit({ type: "step_start", userId: record.userId, step: "fleet" });
      try {
        await fetchCoreTeamApplicantFleetData(prisma, {
          cookie: input.cookie,
          userId: record.userId,
          displayName: record.displayName,
          email: record.email,
        });
        emit({ type: "step_done", userId: record.userId, step: "fleet" });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Fleet refresh failed.";
        applicantErrors.push(`Fleet: ${message}`);
        emit({
          type: "step_error",
          userId: record.userId,
          step: "fleet",
          error: message,
        });
      }
    }

    if (runSlackAnalysis) {
      emit({ type: "step_start", userId: record.userId, step: "slack" });
      try {
        await runCoreTeamApplicantSlackEngagementInsight(prisma, record.userId);
        emit({ type: "step_done", userId: record.userId, step: "slack" });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Slack analysis failed.";
        applicantErrors.push(`Slack: ${message}`);
        emit({
          type: "step_error",
          userId: record.userId,
          step: "slack",
          error: message,
        });
      }
    }

    let reportFile: string | null = null;
    emit({ type: "step_start", userId: record.userId, step: "report" });
    try {
      const reportInput = await loadCoreTeamApplicantReportPdfInput({
        userId: record.userId,
        cookie: input.cookie,
      });
      const html = buildCoreTeamApplicantReportHtml(reportInput);
      const pdf = await renderPdfFromHtml(html);
      const label = fileSafeName(record.displayName || record.email || record.userId);
      reportFile = `reports/${label} - ${dateLabel}.pdf`;
      zip.file(reportFile, pdf);
      reportCount += 1;
      generatedCount += 1;
      emit({ type: "step_done", userId: record.userId, step: "report" });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Report generation failed.";
      applicantErrors.push(`Report: ${message}`);
      emit({
        type: "step_error",
        userId: record.userId,
        step: "report" as CoreTeamReportsBatchStep,
        error: message,
      });
    }

    if (applicantErrors.length > 0) {
      failedCount += 1;
    }

    manifestEntries.push({
      userId: record.userId,
      displayName: record.displayName,
      email: record.email,
      reportFile,
      status: "generated",
      errors: applicantErrors,
    });

    emit({
      type: "applicant_done",
      userId: record.userId,
      displayName: record.displayName,
      reportFile,
      errors: applicantErrors,
    });
  }

  if (reportCount === 0) {
    throw new Error(
      toProcess === 0
        ? "No existing reports found to reuse. Uncheck “Skip applicants with existing reports” or run a full batch first."
        : "No reports were generated. Check Fleet login and applicant data.",
    );
  }

  zip.file(
    "manifest.json",
    JSON.stringify(
      {
        generatedAtIso,
        applicantCount: selected.length,
        reportCount,
        generatedCount,
        skippedCount,
        failedCount,
        refreshFleet,
        runSlackAnalysis,
        skipExisting,
        applicants: manifestEntries,
      },
      null,
      2,
    ),
  );

  const batchDir = getCoreTeamReportsBatchDirectory();
  await mkdir(batchDir, { recursive: true });
  const zipAbsolutePath = getCoreTeamReportsLatestZipPath();
  const archive = await zip.generateAsync({ type: "nodebuffer" });
  await writeFile(zipAbsolutePath, archive);

  const filename = `core-team-application-reports-${dateLabel}.zip`;
  return {
    zipAbsolutePath,
    filename,
    reportCount,
    generatedCount,
    skippedCount,
    failedCount,
  };
}
