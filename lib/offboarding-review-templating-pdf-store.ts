import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "@/generated/prisma/client";
import { offboardingSnapshotKey } from "@/lib/offboarding-review";
import {
  buildOffboardingTemplatingPdfInput,
  type OffboardingTemplatingPdfInput,
} from "@/lib/offboarding-review-templating-pdf";
import { groupTasksByOpeningTemplate } from "@/lib/offboarding-review-templating-shared";
import { sortAuthenticityTasksNewestFirst } from "@/lib/user-task-authenticity-pdf";
import { enrichAuthenticityTaskResultsFromPromptLibrary } from "@/lib/user-task-authenticity-task-meta";

const TEMPLATING_REPORTS_RELATIVE_DEFAULT =
  "projects/offboarding-review/templating-reports.json";

type TemplatingReportsFile = {
  updatedAtIso: string;
  byUserKey: Record<string, OffboardingTemplatingPdfInput>;
};

function getTemplatingReportsAbsolutePath(): string {
  const configured = (
    process.env.TASK_ANALYSIS_OFFBOARDING_TEMPLATING_REPORTS ?? ""
  ).trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(
    process.cwd(),
    ...TEMPLATING_REPORTS_RELATIVE_DEFAULT.split("/"),
  );
}

function readTemplatingReportsFile(): TemplatingReportsFile {
  const file = getTemplatingReportsAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), byUserKey: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<TemplatingReportsFile>;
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

async function writeTemplatingReportsFile(content: TemplatingReportsFile): Promise<void> {
  const file = getTemplatingReportsAbsolutePath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(content, null, 2)}\n`, "utf8");
}

export async function saveOffboardingTemplatingPdfReport(
  input: { userId: string; email: string | null },
  report: OffboardingTemplatingPdfInput,
): Promise<void> {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return;
  const file = readTemplatingReportsFile();
  file.byUserKey[key] = report;
  file.updatedAtIso = new Date().toISOString();
  await writeTemplatingReportsFile(file);
}

export function loadOffboardingTemplatingPdfReport(input: {
  userId: string;
  email: string | null;
}): OffboardingTemplatingPdfInput | null {
  const key = offboardingSnapshotKey(input.userId, input.email);
  if (!key) return null;
  return readTemplatingReportsFile().byUserKey[key] ?? null;
}

async function enrichTemplatingPdfInput(
  prisma: PrismaClient,
  report: OffboardingTemplatingPdfInput,
): Promise<OffboardingTemplatingPdfInput> {
  const enrichedTasks = await enrichAuthenticityTaskResultsFromPromptLibrary(
    prisma,
    report.tasks,
  );
  const tasks = sortAuthenticityTasksNewestFirst(enrichedTasks);
  return {
    ...report,
    tasks,
    templateGroups: groupTasksByOpeningTemplate(tasks),
  };
}

export async function loadOffboardingTemplatingPdfReportEnriched(
  prisma: PrismaClient,
  input: { userId: string; email: string | null },
  options?: { persist?: boolean },
): Promise<OffboardingTemplatingPdfInput | null> {
  const report = loadOffboardingTemplatingPdfReport(input);
  if (!report) return null;
  const enriched = await enrichTemplatingPdfInput(prisma, report);
  if (options?.persist) {
    await saveOffboardingTemplatingPdfReport(input, enriched);
  }
  return enriched;
}

export { buildOffboardingTemplatingPdfInput };
