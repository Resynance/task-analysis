import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  summarizeOffboardingAuthenticity,
  summarizeOffboardingPangramAuthenticity,
} from "@/lib/offboarding-review-authenticity-summary";
import type { OffboardingAuthenticityAnalysis } from "@/lib/offboarding-review-pangram-authenticity";
import type { OffboardingPangramWriterAuthenticityAnalysis } from "@/lib/offboarding-review-pangram-writer-authenticity";
import {
  isOffboardingAuthenticityPdfInput,
  type OffboardingAuthenticityPdfInput,
  type OffboardingAuthenticityReportVariant,
} from "@/lib/offboarding-review-authenticity-pdf-render";
import { OFFBOARDING_AUTHENTICITY_LLM_MODEL } from "@/lib/offboarding-review-authenticity-llm";
import { sortAuthenticityTasksNewestFirst } from "@/lib/user-task-authenticity-pdf";
import { enrichAuthenticityTaskResultsFromPromptLibrary } from "@/lib/user-task-authenticity-task-meta";
import type { UserTaskAuthenticityPdfInput } from "@/lib/user-task-authenticity-pdf";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";
import { OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS } from "@/lib/offboarding-review-shared";

const AUTHENTICITY_REPORTS_RELATIVE_DEFAULT =
  "projects/offboarding-review/authenticity-reports.json";

export const OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE = 70;

type AuthenticityReportsFile = {
  updatedAtIso: string;
  byUserKey: Record<string, OffboardingAuthenticityPdfInput | UserTaskAuthenticityPdfInput>;
};

function getAuthenticityReportsAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_OFFBOARDING_AUTHENTICITY_REPORTS ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(
    process.cwd(),
    ...AUTHENTICITY_REPORTS_RELATIVE_DEFAULT.split("/"),
  );
}

function readAuthenticityReportsFile(): AuthenticityReportsFile {
  const file = getAuthenticityReportsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<AuthenticityReportsFile>;
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      byUserKey:
        parsed.byUserKey && typeof parsed.byUserKey === "object" ? parsed.byUserKey : {},
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
}

