import type { OffboardingSlackChannelMessage } from "@/lib/offboarding-review-slack-messages";

export const OFFBOARDING_SLACK_REACTION_FLAG_KINDS = [
  "offboard",
  "warn",
  "clear",
  "ui_contributor",
  "action_completed",
  "follow_up_completed",
] as const;

export type OffboardingSlackReactionFlagKind =
  (typeof OFFBOARDING_SLACK_REACTION_FLAG_KINDS)[number];

export type OffboardingSlackReactionFlagDefinition = {
  kind: OffboardingSlackReactionFlagKind;
  label: string;
  emoji: string;
  /** Slack reaction short names (includes common alias variants). */
  slackNames: readonly string[];
};

/** Reaction legend for #offboarding-task-designers (Max Turner, 2026). */
export const OFFBOARDING_SLACK_REACTION_FLAG_DEFINITIONS: readonly OffboardingSlackReactionFlagDefinition[] =
  [
    {
      kind: "offboard",
      label: "Offboard",
      emoji: "🔴",
      slackNames: ["red_circle", "large_red_circle"],
    },
    {
      kind: "warn",
      label: "Warn",
      emoji: "🟡",
      slackNames: ["large_yellow_circle", "yellow_circle"],
    },
    {
      kind: "clear",
      label: "Clear",
      emoji: "🟢",
      slackNames: ["large_green_circle", "green_circle"],
    },
    {
      kind: "ui_contributor",
      label: "UI Contributor (Message Peter)",
      emoji: "🟦",
      slackNames: ["large_blue_square", "blue_square"],
    },
    {
      kind: "action_completed",
      label: "Action completed",
      emoji: "✅",
      slackNames: ["white_check_mark", "heavy_check_mark"],
    },
    {
      kind: "follow_up_completed",
      label: "Follow-up completed",
      emoji: "🏁",
      slackNames: ["checkered_flag"],
    },
  ];

const SLACK_NAME_TO_KIND = new Map<string, OffboardingSlackReactionFlagKind>(
  OFFBOARDING_SLACK_REACTION_FLAG_DEFINITIONS.flatMap((def) =>
    def.slackNames.map((name) => [name.toLowerCase(), def.kind] as const),
  ),
);

const DEFINITION_BY_KIND = new Map(
  OFFBOARDING_SLACK_REACTION_FLAG_DEFINITIONS.map((def) => [def.kind, def]),
);

export const OFFBOARDING_SLACK_STATUS_FLAG_KINDS: readonly OffboardingSlackReactionFlagKind[] =
  ["offboard", "warn", "clear", "ui_contributor"];

/** Priority when multiple status flags appear on the thread root. */
const STATUS_FLAG_PRIORITY: readonly OffboardingSlackReactionFlagKind[] = [
  "offboard",
  "warn",
  "ui_contributor",
  "clear",
];

export type OffboardingSlackReactionFlagHit = {
  kind: OffboardingSlackReactionFlagKind;
  label: string;
  emoji: string;
  count: number;
  onThreadRoot: boolean;
};

export type OffboardingSlackReactionFlagSummary = {
  primaryStatusFlag: OffboardingSlackReactionFlagKind | null;
  flags: OffboardingSlackReactionFlagHit[];
};

export function offboardingSlackReactionFlagKindFromName(
  slackName: string | null | undefined,
): OffboardingSlackReactionFlagKind | null {
  const key = slackName?.trim().toLowerCase();
  if (!key) return null;
  return SLACK_NAME_TO_KIND.get(key) ?? null;
}

export function offboardingSlackReactionFlagDefinition(
  kind: OffboardingSlackReactionFlagKind,
): OffboardingSlackReactionFlagDefinition {
  return DEFINITION_BY_KIND.get(kind)!;
}

export function emptyOffboardingSlackReactionFlagSummary(): OffboardingSlackReactionFlagSummary {
  return { primaryStatusFlag: null, flags: [] };
}

function threadRootTs(msg: OffboardingSlackChannelMessage): string {
  return msg.threadTs?.trim() || msg.tsRaw;
}

function isMessageOnThreadRoot(
  msg: OffboardingSlackChannelMessage,
  rootTs: string,
): boolean {
  return msg.tsRaw === rootTs || threadRootTs(msg) === rootTs;
}

export function extractOffboardingSlackReactionFlagsForThread(
  messages: OffboardingSlackChannelMessage[],
  threadTs: string,
): OffboardingSlackReactionFlagSummary {
  const rootTs = threadTs.trim();
  if (!rootTs) return emptyOffboardingSlackReactionFlagSummary();

  const counts = new Map<
    OffboardingSlackReactionFlagKind,
    { count: number; onThreadRoot: boolean }
  >();

  for (const msg of messages) {
    if (threadRootTs(msg) !== rootTs) continue;
    const onRoot = isMessageOnThreadRoot(msg, rootTs);
    for (const reaction of msg.reactions) {
      const kind = offboardingSlackReactionFlagKindFromName(reaction.name);
      if (!kind) continue;
      const prev = counts.get(kind) ?? { count: 0, onThreadRoot: false };
      counts.set(kind, {
        count: prev.count + Math.max(reaction.count, reaction.users.length, 1),
        onThreadRoot: prev.onThreadRoot || onRoot,
      });
    }
  }

  const flags: OffboardingSlackReactionFlagHit[] = [
    ...OFFBOARDING_SLACK_REACTION_FLAG_KINDS,
  ]
    .map((kind) => {
      const hit = counts.get(kind);
      if (!hit || hit.count <= 0) return null;
      const def = offboardingSlackReactionFlagDefinition(kind);
      return {
        kind,
        label: def.label,
        emoji: def.emoji,
        count: hit.count,
        onThreadRoot: hit.onThreadRoot,
      };
    })
    .filter((hit): hit is OffboardingSlackReactionFlagHit => hit != null);

  const rootStatusKinds = flags
    .filter(
      (flag) =>
        flag.onThreadRoot &&
        OFFBOARDING_SLACK_STATUS_FLAG_KINDS.includes(flag.kind),
    )
    .map((flag) => flag.kind);

  let primaryStatusFlag: OffboardingSlackReactionFlagKind | null = null;
  for (const kind of STATUS_FLAG_PRIORITY) {
    if (rootStatusKinds.includes(kind)) {
      primaryStatusFlag = kind;
      break;
    }
  }

  return { primaryStatusFlag, flags };
}

export function formatOffboardingSlackReactionFlagSummary(
  summary: OffboardingSlackReactionFlagSummary,
): string | null {
  if (summary.flags.length === 0) return null;
  const parts: string[] = [];
  if (summary.primaryStatusFlag) {
    const def = offboardingSlackReactionFlagDefinition(summary.primaryStatusFlag);
    parts.push(`${def.emoji} ${def.label}`);
  }
  for (const flag of summary.flags) {
    if (flag.kind === summary.primaryStatusFlag) continue;
    parts.push(
      flag.count > 1
        ? `${flag.emoji} ${flag.label} (${flag.count})`
        : `${flag.emoji} ${flag.label}`,
    );
  }
  return parts.join(" · ");
}
