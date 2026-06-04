import {
  loadOffboardingFleetApiConfig,
  toFleetSupabaseConfig,
} from "@/lib/offboarding-fleet-api-config";
import {
  fleetProvidedFeedbackToImportRow,
  loadFeedbackIngestLookup,
  resolveFleetFeedbackIngestStatus,
  upsertFleetProvidedFeedbackImportRows,
  type FeedbackIngestLookup,
} from "@/lib/offboarding-fleet-feedback-ingest";
import { fetchAndSaveOffboardingUserFleetFeedback } from "@/lib/offboarding-review-fleet-feedback";
import { fetchAllUserProvidedQaFeedback } from "@/lib/fleet-user-provided-feedback";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";
import type { PrismaClient } from "@/generated/prisma/client";
import type { FleetSupabaseClientOptions } from "@/lib/fleet-pass-at-k";

export type IngestMissingOffboardingFeedbackResult = {
  missingFound: number;
  alreadyIngested: number;
  synced: number;
  skipped: number;
  skippedEmptyBody: number;
  skippedSystem: number;
  message: string;
};

async function ingestMissingOffboardingUserFeedbackWithLookup(
  prisma: PrismaClient,
  fleetOpts: FleetSupabaseClientOptions,
  lookup: FeedbackIngestLookup,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
  },
): Promise<{
  result: IngestMissingOffboardingFeedbackResult;
  lookup: FeedbackIngestLookup;
}> {
  const fleetRows = await fetchAllUserProvidedQaFeedback(
    fleetOpts,
    input.userId,
    { excludeSystem: true },
  );

  const displayName = input.displayName ?? null;
  const email = input.email ?? null;
  const meta = { userId: input.userId, displayName, email };

  let alreadyIngested = 0;
  let missingFound = 0;
  let skippedEmptyBody = 0;
  let skippedSystem = 0;
  const importRows = [];

  for (const row of fleetRows) {
    if (row.isSystem) {
      skippedSystem += 1;
      continue;
    }

    const status = resolveFleetFeedbackIngestStatus(row, lookup);
    const wasIngested = status.ingestStatus === "ingested";

    const imported = fleetProvidedFeedbackToImportRow(row, meta);
    if (!imported) {
      if (!wasIngested) skippedEmptyBody += 1;
      continue;
    }

    if (wasIngested) {
      alreadyIngested += 1;
    } else {
      missingFound += 1;
    }
    importRows.push(imported);
  }

  if (importRows.length === 0) {
    let message = "No QA feedback to ingest.";
    if (alreadyIngested > 0) {
      message = `All Fleet QA feedback already in the local library (${alreadyIngested} matched).`;
    }
    if (skippedEmptyBody > 0) {
      message += ` ${skippedEmptyBody} row(s) skipped with empty feedback text.`;
    }
    return {
      result: {
        missingFound: 0,
        alreadyIngested,
        synced: 0,
        skipped: 0,
        skippedEmptyBody,
        skippedSystem,
        message,
      },
      lookup,
    };
  }

  const { synced, skipped } = await upsertFleetProvidedFeedbackImportRows(
    prisma,
    importRows,
  );

  let nextLookup = lookup;
  if (synced > 0) {
    nextLookup = await loadFeedbackIngestLookup(prisma);
  }

  await fetchAndSaveOffboardingUserFleetFeedback(prisma, {
    cookie: input.cookie,
    userId: input.userId,
    displayName,
    email,
  });

  let message = `Synced ${synced} QA feedback row(s) into the feedback library.`;
  if (missingFound > 0 && alreadyIngested > 0) {
    message = `Ingested ${missingFound} new and refreshed ${alreadyIngested} existing QA feedback row(s).`;
  } else if (missingFound > 0) {
    message = `Ingested ${missingFound} missing QA feedback row(s).`;
  } else if (alreadyIngested > 0) {
    message = `Refreshed ${alreadyIngested} existing QA feedback row(s) with Fleet metadata.`;
  }
  if (skipped > 0) {
    message += ` ${skipped} skipped (empty body).`;
  }
  if (skippedEmptyBody > 0) {
    message += ` ${skippedEmptyBody} missing row(s) had no feedback text.`;
  }

  return {
    result: {
      missingFound,
      alreadyIngested,
      synced,
      skipped,
      skippedEmptyBody,
      skippedSystem,
      message,
    },
    lookup: nextLookup,
  };
}

export async function ingestMissingOffboardingUserFeedback(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
  },
): Promise<IngestMissingOffboardingFeedbackResult> {
  const apiConfig = loadOffboardingFleetApiConfig();
  const config = toFleetSupabaseConfig(apiConfig);
  const fleetOpts = {
    config,
    accessToken: resolveFleetAccessToken({
      cookie: input.cookie,
      supabaseRef: apiConfig.supabaseRef,
      cookieOnly: true,
    }),
  };

  const lookup = await loadFeedbackIngestLookup(prisma);
  const { result } = await ingestMissingOffboardingUserFeedbackWithLookup(
    prisma,
    fleetOpts,
    lookup,
    input,
  );
  return result;
}