async function writeAuthenticityReportsFile(
  content: AuthenticityReportsFile,
): Promise<void> {
  const file = getAuthenticityReportsAbsolutePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

export function offboardingAuthenticityReportStorageKey(input: {
  userId: string;
  email: string | null;
}): string | null {
  return offboardingSnapshotKey(input.userId, input.email);
}

function legacyExtendedAuthenticityReportStorageKey(input: {
  userId: string;
  email: string | null;
}): string | null {
  const base = offboardingSnapshotKey(input.userId, input.email);
  if (!base) return null;
  return `${base}:extended`;
}

export function offboardingPangramWriterAuthenticityReportStorageKey(input: {
  userId: string;
  email: string | null;
}): string | null {
  const base = offboardingSnapshotKey(input.userId, input.email);
  if (!base) return null;
  return `${base}:pangram-writer`;
}

export function buildAuthenticityPdfInputFromPangramAnalysis(
  analysis: OffboardingAuthenticityAnalysis,
  generatedAtIso?: string,
  variant: OffboardingAuthenticityReportVariant = "extended",
): OffboardingAuthenticityPdfInput {
  const highProbabilityScore = OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE;
  const tasks = sortAuthenticityTasksNewestFirst(analysis.tasks);
  const summary = summarizeOffboardingAuthenticity(
    tasks,
    highProbabilityScore,
    analysis.llmSummary,
  );
  return {
    generatedAtIso: generatedAtIso ?? new Date().toISOString(),
    provider: "openrouter",
    reportVariant: variant,
    llmModel: analysis.llmModel ?? OFFBOARDING_AUTHENTICITY_LLM_MODEL,
    summary: {
      total: summary.total,
      highProbabilityScore,
      aiGeneratedHighProbabilityCount: summary.highRiskCount,
      overallRisk: summary.overallRisk,
      rationale: summary.rationale,
      llmSummary: analysis.llmSummary,
    },
    tasks,
  };
}

export function buildAuthenticityPdfInputFromPangramWriterAnalysis(
  analysis: OffboardingPangramWriterAuthenticityAnalysis,
  generatedAtIso?: string,
): OffboardingAuthenticityPdfInput {
  const highProbabilityScore = OFFBOARDING_AUTHENTICITY_HIGH_PROBABILITY_SCORE;
  const tasks = sortAuthenticityTasksNewestFirst(analysis.tasks);
  const summary = summarizeOffboardingPangramAuthenticity(tasks, highProbabilityScore);
  return {
    generatedAtIso: generatedAtIso ?? new Date().toISOString(),
    provider: "pangram",
    reportVariant: "pangram_writer",
    pangramWriterMeta: {
      usedProductionOnly: analysis.usedProductionOnly,
      maxTasks: OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS,
    },
    summary: {
      total: summary.total,
      highProbabilityScore,
      aiGeneratedHighProbabilityCount: summary.highRiskCount,
      overallRisk: summary.overallRisk,
      rationale: summary.rationale,
    },
    tasks,
  };
}

/** @deprecated Alias — name retained for call sites. */
export const buildAuthenticityPdfInputFromAnalysis =
  buildAuthenticityPdfInputFromPangramAnalysis;

export async function saveOffboardingAuthenticityPdfReport(
  input: { userId: string; email: string | null },
  report: OffboardingAuthenticityPdfInput,
): Promise<void> {
  const key = offboardingAuthenticityReportStorageKey(input);
  if (!key) return;
  const file = readAuthenticityReportsFile();
  file.byUserKey[key] = { ...report, reportVariant: report.reportVariant ?? "extended" };
  file.updatedAtIso = new Date().toISOString();
  await writeAuthenticityReportsFile(file);
}

export async function saveOffboardingPangramWriterAuthenticityPdfReport(
  input: { userId: string; email: string | null },
  report: OffboardingAuthenticityPdfInput,
): Promise<void> {
  const key = offboardingPangramWriterAuthenticityReportStorageKey(input);
  if (!key) return;
  const file = readAuthenticityReportsFile();
  file.byUserKey[key] = { ...report, reportVariant: "pangram_writer" };
  file.updatedAtIso = new Date().toISOString();
  await writeAuthenticityReportsFile(file);
}

export function loadOffboardingAuthenticityPdfReport(input: {
  userId: string;
  email: string | null;
}): OffboardingAuthenticityPdfInput | UserTaskAuthenticityPdfInput | null {
  const key = offboardingAuthenticityReportStorageKey(input);
  if (!key) return null;
  const byUserKey = readAuthenticityReportsFile().byUserKey;
  return byUserKey[key] ?? byUserKey[legacyExtendedAuthenticityReportStorageKey(input)!] ?? null;
}

export function loadOffboardingPangramWriterAuthenticityPdfReport(input: {
  userId: string;
  email: string | null;
}): OffboardingAuthenticityPdfInput | null {
  const key = offboardingPangramWriterAuthenticityReportStorageKey(input);
  if (!key) return null;
  const report = readAuthenticityReportsFile().byUserKey[key];
  if (!report || !isOffboardingAuthenticityPdfInput(report)) return null;
  return report;
}

async function enrichAuthenticityPdfInput(
  prisma: PrismaClient,
  report: OffboardingAuthenticityPdfInput | UserTaskAuthenticityPdfInput,
): Promise<OffboardingAuthenticityPdfInput | UserTaskAuthenticityPdfInput> {
  const enrichedTasks = await enrichAuthenticityTaskResultsFromPromptLibrary(
    prisma,
    report.tasks,
  );
  const sorted = sortAuthenticityTasksNewestFirst(enrichedTasks);
  if (isOffboardingAuthenticityPdfInput(report)) {
    return {
      ...report,
      tasks: sorted as OffboardingAuthenticityPdfInput["tasks"],
    };
  }
  return {
    ...report,
    tasks: sorted,
  };
}

export async function loadOffboardingAuthenticityPdfReportEnriched(
  prisma: PrismaClient,
  input: { userId: string; email: string | null },
  options?: { persist?: boolean },
): Promise<OffboardingAuthenticityPdfInput | UserTaskAuthenticityPdfInput | null> {
  const report = loadOffboardingAuthenticityPdfReport(input);
  if (!report) return null;
  const enriched = await enrichAuthenticityPdfInput(prisma, report);
  if (options?.persist) {
    if (isOffboardingAuthenticityPdfInput(enriched)) {
      await saveOffboardingAuthenticityPdfReport(input, enriched);
    }
  }
  return enriched;
}

export async function loadOffboardingPangramWriterAuthenticityPdfReportEnriched(
  prisma: PrismaClient,
  input: { userId: string; email: string | null },
  options?: { persist?: boolean },
): Promise<OffboardingAuthenticityPdfInput | null> {
  const report = loadOffboardingPangramWriterAuthenticityPdfReport(input);
  if (!report) return null;
  const enriched = await enrichAuthenticityPdfInput(prisma, report);
  if (!isOffboardingAuthenticityPdfInput(enriched)) return null;
  if (options?.persist) {
    await saveOffboardingPangramWriterAuthenticityPdfReport(input, enriched);
  }
  return enriched;
}

export type { OffboardingAuthenticityReportVariant };

export { isOffboardingAuthenticityPdfInput };
