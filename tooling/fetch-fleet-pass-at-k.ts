#!/usr/bin/env npx tsx
/**
 * Fetch Fleet pass@k scores for eval tasks and attach them to imported prompts in dev.db.
 *
 * Pass@k is computed the same way as the Fleet datasets UI: for each task, count sessions
 * where status is completed with verifier success=true, divided by total sessions.
 *
 * Usage:
 *   FLEETAI_COOKIE='...' npx tsx tooling/fetch-fleet-pass-at-k.ts --har ~/Downloads/passk4.har
 *   FLEETAI_COOKIE='...' npx tsx tooling/fetch-fleet-pass-at-k.ts --har passk4.har --sync-db
 *   npx tsx tooling/fetch-fleet-pass-at-k.ts --har passk4.har --project-id <uuid> --dry-run
 *
 * Options:
 *   --har           HAR capture from fleetai.com (Supabase apikey + team/project hints)
 *   --cookie-file   Fleet session cookie string
 *   --project-id    Fleet task_projects.id (default: parsed from HAR)
 *   --team-id       Override team_id filter
 *   --sync-db       Merge scores into Prompt.extra in SQLite
 *   --output        JSON export path (default: prompts/pass_at_k_scores.json)
 *   --batch-size    Session query batch size (default: 40)
 *   --dry-run       Fetch only; do not write DB or file
 */
import "dotenv/config";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { loadFleetSupabaseConfigFromHar } from "@/lib/fleet-supabase-config";
import {
  computePassAtKForTaskIds,
  fetchAllEvalTasksForProject,
  mergePassAtKOntoExtra,
  type FleetPassAtKResult,
} from "@/lib/fleet-pass-at-k";
import { resolveFleetAccessToken } from "@/lib/fleet-session-auth";

function parseArgs(argv: string[]) {
  const out = {
    harPath: process.env.PASS_AT_K_HAR?.trim() ?? "",
    cookieFile: null as string | null,
    projectId: process.env.FLEET_PROJECT_ID?.trim() ?? "",
    teamId: process.env.FLEET_TEAM_ID?.trim() ?? "",
    output: path.join(process.cwd(), "prompts", "pass_at_k_scores.json"),
    batchSize: 40,
    syncDb: false,
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--har" && argv[i + 1]) out.harPath = argv[++i];
    else if (a === "--cookie-file" && argv[i + 1]) out.cookieFile = argv[++i];
    else if (a === "--project-id" && argv[i + 1]) out.projectId = argv[++i];
    else if (a === "--team-id" && argv[i + 1]) out.teamId = argv[++i];
    else if (a === "--output" && argv[i + 1]) out.output = argv[++i];
    else if (a === "--batch-size" && argv[i + 1]) {
      out.batchSize = Math.max(1, parseInt(argv[++i], 10) || 40);
    } else if (a === "--sync-db") out.syncDb = true;
    else if (a === "--dry-run") out.dryRun = true;
  }

  return out;
}

function loadCookie(cookieFile: string | null): string {
  if (cookieFile) {
    return readFileSync(path.resolve(cookieFile), "utf8").trim();
  }
  return process.env.FLEETAI_COOKIE?.trim() ?? "";
}

function loadTeamIdFromCookie(cookie: string): string | null {
  const m = cookie.match(/(?:^|;\s*)current-team-id=([0-9a-f-]+)/i);
  return m?.[1] ?? null;
}

async function syncResultsToDb(
  prisma: PrismaClient,
  results: FleetPassAtKResult[],
  fetchedAtIso: string,
): Promise<{ updated: number; unmatched: number }> {
  const bySourceId = new Map(results.map((r) => [r.fleetTaskId, r] as const));
  const byKey = new Map(
    results
      .filter((r) => r.taskKey)
      .map((r) => [r.taskKey!.trim().toLowerCase(), r] as const),
  );

  const prompts = await prisma.prompt.findMany({
    select: { id: true, sourceId: true, sourceKey: true, extra: true },
  });

  let updated = 0;
  let unmatched = 0;

  for (const prompt of prompts) {
    const match =
      (prompt.sourceId && bySourceId.get(prompt.sourceId)) ??
      (prompt.sourceKey &&
        byKey.get(prompt.sourceKey.trim().toLowerCase())) ??
      null;

    if (!match) continue;

    const extra = mergePassAtKOntoExtra(
      prompt.extra,
      match.runStats,
      match.fleetPassRate,
      fetchedAtIso,
    );

    await prisma.prompt.update({
      where: { id: prompt.id },
      data: { extra: extra as object },
    });
    updated += 1;
  }

  const matchedIds = new Set(
    prompts
      .filter((p) => {
        if (p.sourceId && bySourceId.has(p.sourceId)) return true;
        if (
          p.sourceKey &&
          byKey.has(p.sourceKey.trim().toLowerCase())
        ) {
          return true;
        }
        return false;
      })
      .map((p) => p.sourceId)
      .filter(Boolean),
  );
  unmatched = results.filter((r) => !matchedIds.has(r.fleetTaskId)).length;

  return { updated, unmatched };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.harPath) {
    throw new Error("--har is required (Fleet datasets page capture with Supabase calls).");
  }

  const harConfig = loadFleetSupabaseConfigFromHar(path.resolve(args.harPath));
  const projectId = args.projectId || harConfig.projectId;
  if (!projectId) {
    throw new Error(
      "Set --project-id or capture a HAR that includes eval_tasks filtered by project_id.",
    );
  }

  const cookie = loadCookie(args.cookieFile);
  const config = {
    ...harConfig,
    teamId: args.teamId || loadTeamIdFromCookie(cookie) || harConfig.teamId,
    projectId,
  };

  const supabaseRef = new URL(harConfig.restBase).hostname.split(".")[0] ?? null;
  const accessToken = resolveFleetAccessToken({
    cookie,
    supabaseRef,
  });

  const clientOpts = { config, accessToken };

  console.log(`Fleet project: ${projectId}`);
  if (config.teamId) console.log(`Team: ${config.teamId}`);
  console.log("Fetching eval tasks…");

  const tasks = await fetchAllEvalTasksForProject(clientOpts, projectId);
  console.log(`Tasks in project: ${tasks.length}`);

  console.log("Fetching sessions and computing pass@k…");
  const results = await computePassAtKForTaskIds(
    clientOpts,
    tasks,
    args.batchSize,
  );

  const withScore = results.filter((r) => r.passAtKScore != null);
  const production = results.filter(
    (r) => r.lifecycleStatus?.trim().toLowerCase() === "production",
  );

  console.log(
    `Scored: ${withScore.length} tasks with sessions · ${production.length} production lifecycle`,
  );

  const fetchedAtIso = new Date().toISOString();
  const exportPayload = {
    fetchedAt: fetchedAtIso,
    projectId,
    teamId: config.teamId,
    projectKey: harConfig.projectKey,
    taskCount: results.length,
    results,
  };

  if (!args.dryRun) {
    mkdirSync(path.dirname(path.resolve(args.output)), { recursive: true });
    writeFileSync(
      path.resolve(args.output),
      `${JSON.stringify(exportPayload, null, 2)}\n`,
      "utf8",
    );
    console.log(`Wrote ${args.output}`);
  }

  if (args.syncDb && !args.dryRun) {
    const { updated, unmatched } = await syncResultsToDb(
      prisma,
      results,
      fetchedAtIso,
    );
    console.log(`DB: updated ${updated} prompts · ${unmatched} Fleet tasks unmatched in DB`);
  } else if (args.syncDb && args.dryRun) {
    console.log("Dry run — skipped --sync-db");
  }

  console.log("Done.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
