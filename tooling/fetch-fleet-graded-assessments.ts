#!/usr/bin/env npx tsx
/**
 * Fetch Fleet **graded assessments** list (`/work/assessments/grade/`) and write JSON for the
 * special project UI.
 *
 * **Do not commit** the output — it lives under `projects/` (data-only gitignore).
 *
 * Hydrated rubric DOM: save `documentElement.outerHTML` from the grade page after load, then
 *   npm run fleet:ingest-grade-dom -- --input path/to/saved.html --merge-export
 *
 * List + submitted prompts from a DevTools HAR (grading queue page):
 *   npm run fleet:ingest-grade-har -- --input path/to/capture.har --merge-export
 *
 * Usage:
 *   FLEETAI_COOKIE='...' npx tsx tooling/fetch-fleet-graded-assessments.ts
 *   FLEETAI_COOKIE='...' npx tsx tooling/fetch-fleet-graded-assessments.ts --emails=a@x.com,b@y.com
 *   FLEETAI_COOKIE='...' npx tsx tooling/fetch-fleet-graded-assessments.ts --output ./out.json
 *   npx tsx tooling/fetch-fleet-graded-assessments.ts --cookie-file ~/.fleet-cookie.txt --dry-run
 *
 * Options:
 *   --base-url      Default https://www.fleetai.com
 *   --path          Default /work/assessments/grade/
 *   --emails        Comma-separated writer emails (case-insensitive filter for testing)
 *   --emails-file   One email per line
 *   --output        Override output path (default: TASK_ANALYSIS_GRADED_ASSESSMENTS_JSON or projects/.../assessments.json)
 *   --cookie-file   Read cookie header value from file
 *   --limit         Keep only first N rows after email filter (testing)
 *   --dry-run       Parse only; print counts, do not write
 *   --with-details  Fetch each row’s `/work/assessments/grade/{id}` page and scrape rubric + answers (slower).
 */
import "dotenv/config";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  type FleetGradedAssessmentDetail,
  type FleetGradedAssessmentsExport,
  type FleetGradedAssessmentRow,
  parseFleetGradedAssessmentDetailHtml,
  parseFleetGradedAssessmentsListHtml,
} from "../lib/fleet-graded-assessments";
import { getGradedAssessmentsJsonAbsolute } from "../lib/repo-paths";

const DEFAULT_BASE = "https://www.fleetai.com";
const DEFAULT_LIST_PATH = "/work/assessments/grade/";

function parseArgs(argv: string[]) {
  const out: {
    baseUrl: string;
    listPath: string;
    emails: string[];
    output: string | null;
    cookieFile: string | null;
    limit: number | null;
    dryRun: boolean;
    withDetails: boolean;
  } = {
    baseUrl: process.env.FLEETAI_BASE_URL?.trim() || DEFAULT_BASE,
    listPath: process.env.FLEETAI_GRADE_LIST_PATH?.trim() || DEFAULT_LIST_PATH,
    emails: [],
    output: null,
    cookieFile: null,
    limit: null,
    dryRun: false,
    withDetails: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--base-url" && argv[i + 1]) {
      out.baseUrl = argv[++i];
    } else if (a === "--path" && argv[i + 1]) {
      out.listPath = argv[++i];
    } else if (a === "--emails" && argv[i + 1]) {
      out.emails.push(
        ...argv[++i]
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      );
    } else if (a === "--emails-file" && argv[i + 1]) {
      const lines = readFileSync(argv[++i], "utf8")
        .split("\n")
        .map((l) => l.trim().toLowerCase())
        .filter((l) => l && !l.startsWith("#"));
      out.emails.push(...lines);
    } else if (a === "--output" && argv[i + 1]) {
      out.output = argv[++i];
    } else if (a === "--cookie-file" && argv[i + 1]) {
      out.cookieFile = argv[++i];
    } else if (a === "--dry-run") {
      out.dryRun = true;
    } else if (a === "--with-details") {
      out.withDetails = true;
    } else if ((a === "--limit" || a.startsWith("--limit=")) && out.limit === null) {
      if (a.startsWith("--limit=")) {
        const n = Number.parseInt(a.slice("--limit=".length), 10);
        if (Number.isFinite(n) && n > 0) out.limit = n;
      } else if (argv[i + 1]) {
        const n = Number.parseInt(argv[++i], 10);
        if (Number.isFinite(n) && n > 0) out.limit = n;
      }
    }
  }
  return out;
}

