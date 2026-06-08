#!/usr/bin/env npx tsx
/**
 * Manage the gitignored Fleet browser session used by tooling.
 *
 * Usage:
 *   npm run fleet:session -- save --cookie "sb-…=…; current-team-id=…"
 *   npm run fleet:session -- save --cookie-file ~/.fleet-cookie.txt
 *   npm run fleet:session -- refresh
 *   npm run fleet:session -- status
 *   npm run fleet:session -- print-cookie
 */
import "dotenv/config";
import { readFileSync } from "node:fs";

import {
  getFleetCookie,
  getFleetSessionStatus,
  refreshFleetSession,
  saveFleetSession,
} from "@/lib/fleet-session-manager";

function usage(): never {
  console.error(`Usage:
  npm run fleet:login
  npm run fleet:session -- save [--cookie TEXT | --cookie-file PATH | --stdin]
  npm run fleet:session -- refresh
  npm run fleet:session -- status
  npm run fleet:session -- print-cookie [--quiet]

Stores session at projects/.fleet-session.json (override with FLEET_SESSION_PATH).`);
  process.exit(1);
}

function parseArgs(argv: string[]) {
  const command = argv[0];
  if (!command) usage();

  const options = {
    command,
    cookie: null as string | null,
    cookieFile: null as string | null,
    stdin: false,
    quiet: false,
  };

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--cookie" && argv[i + 1]) {
      options.cookie = argv[++i];
    } else if (arg === "--cookie-file" && argv[i + 1]) {
      options.cookieFile = argv[++i];
    } else if (arg === "--stdin") {
      options.stdin = true;
    } else if (arg === "--quiet") {
      options.quiet = true;
    } else {
      console.error(`Unknown argument: ${arg}`);
      usage();
    }
  }

  return options;
}

async function readCookieInput(options: ReturnType<typeof parseArgs>): Promise<string> {
  if (options.cookie?.trim()) return options.cookie.trim();
  if (options.cookieFile) return readFileSync(options.cookieFile, "utf8").trim();
  if (options.stdin) return readFileSync(0, "utf8").trim();
  throw new Error("Provide --cookie, --cookie-file, or --stdin.");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.command === "save") {
    const cookie = await readCookieInput(options);
    const saved = saveFleetSession(cookie);
    if (!options.quiet) {
      console.log(`Saved Fleet session to ${getFleetSessionStatus().filePath}`);
      console.log(`Supabase ref: ${saved.supabaseRef ?? "unknown"}`);
      if (saved.accessTokenExpiresAt) {
        console.log(
          `Access token expires: ${new Date(saved.accessTokenExpiresAt * 1000).toISOString()}`,
        );
      }
    }
    return;
  }

  if (options.command === "refresh") {
    const refreshed = await refreshFleetSession();
    if (!options.quiet) {
      console.log(`Refreshed Fleet session at ${getFleetSessionStatus().filePath}`);
      if (refreshed.accessTokenExpiresAt) {
        console.log(
          `Access token expires: ${new Date(refreshed.accessTokenExpiresAt * 1000).toISOString()}`,
        );
      }
    }
    return;
  }

  if (options.command === "status") {
    const status = getFleetSessionStatus();
    if (options.quiet) {
      process.stdout.write(status.fileExists ? "ok" : "missing");
      return;
    }
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  if (options.command === "print-cookie") {
    const cookie = await getFleetCookie({ refresh: true });
    process.stdout.write(cookie);
    if (!options.quiet) process.stdout.write("\n");
    return;
  }

  console.error(`Unknown command: ${options.command}`);
  usage();
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
