#!/usr/bin/env npx tsx
/**
 * Archive Slack channels for Nancy Power integrity analysis.
 *
 *   npm run nancy-power:slack-fetch
 *   npm run nancy-power:slack-fetch -- --channel ext-fleet-task-designers-data-science
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { runSlackdumpAsync } from "@/lib/weekly-slack-summary-slackdump";

const require = createRequire(import.meta.url);
const config = require("../ext-fleet-environment-qa/nancy-power-config.js") as {
  channels: Array<{
    name: string;
    slackId: string;
    archiveSqlite: string;
    includeFiles?: boolean;
  }>;
};

const ROOT = path.join(process.cwd(), "ext-fleet-environment-qa");
const onlyChannel = (() => {
  const i = process.argv.indexOf("--channel");
  return i >= 0 ? process.argv[i + 1]?.trim() : null;
})();

async function archiveChannel(ch: (typeof config.channels)[0]): Promise<void> {
  const archiveDir = path.dirname(path.join(ROOT, ch.archiveSqlite));
  mkdirSync(archiveDir, { recursive: true });
  const sqlitePath = path.join(archiveDir, "slackdump.sqlite");
  if (existsSync(sqlitePath) && !process.argv.includes("--force")) {
    console.log(`Skip #${ch.name} (archive exists; pass --force to re-fetch)`);
    return;
  }

  const flags = ["-y", "-load-env"];
  if (!ch.includeFiles) flags.push("-files=false");

  console.log(`Archiving #${ch.name} (${ch.slackId}) → ${archiveDir}`);
  await runSlackdumpAsync(
    ["archive", "-o", archiveDir, ...flags, ch.slackId],
    { commandLabel: `Slack archive (#${ch.name})` },
  );

  if (!existsSync(sqlitePath)) {
    throw new Error(`Expected ${sqlitePath} after archive`);
  }
  console.log(`Done: ${sqlitePath}`);
}

async function main(): Promise<void> {
  const channels = onlyChannel
    ? config.channels.filter((c) => c.name === onlyChannel)
    : config.channels;
  if (channels.length === 0) {
    throw new Error(
      onlyChannel
        ? `Unknown channel: ${onlyChannel}`
        : "No channels configured",
    );
  }
  for (const ch of channels) {
    await archiveChannel(ch);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
