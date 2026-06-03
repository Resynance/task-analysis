#!/usr/bin/env node
/**
 * Remove data paths from the git index (files stay on disk).
 * Run after updating .gitignore / project-data-ignore-patterns.mjs.
 */
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { projectDataDenyPatterns } from "./project-data-ignore-patterns.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Top-level dirs to untrack in one `git rm -r --cached` (fast, avoids argv limits). */
const bulkUntrackDirs = [
  "mentorship",
  "weekly-slack-summary",
  "writer-quality-analysis",
  "ext-fleet-environment-qa/slackdump-archive",
  "ext-fleet-environment-qa/export",
  ".playwright-mcp",
];

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" });
}

const tracked = git(["ls-files"]).trim().split("\n").filter(Boolean);

for (const dir of bulkUntrackDirs) {
  const hasAny = tracked.some((f) => f === dir || f.startsWith(`${dir}/`));
  if (!hasAny) continue;
  console.log(`Untracking ${dir}/ …`);
  const result = spawnSync("git", ["rm", "-r", "--cached", "-f", "--", dir], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const remaining = git(["ls-files"]).trim().split("\n").filter(Boolean);
const toRemove = remaining.filter((file) =>
  projectDataDenyPatterns.some(({ re }) => re.test(file)),
);

if (toRemove.length === 0) {
  console.log("No additional deny-listed paths are tracked.");
  process.exit(0);
}

console.log(`Untracking ${toRemove.length} additional path(s)…`);

for (const file of toRemove) {
  const result = spawnSync("git", ["rm", "--cached", "-f", "--", file], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log("Done. Review with git status, then commit.");
