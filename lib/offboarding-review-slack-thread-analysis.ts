import {
  OFFBOARDING_REVIEW_SLACK_CHANNEL_ID,
  OFFBOARDING_REVIEW_SLACK_WORKSPACE,
} from "@/lib/offboarding-review-slack-channel";
import type { OffboardingSlackChannelMessage } from "@/lib/offboarding-review-slack-messages";
import {
  buildSlackThreadPermalink,
} from "@/lib/offboarding-review-slack-thread-search";
import {
  extractOffboardingSlackReactionFlagsForThread,
  OFFBOARDING_SLACK_REACTION_FLAG_KINDS,
  offboardingSlackReactionFlagKindFromName,
  type OffboardingSlackReactionFlagKind,
  type OffboardingSlackReactionFlagSummary,
} from "@/lib/offboarding-review-slack-reaction-flags";

export type OffboardingSlackThreadFlagTiming = {
  kind: OffboardingSlackReactionFlagKind;
  firstMessageTsSec: number;
  onThreadRoot: boolean;
};

export type OffboardingSlackThreadAnalysis = {
  threadTs: string;
  threadRootTsSec: number;
  threadUrl: string;
  previewText: string;
  flags: OffboardingSlackReactionFlagSummary;
  flagTimings: OffboardingSlackThreadFlagTiming[];
};

function parseSlackTs(ts: string): number {
  const n = Number.parseFloat(ts);
  return Number.isFinite(n) ? n : 0;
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

function previewText(text: string, maxLen = 120): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen)}…`;
}

export function listOffboardingSlackThreadRootTs(
  messages: OffboardingSlackChannelMessage[],
): string[] {
  const roots = new Set<string>();
  for (const msg of messages) {
    roots.add(threadRootTs(msg));
  }
  return [...roots].sort((a, b) => parseSlackTs(b) - parseSlackTs(a));
}

export function analyzeOffboardingSlackThread(
  messages: OffboardingSlackChannelMessage[],
  threadTs: string,
  options?: { channelId?: string; workspace?: string },
): OffboardingSlackThreadAnalysis {
  const rootTs = threadTs.trim();
  const threadMessages = messages.filter((msg) => threadRootTs(msg) === rootTs);
  const rootMsg =
    threadMessages.find((msg) => isMessageOnThreadRoot(msg, rootTs)) ??
    threadMessages[0];
  const threadRootTsSec = rootMsg
    ? parseSlackTs(rootMsg.tsRaw)
    : parseSlackTs(rootTs);

  const timingByKind = new Map<
    OffboardingSlackReactionFlagKind,
    OffboardingSlackThreadFlagTiming
  >();

  for (const msg of threadMessages) {
    const onRoot = isMessageOnThreadRoot(msg, rootTs);
    const msgTsSec = parseSlackTs(msg.tsRaw);
    for (const reaction of msg.reactions) {
      const flagKind = offboardingSlackReactionFlagKindFromName(reaction.name);
      if (!flagKind) continue;
      const prev = timingByKind.get(flagKind);
      if (!prev || msgTsSec < prev.firstMessageTsSec) {
        timingByKind.set(flagKind, {
          kind: flagKind,
          firstMessageTsSec: msgTsSec,
          onThreadRoot: onRoot,
        });
      } else if (onRoot && !prev.onThreadRoot) {
        timingByKind.set(flagKind, { ...prev, onThreadRoot: true });
      }
    }
  }

  const flags = extractOffboardingSlackReactionFlagsForThread(messages, rootTs);
  const flagTimings = [...OFFBOARDING_SLACK_REACTION_FLAG_KINDS]
    .map((kind) => timingByKind.get(kind) ?? null)
    .filter((timing): timing is OffboardingSlackThreadFlagTiming => timing != null);

  return {
    threadTs: rootTs,
    threadRootTsSec,
    threadUrl: buildSlackThreadPermalink({
      channelId: options?.channelId ?? OFFBOARDING_REVIEW_SLACK_CHANNEL_ID,
      threadTs: rootTs,
      workspace: options?.workspace ?? OFFBOARDING_REVIEW_SLACK_WORKSPACE,
    }),
    previewText: previewText(rootMsg?.text ?? ""),
    flags,
    flagTimings,
  };
}

export function hasOffboardingThreadFlag(
  analysis: OffboardingSlackThreadAnalysis,
  kind: OffboardingSlackReactionFlagKind,
): boolean {
  return analysis.flags.flags.some((flag) => flag.kind === kind);
}

export function offboardingThreadFlagOnRoot(
  analysis: OffboardingSlackThreadAnalysis,
  kind: OffboardingSlackReactionFlagKind,
): boolean {
  return analysis.flags.flags.some(
    (flag) => flag.kind === kind && flag.onThreadRoot,
  );
}
