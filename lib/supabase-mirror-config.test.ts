import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_SUPABASE_MIRROR_SCHEMA,
  MIRROR_TABLES,
  loadSupabaseMirrorConfig,
  mirrorDatabaseUrlWarnings,
  resolveSqlitePathFromDatabaseUrl,
} from "@/lib/supabase-mirror-config";

describe("supabase mirror config", () => {
  it("resolves sqlite path from DATABASE_URL", () => {
    const resolved = resolveSqlitePathFromDatabaseUrl("file:./dev.db");
    expect(resolved.endsWith(`${path.sep}dev.db`)).toBe(true);
  });

  it("requires mirror database url", () => {
    expect(() =>
      loadSupabaseMirrorConfig({
        DATABASE_URL: "file:./dev.db",
      }),
    ).toThrow(/SUPABASE_MIRROR_DATABASE_URL/);
  });

  it("loads config when env is present", () => {
    const config = loadSupabaseMirrorConfig({
      DATABASE_URL: "file:./dev.db",
      SUPABASE_MIRROR_DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
    });
    expect(config.schema).toBe(DEFAULT_SUPABASE_MIRROR_SCHEMA);
    expect(config.batchSize).toBe(500);
    expect(MIRROR_TABLES).toContain("Prompt");
    expect(MIRROR_TABLES).toContain("Feedback");
  });

  it("warns when pooler host uses plain postgres user", () => {
    const warnings = mirrorDatabaseUrlWarnings(
      "postgresql://postgres:secret@aws-0-us-east-1.pooler.supabase.com:5432/postgres",
    );
    expect(warnings.some((w) => w.includes("postgres.[project-ref]"))).toBe(true);
  });
});
