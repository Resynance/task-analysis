#!/usr/bin/env node
/**
 * Fails if a "use client" module value-imports a lib file known to use node:fs / Prisma.
 * Run: node tooling/check-client-server-imports.mjs
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SERVER_ONLY_LIBS = new Set([
  "new-users-report",
  "recent-onboards-analysis",
  "recent-onboards-metrics",
  "users-directory",
  "users-lookup",
  "users-with-join-dates-export",
  "author-contact-resolve",
  "tryouts-csv-author-lookup",
  "pruned-analysis",
  "repo-paths",
  "prisma",
]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) {
      if (name === "node_modules" || name === ".next") continue;
      walk(abs, out);
    } else if (name.endsWith(".tsx") || name.endsWith(".ts")) {
      out.push(abs);
    }
  }
  return out;
}

function isClientFile(content) {
  return /^["']use client["'];?\s*$/m.test(content.split("\n").slice(0, 3).join("\n"));
}

function valueImportsFrom(content) {
  const hits = [];
  const re =
    /^import\s+(?!type\s)([^;]+)\s+from\s+["']@\/lib\/([^"']+)["']/gm;
  let m;
  while ((m = re.exec(content))) {
    const spec = m[2].split("/")[0];
    hits.push({ raw: m[0], spec });
  }
  return hits;
}

const files = [
  ...walk(path.join(ROOT, "components")),
  ...walk(path.join(ROOT, "app")),
];

const violations = [];
for (const file of files) {
  const content = readFileSync(file, "utf8");
  if (!isClientFile(content)) continue;
  for (const imp of valueImportsFrom(content)) {
    if (SERVER_ONLY_LIBS.has(imp.spec)) {
      violations.push({ file: path.relative(ROOT, file), imp });
    }
  }
}

if (violations.length > 0) {
  console.error("Client components must not value-import server-only lib modules:\n");
  for (const v of violations) {
    console.error(`  ${v.file}\n    ${v.imp.raw.trim()}`);
  }
  console.error(
    "\nUse a *-keys.ts / *-types.ts / author-display.ts client-safe module instead.",
  );
  process.exit(1);
}

console.log("OK: no client value-imports from known server-only lib entrypoints.");
