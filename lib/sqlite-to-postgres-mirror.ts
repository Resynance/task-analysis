import { readFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { ClientConfig } from "pg";
import pg from "pg";

import {
  MIRROR_SYNC_STATE_TABLE,
  MIRROR_TABLES,
  type MirrorTableName,
  type MirrorDatabaseUrlSummary,
  type SupabaseMirrorConfig,
  qualifiedMirrorTable,
  quotePgIdent,
  summarizeMirrorDatabaseUrl,
} from "@/lib/supabase-mirror-config";

const { Client } = pg;

export type MirrorInitResult = {
  schemaSqlPath: string;
  schema: string;
};

export type MirrorSyncResult = {
  schema: string;
  sqlitePath: string;
  syncedAtIso: string;
  durationMs: number;
  tableCounts: Record<string, number>;
};

type SqliteRow = Record<string, unknown>;

function pgClientConfig(databaseUrl: string): ClientConfig {
  const config: ClientConfig = { connectionString: databaseUrl };
  if (/supabase\.co/i.test(databaseUrl) && !/sslmode=/i.test(databaseUrl)) {
    config.ssl = { rejectUnauthorized: false };
  }
  return config;
}

const SUPABASE_POOLER_HINT =
  "Supabase Dashboard → Connect → Session mode (port 5432), e.g. " +
  "postgresql://postgres.[project-ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres";

function explainPgConnectionError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  const cause = error instanceof Error ? error : new Error(message);

  if (/ENOTFOUND\s+db\.[^.]+\.supabase\.co/i.test(message)) {
    return new Error(
      `Cannot resolve Supabase direct database host (${message}). ` +
        `The db.[ref].supabase.co hostname is often IPv6-only or unavailable on free tier. ` +
        `Use the Session pooler URI instead: ${SUPABASE_POOLER_HINT}`,
      { cause },
    );
  }

  if (/ENOTFOUND.*pooler\.supabase\.com/i.test(message)) {
    return new Error(
      `Cannot resolve Supabase pooler host (${message}). ` +
        `Copy the full URI from Dashboard → Connect (check aws-0-[region] matches your project).`,
      { cause },
    );
  }

  if (/password authentication failed/i.test(message)) {
    return new Error(
      `Supabase Postgres password authentication failed (${message}).\n` +
        `Fix:\n` +
        `  1. Dashboard → Project Settings → Database → Reset database password\n` +
        `  2. Dashboard → Connect → Session mode (port 5432) → copy the full URI\n` +
        `  3. Username must be postgres.[project-ref] on pooler hosts (not plain "postgres")\n` +
        `  4. URL-encode special characters in the password (@ → %40, # → %23)\n` +
        `  5. Use the database password — not the anon key or service_role API key\n` +
        `Run: npm run db:mirror:check`,
      { cause },
    );
  }

  return cause;
}

async function connectPgClient(databaseUrl: string): Promise<pg.Client> {
  const client = new Client(pgClientConfig(databaseUrl));
  try {
    await client.connect();
    return client;
  } catch (error) {
    throw explainPgConnectionError(error);
  }
}

export type MirrorConnectionCheckResult = {
  ok: true;
  serverVersion: string;
  summary: MirrorDatabaseUrlSummary;
};

export async function checkSupabaseMirrorConnection(
  config: SupabaseMirrorConfig,
): Promise<MirrorConnectionCheckResult> {
  const summary = summarizeMirrorDatabaseUrl(config.databaseUrl);
  if (!summary) {
    throw new Error("Could not parse SUPABASE_MIRROR_DATABASE_URL.");
  }

  const client = await connectPgClient(config.databaseUrl);
  try {
    const result = await client.query<{ version: string }>("SELECT version() AS version");
    return {
      ok: true,
      serverVersion: result.rows[0]?.version ?? "unknown",
      summary,
    };
  } finally {
    await client.end();
  }
}

function parseJsonValue(value: unknown): unknown {
  if (value == null) return null;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

function normalizeRowForPostgres(row: SqliteRow): SqliteRow {
  const out: SqliteRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (value == null) {
      out[key] = null;
      continue;
    }
    if (
      key === "reportJson" ||
      key === "extra" ||
      key === "analysisClarification"
    ) {
      out[key] = parseJsonValue(value);
      continue;
    }
    out[key] = value;
  }
  return out;
}

function listSqliteTables(sqlite: Database.Database): string[] {
  return sqlite
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma%' ORDER BY name`,
    )
    .all()
    .map((row) => String((row as { name: string }).name));
}

