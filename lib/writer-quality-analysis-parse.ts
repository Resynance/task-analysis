import type { WeeklySlackMessageRow } from "@/lib/weekly-slack-summary-messages";

const EMAIL_RE =
  /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const FLEET_USER_ID_RE =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const SLACK_MENTION_RE = /<@(U[A-Z0-9]+)(?:\|[^>]+)?>/g;
const WRITER_LABEL_RE =
  /(?:^|\n)\s*(?:[-*•]\s*)?(?:writer|designer|user|author|flagged(?:\s+writer)?)\s*[:\-–]\s*([^\n<@(,]{2,120})/gi;
/** Repeat-QA Monitor title line in #writer-quality-alerts. */
const WRITER_QUALITY_ALERT_TITLE_RE =
  /writer\s+quality\s+alert\s*[:\-–—]\s*([^\n<]+)/gi;
const REPEAT_QA_ALERT_TITLE_RE =
  /repeat-qa\s+rate\s+high\s*[:\-–—]\s*([^\n<]+)/gi;

const ALERT_HINT_RE =
  /\b(flag(?:ged)?|quality\s+alert|writer\s+quality|needs?\s+review|poor\s+task|pruned|escalat(?:ed|ion)|below\s+threshold)\b/i;

const NOISE_EMAIL_SUFFIXES = new Set([
  "slack.com",
  "cursor.com",
  "github.com",
]);

export type WriterQualityFlagEvent = {
  messageId: number;
  tsIso: string;
  textExcerpt: string;
  emails: string[];
  fleetUserIds: string[];
  slackUserIds: string[];
  nameHints: string[];
};

export type ParsedFlaggedIdentity = {
  /** Stable dedupe key for merging events. */
  key: string;
  email: string | null;
  fleetUserId: string | null;
  nameHint: string | null;
  /** Primary Slack member id when the alert only mentions `<@U…>` tokens. */
  slackUserId: string | null;
  slackUserIds: string[];
  events: WriterQualityFlagEvent[];
};

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))];
}

function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email.includes("@")) return null;
  const domain = email.split("@")[1] ?? "";
  if (NOISE_EMAIL_SUFFIXES.has(domain)) return null;
  return email;
}

function extractEmails(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(EMAIL_RE)) {
    const email = normalizeEmail(match[0]);
    if (email) found.push(email);
  }
  return uniqueStrings(found);
}

function extractFleetUserIds(text: string): string[] {
  return uniqueStrings(
    [...text.matchAll(FLEET_USER_ID_RE)].map((m) => m[0].toLowerCase()),
  );
}

function extractSlackMentions(text: string): string[] {
  return uniqueStrings(
    [...text.matchAll(SLACK_MENTION_RE)].map((m) => m[1]!.toUpperCase()),
  );
}

function cleanNameHint(raw: string): string | null {
  const hint = raw
    .replace(/\s+/g, " ")
    .replace(/[`*_]/g, "")
    .trim();
  if (hint.length < 2 || hint.includes("@")) return null;
  return hint;
}

function extractNameHints(text: string): string[] {
  const hints: string[] = [];
  for (const match of text.matchAll(WRITER_LABEL_RE)) {
    const hint = cleanNameHint(match[1] ?? "");
    if (hint) hints.push(hint);
  }
  for (const match of text.matchAll(WRITER_QUALITY_ALERT_TITLE_RE)) {
    const hint = cleanNameHint(match[1] ?? "");
    if (hint) hints.push(hint);
  }
  for (const match of text.matchAll(REPEAT_QA_ALERT_TITLE_RE)) {
    const hint = cleanNameHint(match[1] ?? "");
    if (hint) hints.push(hint);
  }
  return uniqueStrings(hints);
}

export function messageLooksLikeAlert(text: string): boolean {
  if (ALERT_HINT_RE.test(text)) return true;
  if (extractEmails(text).length > 0 && /\b(writer|user|flag|alert|task)\b/i.test(text)) {
    return true;
  }
  if (
    extractSlackMentions(text).length > 0 &&
    /\b(check|review|hours?|flag|alert|quality|writer|task)\b/i.test(text)
  ) {
    return true;
  }
  return WRITER_LABEL_RE.test(text);
}

function excerpt(text: string, max = 280): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function identityKey(input: {
  email: string | null;
  fleetUserId: string | null;
  nameHint: string | null;
  slackUserId: string | null;
}): string {
  if (input.email) return `email:${input.email}`;
  if (input.fleetUserId) return `id:${input.fleetUserId}`;
  if (input.nameHint) return `name:${input.nameHint.toLowerCase()}`;
  if (input.slackUserId) return `slack:${input.slackUserId}`;
  return "unknown";
}

export function parseFlaggedWritersFromChannelMessages(
  messages: WeeklySlackMessageRow[],
  options: { sinceSec: number; untilSec?: number },
): ParsedFlaggedIdentity[] {
  const untilSec = options.untilSec ?? Number.POSITIVE_INFINITY;
  const byKey = new Map<string, ParsedFlaggedIdentity>();

  for (const m of messages) {
    if (m.ts < options.sinceSec || m.ts > untilSec) continue;
    const text = m.text.trim();
    if (!text || !messageLooksLikeAlert(text)) continue;

    const emails = extractEmails(text);
    const fleetUserIds = extractFleetUserIds(text);
    const slackUserIds = extractSlackMentions(text);
    const nameHints = extractNameHints(text);

    const identities: Array<{
      email: string | null;
      fleetUserId: string | null;
      nameHint: string | null;
      slackUserId: string | null;
    }> = [];

    if (emails.length > 0) {
      const fleetIdForEmail =
        fleetUserIds.length === 1 ? fleetUserIds[0]! : null;
      for (const email of emails) {
        identities.push({
          email,
          fleetUserId: fleetIdForEmail,
          nameHint: null,
          slackUserId: null,
        });
      }
    } else if (fleetUserIds.length > 0) {
      for (const fleetUserId of fleetUserIds) {
        identities.push({
          email: null,
          fleetUserId,
          nameHint: null,
          slackUserId: null,
        });
      }
    } else if (nameHints.length > 0) {
      for (const nameHint of nameHints) {
        identities.push({
          email: null,
          fleetUserId: null,
          nameHint,
          slackUserId: null,
        });
      }
    } else if (slackUserIds.length > 0) {
      for (const slackUserId of slackUserIds) {
        identities.push({
          email: null,
          fleetUserId: null,
          nameHint: null,
          slackUserId,
        });
      }
    } else {
      continue;
    }

    const event: WriterQualityFlagEvent = {
      messageId: m.id,
      tsIso: new Date(m.ts * 1000).toISOString(),
      textExcerpt: excerpt(text),
      emails,
      fleetUserIds,
      slackUserIds,
      nameHints,
    };

    for (const id of identities) {
      const key = identityKey(id);
      const existing = byKey.get(key);
      if (existing) {
        existing.events.push(event);
        existing.slackUserIds = uniqueStrings([
          ...existing.slackUserIds,
          ...slackUserIds,
        ]);
        continue;
      }
      byKey.set(key, {
        key,
        email: id.email,
        fleetUserId: id.fleetUserId,
        nameHint: id.nameHint,
        slackUserId: id.slackUserId,
        slackUserIds: [...slackUserIds],
        events: [event],
      });
    }
  }

  return [...byKey.values()].sort((a, b) => {
    const ta = Date.parse(a.events[0]?.tsIso ?? "");
    const tb = Date.parse(b.events[0]?.tsIso ?? "");
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
}
