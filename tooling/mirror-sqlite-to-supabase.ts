#!/usr/bin/env npx tsx
/**
 * Mirror local Prisma SQLite → hosted Supabase Postgres (read-only replica).
 * The Next.js app keeps using DATABASE_URL (SQLite); this tooling is separate.
 *
 * Usage:
 *   npm run db:mirror:init     # create mirror tables in Supabase
 *   npm run db:mirror:sync     # full refresh from local SQLite
 *   npm run db:mirror:sync -- --dry-run
 *
 * Requires in .env:
 *   DATABASE_URL=file:./dev.db
 *   SUPABASE_MIRROR_DATABASE_URL=postgresql://postgres.[ref]:[password]@...
 *
 * Optional:
 *   SUPABASE_MIRROR_SCHEMA=task_analysis_mirror
 *   SUPABASE_MIRROR_BATCH_SIZE=500
 */
import "dotenv/config";
import { existsSync } from "node:fs";

import { loadSupabaseMirrorConfig, mirrorDatabaseUrlWarnings } from "@/lib/supabase-mirror-config";
import {
  checkSupabaseMirrorConnection,
  initSupabaseMirrorSchema,
  syncSqliteToSupabaseMirror,
} from "@/lib/sqlite-to-postgres-mirror";

function usage(): never {
  console.error(`Usage:
  npm run db:mirror:check
  npm run db:mirror:init
  npm run db:mirror:sync [--dry-run]

Environment:
  DATABASE_URL                  Local SQLite (source)
  SUPABASE_MIRROR_DATABASE_URL  Supabase Postgres URI (destination)
  SUPABASE_MIRROR_SCHEMA        Optional (default: task_analysis_mirror)

Hourly schedule (macOS):
  ./tooling/install-supabase-mirror-schedule.sh install
  ./tooling/install-supabase-mirror-schedule.sh status`);
  process.exit(1);
}

function parseArgs(argv: string[]) {
  const command = argv[0];
  if (!command) usage();

  return {
    command,
    dryRun: argv.includes("--dry-run"),
  };
}

async function main() {
  const { command, dryRun } = parseArgs(process.argv.slice(2));
  const config = loadSupabaseMirrorConfig();

  if (!existsSync(config.sqlitePath)) {
    throw new Error(
      `SQLite file not found: ${config.sqlitePath}. Set DATABASE_URL or run prisma db push.`,
    );
  }

  if (command === "check") {
    for (const warning of mirrorDatabaseUrlWarnings(config.databaseUrl)) {
      console.warn(`Warning: ${warning}`);
    }
    const result = await checkSupabaseMirrorConnection(config);
    console.log("Supabase mirror connection OK.");
    console.log(`  user:     ${result.summary.user}`);
    console.log(`  host:     ${result.summary.host}:${result.summary.port}`);
    console.log(`  database: ${result.summary.database}`);
    console.log(`  server:   ${result.serverVersion.split(",")[0]}`);
    return;
  }

  if (command === "init") {
    const result = await initSupabaseMirrorSchema(config);
    console.log(`Applied mirror schema from ${result.schemaSqlPath}`);
    console.log(`Postgres schema: ${result.schema}`);
    return;
  }

  if (command === "sync") {
    if (dryRun) {
      console.log("Dry run — would sync:");
      console.log(`  from SQLite: ${config.sqlitePath}`);
      console.log(`  to schema:   ${config.schema}`);
      console.log(`  batch size:  ${config.batchSize}`);
      return;
    }

    const result = await syncSqliteToSupabaseMirror(config);
    const total = Object.values(result.tableCounts).reduce((sum, n) => sum + n, 0);
    console.log(
      `Mirror sync complete in ${result.durationMs}ms (${total} rows across ${Object.keys(result.tableCounts).length} tables).`,
    );
    for (const [table, count] of Object.entries(result.tableCounts)) {
      console.log(`  ${table}: ${count}`);
    }
    return;
  }

  usage();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
