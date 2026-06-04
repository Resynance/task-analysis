import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  annotateFleetFeedbackWithIngestStatus,
  loadFeedbackIngestLookup,
  summarizeFleetFeedbackIngest,
  type FleetUserProvidedQaFeedbackWithIngest,
} from "@/lib/offboarding-fleet-feedback-ingest";
import { fleetExpertDashboardUrl } from "@/lib/offboarding-review-fleet-tasks";
import {
  fetchAllUserProvidedQaFeedback,
  summarizeUserProvidedQaFeedback,
} from "@/lib/fleet-user-provided-feedback";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { PrismaClient } from "@/generated/prisma/client";

export type OffboardingFleetFeedbackFile = {
  userId: string;
  displayName: string | null;
  email: string | null;
  fetchedAtIso: string;
  teamId: string | null;
  feedbackCount: number;
  ingestedCount: number;
  missingCount: number;
  approvedCount: number;
  rejectedCount: number;
  feedback: FleetUserProvidedQaFeedbackWithIngest[];
};

const RELATIVE_DIR = "projects/offboarding-review/fleet-feedback";

function fleetFeedbackDir(): string {
  const configured = process.env.TASK_ANALYSIS_OFFBOARDING_FLEET_FEEDBACK_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...RELATIVE_DIR.split("/"));
}

export function offboardingFleetFeedbackFilePath(userId: string): string {
  const safe = userId.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  return path.join(fleetFeedbackDir(), `${safe}.json`);
}

export function loadOffboardingFleetFeedbackFile(
  userId: string,
): OffboardingFleetFeedbackFile | null {
  const file = offboardingFleetFeedbackFilePath(userId);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as OffboardingFleetFeedbackFile;
  } catch {
    return null;
  }
}

function saveOffboardingFleetFeedbackFile(
  payload: OffboardingFleetFeedbackFile,
): string {
  const file = offboardingFleetFeedbackFilePath(payload.userId);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return file;
}

export async function fetchAndSaveOffboardingUserFleetFeedback(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
  },
): Promise<{
  savedPath: string;
  payload: OffboardingFleetFeedbackFile;
  fleetExpertUrl: string;
}> {
  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);

  const accessToken = resolveFleetAccessToken({
    cookie: input.cookie,
    supabaseRef: apiConfig.supabaseRef,
    cookieOnly: true,
  });

  const fleetRows = await fetchAllUserProvidedQaFeedback(
    { config, accessToken },
    input.userId,
    { excludeSystem: true },
  );

  const lookup = await loadFeedbackIngestLookup(prisma);
  const feedback = annotateFleetFeedbackWithIngestStatus(fleetRows, lookup);
  const { ingestedCount, missingCount } = summarizeFleetFeedbackIngest(feedback);
  const summary = summarizeUserProvidedQaFeedback(fleetRows);

  const payload: OffboardingFleetFeedbackFile = {
    userId: input.userId,
    displayName: input.displayName ?? null,
    email: input.email ?? null,
    fetchedAtIso: new Date().toISOString(),
    teamId: apiConfig.teamId,
    feedbackCount: feedback.length,
    ingestedCount,
    missingCount,
    approvedCount: summary.approvedCount,
    rejectedCount: summary.rejectedCount,
    feedback,
  };

  const savedPath = saveOffboardingFleetFeedbackFile(payload);
  return {
    savedPath,
    payload,
    fleetExpertUrl: fleetExpertDashboardUrl(input.userId),
  };
}
