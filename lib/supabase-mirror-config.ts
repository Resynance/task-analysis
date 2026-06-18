import path from "node:path";
import { z } from "zod";

/** Postgres schema for the read-only SQLite mirror (not used by the Next.js app). */
export const DEFAULT_SUPABASE_MIRROR_SCHEMA = "task_analysis_mirror";

const mirrorEnvSchema = z.object({
  databaseUrl: z.string().trim().min(1, "SUPABASE_MIRROR_DATABASE_URL is required"),
  schema: z.string().trim().min(1).default(DEFAULT_SUPABASE_MIRROR_SCHEMA),
  sqlitePath: z.string().trim().min(1),
  batchSize: z.number().int().min(1).max(5000).default(500),
});

export type SupabaseMirrorConfig = z.infer<typeof mirrorEnvSchema>;

export function resolveSqlitePathFromDatabaseUrl(databaseUrl: string): string {
  if (!databaseUrl.startsWith("file:")) {
    throw new Error(`Expected a file: SQLite URL, got: ${databaseUrl}`);
  }
  const raw = databaseUrl.slice("file:".length);
  return path.resolve(process.cwd(), raw.replace(/^\.\//, ""));
}

/**
 * Prisma model tables copied to Supabase, in FK-safe insert order.
 * Must match sqlite_master for this repo's schema.
 */
export const MIRROR_TABLES = [
  "Guideline",
  "LlmSettings",
  "MentorshipPod",
  "MentorshipCrossPodAnalysis",
  "CoachingInsight",
  "PrunedTaskAnalysis",
  "UserCoachingInsight",
  "OpenRouterApiAuditLog",
  "WeeklySlackSummaryRun",
  "OpenclawIssueTrackerRun",
  "OpenclawWorld",
  "Prompt",
  "Feedback",
  "MentorshipPodCoachingInsight",
  "PodMembership",
] as const;

export type MirrorTableName = (typeof MIRROR_TABLES)[number];

export const MIRROR_SYNC_STATE_TABLE = "_MirrorSyncState";

export function loadSupabaseMirrorConfig(
  env: NodeJS.ProcessEnv = process.env,
): SupabaseMirrorConfig {
  const databaseUrl = env.SUPABASE_MIRROR_DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error(
      "SUPABASE_MIRROR_DATABASE_URL is not set. Add the Supabase Postgres URI to .env (see .env.example).",
    );
  }

  const sqliteDatabaseUrl = env.DATABASE_URL?.trim();
  if (!sqliteDatabaseUrl) {
    throw new Error("DATABASE_URL is required to locate the local SQLite file.");
  }

  const batchRaw = env.SUPABASE_MIRROR_BATCH_SIZE?.trim();
  const batchSize = batchRaw ? Number.parseInt(batchRaw, 10) : 500;

  const schema = env.SUPABASE_MIRROR_SCHEMA?.trim() || DEFAULT_SUPABASE_MIRROR_SCHEMA;
  if (schema !== DEFAULT_SUPABASE_MIRROR_SCHEMA) {
    throw new Error(
      `Custom SUPABASE_MIRROR_SCHEMA is not supported yet. Use ${DEFAULT_SUPABASE_MIRROR_SCHEMA} (matches supabase/mirror-schema.sql).`,
    );
  }

  return mirrorEnvSchema.parse({
    databaseUrl,
    schema,
    sqlitePath: resolveSqlitePathFromDatabaseUrl(sqliteDatabaseUrl),
    batchSize: Number.isFinite(batchSize) ? batchSize : 500,
  });
}

export function quotePgIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

export function qualifiedMirrorTable(schema: string, table: string): string {
  return `${quotePgIdent(schema)}.${quotePgIdent(table)}`;
}

export type MirrorDatabaseUrlSummary = {
  user: string;
  host: string;
  port: string;
  database: string;
  usesPooler: boolean;
  poolerUserFormatOk: boolean;
};

/** Parse postgres URI for diagnostics (password may break parsing if not URL-encoded). */
export function summarizeMirrorDatabaseUrl(
  databaseUrl: string,
): MirrorDatabaseUrlSummary | null {
  const withoutScheme = databaseUrl.replace(/^postgres(?:ql)?:\/\//, "");
  const at = withoutScheme.lastIndexOf("@");
  if (at === -1) return null;

  const auth = withoutScheme.slice(0, at);
  const rest = withoutScheme.slice(at + 1);
  const colon = auth.indexOf(":");
  const user = colon === -1 ? auth : auth.slice(0, colon);

  const hostMatch = rest.match(/^([^:/]+)(?::(\d+))?\/([^?]*)/);
  if (!hostMatch) return null;

  const host = hostMatch[1] ?? "";
  const usesPooler = host.includes("pooler.supabase.com");

  return {
    user,
    host,
    port: hostMatch[2] ?? "5432",
    database: hostMatch[3] ?? "postgres",
    usesPooler,
    poolerUserFormatOk: !usesPooler || /^postgres\.[^.]+$/i.test(user),
  };
}

export function mirrorDatabaseUrlWarnings(databaseUrl: string): string[] {
  const summary = summarizeMirrorDatabaseUrl(databaseUrl);
  if (!summary) {
    return [
      "Could not parse SUPABASE_MIRROR_DATABASE_URL — paste the full URI from Supabase Dashboard → Connect.",
    ];
  }

  const warnings: string[] = [];

  if (summary.usesPooler && !summary.poolerUserFormatOk) {
    warnings.push(
      `Pooler host detected but username is "${summary.user}". Session mode requires postgres.[project-ref] (e.g. postgres.hbvyknmoqeuhhgitftzh), not plain "postgres".`,
    );
  }

  if (/[\[\]<>]/.test(databaseUrl)) {
    warnings.push(
      "Connection string still contains placeholder brackets ([password], [region], etc.). Replace them with real values.",
    );
  }

  if (databaseUrl.includes("YOUR-PASSWORD") || databaseUrl.includes("[password]")) {
    warnings.push("Replace [password] / YOUR-PASSWORD with your database password from the dashboard.");
  }

  return warnings;
}
