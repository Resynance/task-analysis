#!/usr/bin/env npx tsx
/**
 * Look up a Fleet QA feedback row by feedback_id and compare with CSV / local DB.
 *
 * Usage:
 *   npm run fleet:feedback-lookup -- --id 1123063
 *   npm run fleet:feedback-lookup -- --id 1123063 --user b05df845-2677-4696-a99d-2de0c73c83f4
 */
import "dotenv/config";

import { prisma } from "@/lib/prisma";
import { loadOffboardingFleetApiConfig, toFleetSupabaseConfig } from "@/lib/offboarding-fleet-api-config";
import { loadOffboardingFleetFeedbackFile } from "@/lib/offboarding-review-fleet-feedback";
import { fetchAllUserProvidedQaFeedback } from "@/lib/fleet-user-provided-feedback";
import { getFleetAccessToken } from "@/lib/fleet-session-manager";

function parseArgs(argv: string[]) {
  let id: number | null = null;
  let userId: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--id" && argv[i + 1]) id = Number(argv[++i]);
    else if (arg === "--user" && argv[i + 1]) userId = argv[++i]!.trim();
  }
  if (!id || !Number.isFinite(id)) {
    console.error("Usage: npm run fleet:feedback-lookup -- --id FEEDBACK_ID [--user USER_UUID]");
    process.exit(1);
  }
  return { id, userId };
}

async function fetchFleetRowById(id: number) {
  const cfg = loadOffboardingFleetApiConfig();
  const token = await getFleetAccessToken();
  const url =
    `${cfg.restBase}/eval_task_qa_feedback?` +
    "select=id,created_at,created_by,feedback_content,is_positive_feedback,is_admin_feedback,is_system_feedback,feedback_data,eval_task_id" +
    `&id=eq.${id}`;
  const res = await fetch(url, {
    headers: {
      apikey: cfg.anonKey,
      authorization: `Bearer ${token}`,
      accept: "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`Fleet GET ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = (await res.json()) as Array<Record<string, unknown>>;
  return data[0] ?? null;
}

async function main() {
  const { id, userId } = parseArgs(process.argv.slice(2));

  console.log(`Looking up feedback_id=${id}…\n`);

  const fleet = await fetchFleetRowById(id);
  if (!fleet) {
    console.log("Fleet API: not found");
  } else {
    console.log("Fleet API (eval_task_qa_feedback):");
    console.log(`  feedback_id:          ${fleet.id}`);
    console.log(`  is_positive_feedback: ${fleet.is_positive_feedback}`);
    console.log(`  created_by:           ${fleet.created_by}`);
    console.log(`  created_at:           ${fleet.created_at}`);
    console.log(`  feedback_content:     ${String(fleet.feedback_content ?? "").slice(0, 120)}`);
    console.log(`  → CSV column is_positive should be: ${fleet.is_positive_feedback === true ? "true" : fleet.is_positive_feedback === false ? "false" : "?"}`);
  }

  const local = await prisma.feedback.findFirst({
    where: { sourceFeedbackId: String(id) },
    select: { id: true, body: true, extra: true, projectKey: true, envKey: true },
  });
  console.log("\nLocal Feedback table:");
  if (!local) {
    console.log("  not ingested");
  } else {
    const extra = local.extra as Record<string, unknown> | null;
    console.log(`  id:           ${local.id}`);
    console.log(`  is_positive:  ${extra?.is_positive ?? "—"}`);
    console.log(`  project/env:  ${local.projectKey} / ${local.envKey ?? "—"}`);
    console.log(`  body:         ${local.body.slice(0, 120)}`);
  }

  const lookupUserId =
    userId ??
    (typeof fleet?.created_by === "string" ? fleet.created_by : null);
  if (lookupUserId) {
    const cached = loadOffboardingFleetFeedbackFile(lookupUserId);
    const fromCache = cached?.feedback.find((row) => row.id === id);
    console.log(`\nGet My Feedback cache (${lookupUserId}):`);
    if (!cached) {
      console.log("  no fleet-feedback JSON — run Get My Feedback on QA dashboard first");
    } else if (!fromCache) {
      console.log(`  file has ${cached.feedbackCount} rows but not this id`);
    } else {
      console.log(`  isPositive: ${fromCache.isPositive} (maps to extra.is_positive on ingest)`);
      console.log(`  ingestStatus: ${fromCache.ingestStatus}`);
    }

    if (!fromCache) {
      const cfg = loadOffboardingFleetApiConfig();
      const token = await getFleetAccessToken();
      const rows = await fetchAllUserProvidedQaFeedback(
        { config: toFleetSupabaseConfig(cfg), accessToken: token },
        lookupUserId,
        { pageSize: 200 },
      );
      const fromFetch = rows.find((row) => row.id === id);
      if (fromFetch) {
        console.log("\nGet My Feedback live fetch (same API as QA dashboard):");
        console.log(`  isPositive: ${fromFetch.isPositive}`);
        console.log(`  taskKey:    ${fromFetch.taskKey ?? "—"}`);
      }
    }
  } else {
    console.log("\nPass --user CREATED_BY_UUID to check Get My Feedback cache/fetch.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
