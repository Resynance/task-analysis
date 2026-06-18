import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  coreTeamApplicationsSlackArchiveFlags,
  defaultCoreTeamApplicationsSlackSqlitePath,
  matchCoreTeamApplicationsSlackChannels,
} from "@/lib/core-team-applications-slackdump";
import { withSlackdumpApiConfig } from "@/lib/slackdump-api-config";
import type { SlackChannelListEntry } from "@/lib/slackdump-mentoring-export";
import { runSlackdumpAsync } from "@/lib/weekly-slack-summary-slackdump";

function slackdumpBin(): string {
  return process.env.SLACKDUMP_BIN?.trim() || "slackdump";
}

function listChannelsFromSlackdump(): SlackChannelListEntry[] {
  const stdout = execFileSync(
    slackdumpBin(),
    withSlackdumpApiConfig(["list", "channels", "-format", "JSON", "-load-env"]),
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout) as Array<{ id?: string; name?: string }>;
  return parsed
    .filter((c) => typeof c.id === "string" && typeof c.name === "string")
    .map((c) => ({ id: c.id!, name: c.name! }));
}

/**
 * Merge S_USER profiles from a channel-users archive into the main core-team DB.
 * Does not re-download message history; only hydrates missing Slack Connect / guest profiles.
 */
export async function hydrateCoreTeamSlackUserProfiles(options?: {
  targetSqlitePath?: string;
  projectRoot?: string;
  onProgress?: (label: string) => void;
}): Promise<{ targetSqlitePath: string; mergedChannelCount: number }> {
  const projectRoot = options?.projectRoot ?? process.cwd();
  const targetSqlitePath =
    options?.targetSqlitePath ??
    defaultCoreTeamApplicationsSlackSqlitePath(projectRoot);

  if (!existsSync(targetSqlitePath)) {
    throw new Error(
      `Core team Slack archive not found at ${targetSqlitePath}. Run core-team-applications:slack-fetch first.`,
    );
  }

  const channels = matchCoreTeamApplicationsSlackChannels(listChannelsFromSlackdump());
  const hydrateDir = mkdtempSync(path.join(tmpdir(), "core-team-slack-hydrate-"));

  try {
    for (let i = 0; i < channels.length; i += 1) {
      const ch = channels[i]!;
      options?.onProgress?.(
        `Hydrating user profiles for #${ch.name} (${i + 1}/${channels.length})…`,
      );
      await runSlackdumpAsync(
        [
          "archive",
          "-o",
          hydrateDir,
          ...coreTeamApplicationsSlackArchiveFlags({ includeChannelUsers: true }),
          ch.id,
        ],
        {
          commandLabel: `slackdump hydrate (#${ch.name})`,
          onProgress: (hint) =>
            options?.onProgress?.(`#${ch.name}: ${hint}`),
        },
      );
    }

    const hydrateSqlitePath = path.join(hydrateDir, "slackdump.sqlite");
    if (!existsSync(hydrateSqlitePath)) {
      throw new Error(
        "slackdump hydrate finished but no slackdump.sqlite was created.",
      );
    }

    options?.onProgress?.("Merging hydrated user profiles into main archive…");
    execFileSync(
      slackdumpBin(),
      [
        "tools",
        "merge",
        "-files=false",
        "-avatars=false",
        targetSqlitePath,
        hydrateSqlitePath,
      ],
      { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
    );

    return { targetSqlitePath, mergedChannelCount: channels.length };
  } finally {
    rmSync(hydrateDir, { recursive: true, force: true });
  }
}
