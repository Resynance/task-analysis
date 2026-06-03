#!/usr/bin/env npx tsx
/**
 * Archive full history of #openclaw-task-writing-sprint (messages only, no file downloads).
 *
 *   npx tsx tooling/openclaw-slack-fetch-full.ts
 *   npx tsx tooling/export-openclaw-slack-channel.ts
 *   npx tsx tooling/export-openclaw-slack-skills-discussion.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { withSlackdumpApiConfig } from "@/lib/slackdump-api-config";

const CHANNEL_ID = "C0AP4QPB5BQ";
const CHANNEL_NAME = "openclaw-task-writing-sprint";
const ARCHIVE_DIR = path.join(
  process.cwd(),
  "projects/openclaw/openclaw-task-writing-sprint-slack",
  "slackdump-archive",
);

function slackdumpBin(): string {
  return process.env.SLACKDUMP_BIN?.trim() || "slackdump";
}

function main(): void {
  mkdirSync(ARCHIVE_DIR, { recursive: true });
  const args = withSlackdumpApiConfig([
    "archive",
    "-o",
    ARCHIVE_DIR,
    "-files=false",
    "-y",
    "-load-env",
    CHANNEL_ID,
  ]);
  console.log(`Archiving full history of #${CHANNEL_NAME} (no attachments)…`);
  console.log(`Output: ${ARCHIVE_DIR}`);
  execFileSync(slackdumpBin(), args, { stdio: "inherit", maxBuffer: 64 * 1024 * 1024 });
  console.log("\nDone. Run export scripts next.");
}

main();