export function assertMirrorTablesExist(sqlite: Database.Database): void {
  const present = new Set(listSqliteTables(sqlite));
  const missing = MIRROR_TABLES.filter((table) => !present.has(table));
  if (missing.length > 0) {
    throw new Error(
      `SQLite is missing expected Prisma tables: ${missing.join(", ")}. Run prisma db push against DATABASE_URL.`,
    );
  }
}

export async function initSupabaseMirrorSchema(
  config: SupabaseMirrorConfig,
  options?: { schemaSqlPath?: string },
): Promise<MirrorInitResult> {
  const schemaSqlPath =
    options?.schemaSqlPath ??
    path.join(process.cwd(), "supabase", "mirror-schema.sql");
  const sql = readFileSync(schemaSqlPath, "utf8");
  const client = await connectPgClient(config.databaseUrl);

  try {
    await client.query(sql);
  } finally {
    await client.end();
  }

  return { schemaSqlPath, schema: config.schema };
}

async function truncateMirrorDataTables(
  client: pg.Client,
  schema: string,
): Promise<void> {
  const tables = MIRROR_TABLES.map(
    (table) => `${qualifiedMirrorTable(schema, table)}`,
  ).join(", ");
  await client.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

function buildInsertPrefix(
  schema: string,
  table: MirrorTableName,
  columns: string[],
): string {
  const columnList = columns.map(quotePgIdent).join(", ");
  return `INSERT INTO ${qualifiedMirrorTable(schema, table)} (${columnList}) VALUES `;
}

async function copyTable(
  client: pg.Client,
  sqlite: Database.Database,
  config: SupabaseMirrorConfig,
  table: MirrorTableName,
): Promise<number> {
  const rows = sqlite
    .prepare(`SELECT * FROM ${quotePgIdent(table)}`)
    .all() as SqliteRow[];

  if (rows.length === 0) return 0;

  const columns = Object.keys(rows[0]!);
  const insertPrefix = buildInsertPrefix(config.schema, table, columns);

  for (let offset = 0; offset < rows.length; offset += config.batchSize) {
    const chunk = rows.slice(offset, offset + config.batchSize);
    const values: unknown[] = [];
    const tuples: string[] = [];
    let paramIndex = 1;

    for (const rawRow of chunk) {
      const row = normalizeRowForPostgres(rawRow);
      const placeholders = columns.map(() => `$${paramIndex++}`);
      tuples.push(`(${placeholders.join(", ")})`);
      for (const column of columns) {
        values.push(row[column] ?? null);
      }
    }

    await client.query(`${insertPrefix}${tuples.join(", ")}`, values);
  }

  return rows.length;
}

async function writeSyncState(
  client: pg.Client,
  config: SupabaseMirrorConfig,
  payload: {
    sqlitePath: string;
    tableCounts: Record<string, number>;
    durationMs: number;
  },
): Promise<void> {
  const syncedAtIso = new Date().toISOString();
  const table = qualifiedMirrorTable(config.schema, MIRROR_SYNC_STATE_TABLE);
  await client.query(
    `INSERT INTO ${table} (id, synced_at, sqlite_path, table_counts, duration_ms)
     VALUES ('latest', $1::timestamptz, $2, $3::jsonb, $4)
     ON CONFLICT (id) DO UPDATE SET
       synced_at = EXCLUDED.synced_at,
       sqlite_path = EXCLUDED.sqlite_path,
       table_counts = EXCLUDED.table_counts,
       duration_ms = EXCLUDED.duration_ms`,
    [
      syncedAtIso,
      payload.sqlitePath,
      JSON.stringify(payload.tableCounts),
      payload.durationMs,
    ],
  );
}

export async function syncSqliteToSupabaseMirror(
  config: SupabaseMirrorConfig,
): Promise<MirrorSyncResult> {
  const started = Date.now();
  const sqlite = new Database(config.sqlitePath, {
    readonly: true,
    fileMustExist: true,
  });

  assertMirrorTablesExist(sqlite);

  const client = await connectPgClient(config.databaseUrl);

  const tableCounts: Record<string, number> = {};

  try {
    await client.query("BEGIN");
    await truncateMirrorDataTables(client, config.schema);

    for (const table of MIRROR_TABLES) {
      tableCounts[table] = await copyTable(client, sqlite, config, table);
    }

    const durationMs = Date.now() - started;
    await writeSyncState(client, config, {
      sqlitePath: config.sqlitePath,
      tableCounts,
      durationMs,
    });
    await client.query("COMMIT");

    return {
      schema: config.schema,
      sqlitePath: config.sqlitePath,
      syncedAtIso: new Date().toISOString(),
      durationMs,
      tableCounts,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    sqlite.close();
    await client.end();
  }
}
