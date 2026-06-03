/** Known Fleet mentoring Slack channels (slackdump / CSV only — not pod display names). */

export const MENTORSHIP_SLACK_CHANNEL_NAMES = [
  "ext-fleet-mentoring-1-promptonauts",
  "ext-fleet-mentoring-2-let-us-cook",
  "ext-fleet-mentoring-3-timelords",
  "ext-fleet-mentoring-4-menturions",
  "ext-fleet-mentoring-5-wolfpack",
  "ext-fleet-mentoring-fleet-6-ctrl-alt-elite",
  "ext-fleet-mentoring-7-jonus-earners",
] as const;

/** Spreadsheet pod number → Slack channel name in the archive. */
export const MENTORSHIP_SLACK_CHANNEL_BY_POD_NUMBER: Record<number, string> = {
  1: "ext-fleet-mentoring-1-promptonauts",
  2: "ext-fleet-mentoring-2-let-us-cook",
  3: "ext-fleet-mentoring-3-timelords",
  4: "ext-fleet-mentoring-4-menturions",
  5: "ext-fleet-mentoring-5-wolfpack",
  6: "ext-fleet-mentoring-fleet-6-ctrl-alt-elite",
  7: "ext-fleet-mentoring-7-jonus-earners",
};

/** @deprecated Use `mentorshipSlackChannelForPodNumber`. */
export const MENTORSHIP_POD_NUMBER_BY_CHANNEL = MENTORSHIP_SLACK_CHANNEL_BY_POD_NUMBER;

/** Fallback channel ids when the slackdump `CHANNEL` table is incomplete. */
export const MENTORSHIP_SLACK_CHANNEL_IDS_BY_SLUG: Record<string, string> = {
  timelords: "C0AMGTU4ETT",
};

export const MENTORING_SLACK_PREFIX = "ext-fleet-mentoring-";

const MENTORING_PREFIX = MENTORING_SLACK_PREFIX;

/** Slug after `ext-fleet-mentoring-` (drops leading pod number / fleet-N segment). */
export function mentoringChannelSlug(channelName: string): string {
  let s = channelName.trim().toLowerCase();
  if (s.startsWith(MENTORING_PREFIX)) {
    s = s.slice(MENTORING_PREFIX.length);
  }
  s = s.replace(/^\d+-/, "").replace(/^fleet-\d+-/, "");
  return s;
}

/** Local pod name stored in the database (e.g. `wolfpack`, `timelords`). */
export function podDisplayNameFromSlackChannel(slackChannelName: string): string {
  return mentoringChannelSlug(slackChannelName);
}

export function mentorshipSlackChannelForPodNumber(
  podNumber: number,
): string | null {
  return MENTORSHIP_SLACK_CHANNEL_BY_POD_NUMBER[podNumber] ?? null;
}

/** @deprecated Use `mentorshipSlackChannelForPodNumber`. */
export function mentorshipChannelForPodNumber(podNumber: number): string | null {
  return mentorshipSlackChannelForPodNumber(podNumber);
}

export function mentorshipPodDisplayNameForPodNumber(
  podNumber: number,
): string | null {
  const slack = mentorshipSlackChannelForPodNumber(podNumber);
  return slack ? podDisplayNameFromSlackChannel(slack) : null;
}

export function podNumberForSlackChannelName(
  slackChannelName: string,
): number | null {
  const needle = slackChannelName.trim().toLowerCase();
  for (const [num, slack] of Object.entries(MENTORSHIP_SLACK_CHANNEL_BY_POD_NUMBER)) {
    if (slack.toLowerCase() === needle) return Number.parseInt(num, 10);
  }
  return null;
}

export function podNumberForPodDisplayName(displayName: string): number | null {
  const slug = podSlugFromPodName(displayName);
  for (const [num, slack] of Object.entries(MENTORSHIP_SLACK_CHANNEL_BY_POD_NUMBER)) {
    if (mentoringChannelSlug(slack) === slug) {
      return Number.parseInt(num, 10);
    }
  }
  return null;
}

/** Normalize pod display name for Slack channel lookup (e.g. `Timelords` → `timelords`). */
export function podSlugFromPodName(podName: string): string {
  const t = podName.trim().toLowerCase();
  if (t.startsWith(MENTORING_PREFIX)) return mentoringChannelSlug(t);
  return t.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function knownMentorshipChannelIdForSlug(slug: string): string | null {
  return MENTORSHIP_SLACK_CHANNEL_IDS_BY_SLUG[slug] ?? null;
}

export function knownMentorshipChannelNameForSlug(slug: string): string | null {
  const target = slug.toLowerCase();
  for (const name of MENTORSHIP_SLACK_CHANNEL_NAMES) {
    if (mentoringChannelSlug(name) === target) return name;
  }
  return null;
}

export function isMentoringSlackChannelName(name: string): boolean {
  return name.trim().toLowerCase().startsWith(MENTORING_PREFIX);
}