async function mapConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index]!, index);
    }
  }

  const parallel = Math.max(1, Math.min(limit, items.length || 1));
  await Promise.all(Array.from({ length: parallel }, () => worker()));
  return results;
}

function cookieFromEnvAndFile(cookieFile: string | null): string {
  if (cookieFile) {
    return readFileSync(cookieFile, "utf8").trim();
  }
  const c = process.env.FLEETAI_COOKIE?.trim();
  if (!c) {
    throw new Error(
      "Set FLEETAI_COOKIE or pass --cookie-file with your fleetai.com session cookie string.",
    );
  }
  return c;
}

const BROWSERISH_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cookie = cookieFromEnvAndFile(args.cookieFile);
  const base = args.baseUrl.replace(/\/$/, "");
  const listPath = args.listPath.startsWith("/") ? args.listPath : `/${args.listPath}`;
  const sourceUrl = `${base}${listPath}`;

  const res = await fetch(sourceUrl, {
    headers: {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      cookie,
      "user-agent": BROWSERISH_UA,
    },
    redirect: "follow",
  });

  if (!res.ok) {
    throw new Error(`GET ${sourceUrl} failed: ${res.status} ${res.statusText}`);
  }

  const html = await res.text();
  const allRows = parseFleetGradedAssessmentsListHtml(html);
  let assessments = allRows;

  const emailSet = new Set(args.emails);
  const emailFilter = [...emailSet];
  if (emailSet.size > 0) {
    assessments = allRows.filter(
      (r) => r.writerEmail && emailSet.has(r.writerEmail.toLowerCase()),
    );
  }

  const beforeLimit = assessments.length;
  const fetchLimit = args.limit;
  if (fetchLimit != null) {
    assessments = assessments.slice(0, fetchLimit);
  }

  let enriched: FleetGradedAssessmentRow[] = assessments;
  if (args.withDetails && assessments.length > 0) {
    const concurrency = Number.parseInt(process.env.FLEETAI_DETAIL_CONCURRENCY?.trim() || "4", 10);
    enriched = await mapConcurrency(assessments, Number.isFinite(concurrency) ? concurrency : 4, async (row) => {
      const detailUrl = `${base}${row.gradePath}`;
      try {
        const res = await fetch(detailUrl, {
          headers: {
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            cookie,
            "user-agent": BROWSERISH_UA,
          },
          redirect: "follow",
        });
        const gradeHtml = await res.text();
        const detail: FleetGradedAssessmentDetail = !res.ok
          ? {
              criteria: [],
              parseNote: `GET ${detailUrl} failed (${res.status}).`,
            }
          : parseFleetGradedAssessmentDetailHtml(gradeHtml);
        return { ...row, detail };
      } catch {
        return {
          ...row,
          detail: {
            criteria: [],
            parseNote: `Network error while fetching ${detailUrl}.`,
          },
        };
      }
    });
  }

  const payload: FleetGradedAssessmentsExport = {
    exportedAt: new Date().toISOString(),
    sourceUrl,
    baseUrl: base,
    rowCount: enriched.length,
    emailFilter,
    fetchLimit,
    withDetails: args.withDetails,
    assessments: enriched,
  };

  const outPath = path.resolve(args.output ?? getGradedAssessmentsJsonAbsolute());

  const parts = [
    `Parsed ${payload.rowCount} row(s) from list HTML`,
    emailSet.size ? `filtered from ${allRows.length} total` : null,
    fetchLimit != null && beforeLimit > enriched.length
      ? `capped --limit=${fetchLimit} (had ${beforeLimit} before cap)`
      : fetchLimit != null
        ? `--limit=${fetchLimit}`
        : null,
    args.withDetails ? "merged per-row grading detail HTML" : null,
  ].filter(Boolean);
  console.log(parts.join("; ") + ".");

  if (args.dryRun) {
    console.log("Dry run — not writing file.");
    return;
  }

  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`Wrote ${outPath}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
