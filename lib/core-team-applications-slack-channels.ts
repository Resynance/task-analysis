/** Slack channels archived for core team applicant review. */
export const CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES = [
  "ext-fleet-project-computer-use",
  "ext-fleet-task-designers-qa",
  "ext-fleet-task-designers",
  "ext-fleet-environment-qa",
] as const;

/**
 * Members of this channel are treated as existing core team and hidden from Slack analysis.
 * Roster is read from the weekly Slack summary archive (same channel list).
 */
export const CORE_TEAM_SLACK_ANALYSIS_EXCLUDE_CHANNEL_NAME =
  "ext-fleet-task-designers-core";

export type CoreTeamApplicationsSlackChannelName =
  (typeof CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES)[number];

const CHANNEL_NAME_BY_LOWER = new Map(
  CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.map(
    (name) => [name.toLowerCase(), name] as const,
  ),
);

/** Resolve and validate a channel subset (defaults to all configured channels). */
export function normalizeCoreTeamApplicationsSlackChannelNames(
  channelNames?: readonly string[] | null,
): CoreTeamApplicationsSlackChannelName[] {
  if (!channelNames?.length) {
    return [...CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES];
  }

  const selected: CoreTeamApplicationsSlackChannelName[] = [];
  const unknown: string[] = [];

  for (const raw of channelNames) {
    const key = raw.trim().toLowerCase();
    if (!key) continue;
    const canonical = CHANNEL_NAME_BY_LOWER.get(key);
    if (canonical) {
      if (!selected.includes(canonical)) selected.push(canonical);
    } else {
      unknown.push(raw.trim());
    }
  }

  if (unknown.length > 0) {
    throw new Error(
      `Unknown Slack channel(s): ${unknown.join(", ")}. Allowed: ${CORE_TEAM_APPLICATIONS_SLACK_CHANNEL_NAMES.join(", ")}`,
    );
  }
  if (selected.length === 0) {
    throw new Error("Select at least one channel to archive.");
  }

  return selected;
}

export function coreTeamApplicationsSlackChannelShortLabel(channelName: string): string {
  return channelName.replace(/^ext-fleet-/i, "");
}
