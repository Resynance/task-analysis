import type { PrismaClient } from "@/generated/prisma/client";
import { isValidAuthorDisplayName } from "@/lib/author-display";
import { mergeDisplayNameByUserId } from "@/lib/display-name-by-user-id";
import { getCreatedByIdFromExtra } from "@/lib/explore/creator-from-extra";
import { fetchPromptLibraryMeta, type PromptLibraryMetaRow } from "@/lib/prompt-library-page";
import { prismaPromptToPromptRow } from "@/lib/prompt-row-serialize";
import type { PromptRow } from "@/components/prompt-dashboard";
import {
  parseFeedbackPromptQualityRating,
  type FeedbackPromptQualityRating,
} from "@/lib/feedback-prompt-quality-rating";
import {
  fleetJoinExportToDisplayNameByUserId,
} from "@/lib/display-name-by-user-id";
import { loadUsersWithJoinDatesExport } from "@/lib/users-with-join-dates-export";
import {
  canonicalKeyFromFeedbackSlice,
  encodeUserKeyForPath,
  filterUserDirectoryByNameOrEmail,
  formatUserKey,
  getDisplayNameForUserKey,
  normalizeCanonicalUserKeyString,
  parseUserKeyFromParam,
  resolveDisplayName,
  secondaryContactEmailLine,
  type ParsedUserKey,
  type UserDirectoryEntry,
} from "@/lib/users-directory-keys";

export {
  canonicalKeyFromFeedbackSlice,
  canonicalUserKeyFromQaGroupKey,
  encodeUserKeyForPath,
  filterUserDirectoryByNameOrEmail,
  formatUserKey,
  getDisplayNameForUserKey,
  normalizeCanonicalUserKeyString,
  parseUserKeyFromParam,
  resolveDisplayName,
  secondaryContactEmailLine,
  userProfileHrefFromQaGroupKey,
  type ParsedUserKey,
  type UserDirectoryEntry,
} from "@/lib/users-directory-keys";

function feedbackRowsToDisplayCandidate(
  rows: Array<{
    createdById: string | null;
    createdByEmail: string | null;
    createdByName: string | null;
  }>,
  parsed: ParsedUserKey,
): { name?: string; email?: string; id?: string } {
  const cand: { name?: string; email?: string; id?: string } = {};
  for (const r of rows) {
    if (!cand.name && r.createdByName?.trim()) cand.name = r.createdByName.trim();
    if (!cand.email && r.createdByEmail?.trim()) cand.email = r.createdByEmail.trim();
    if (!cand.id && r.createdById?.trim()) cand.id = r.createdById.trim();
  }
  if (parsed.kind === "id") cand.id = cand.id ?? parsed.value;
  if (parsed.kind === "email") cand.email = cand.email ?? parsed.value;
  return cand;
}

/**
 * /users list order: rows keyed by name/email first; then id-backed rows that resolve to a
 * human-readable label (lookup, feedback name/email); then id rows whose label is still the raw id.
 */
function directoryListSortTier(entry: UserDirectoryEntry): number {
  if (entry.key === "unknown") return 3;
  if (entry.key.startsWith("name:") || entry.key.startsWith("email:")) return 0;
  if (entry.key.startsWith("id:")) {
    const rawId = entry.key.slice(3).trim();
    const disp = entry.displayName.trim();
    if (rawId && disp.toLowerCase() === rawId.toLowerCase()) return 2;
    return 1;
  }
  return 4;
}

function feedbackRowMatchesParsedKey(
  r: {
    createdById: string | null;
    createdByEmail: string | null;
    createdByName: string | null;
  },
  parsed: ParsedUserKey,
): boolean {
  const id = r.createdById?.trim().toLowerCase() ?? "";
  const email = r.createdByEmail?.trim().toLowerCase() ?? "";
  const name = r.createdByName?.trim().toLowerCase() ?? "";
  if (parsed.kind === "unknown") return !id && !email && !name;
  if (parsed.kind === "id") return id === parsed.value.toLowerCase();
  if (parsed.kind === "email") return email === parsed.value.toLowerCase();
  return name === parsed.value.toLowerCase();
}

function promptMetaMatchesParsedKey(meta: PromptLibraryMetaRow, parsed: ParsedUserKey): boolean {
  const raw = getCreatedByIdFromExtra(meta.extra);
  if (parsed.kind === "unknown") return !raw;
  if (parsed.kind !== "id") return false;
  return raw != null && raw.toLowerCase() === parsed.value.toLowerCase();
}

/** Match a feedback row to a canonical `/users/[userKey]` string (same rules as the users directory). */
export function feedbackRowMatchesCanonicalUserKey(
  r: {
    createdById: string | null;
    createdByEmail: string | null;
    createdByName: string | null;
  },
  canonicalUserKey: string,
): boolean {
  const parsed = parseUserKeyFromParam(encodeURIComponent(canonicalUserKey));
  if (!parsed) return false;
  return feedbackRowMatchesParsedKey(r, parsed);
}

/** Match prompt library meta to a canonical user key (creator id in `extra` only). */
export function promptMetaMatchesCanonicalUserKey(
  meta: PromptLibraryMetaRow,
  canonicalUserKey: string,
): boolean {
  const parsed = parseUserKeyFromParam(encodeURIComponent(canonicalUserKey));
  if (!parsed) return false;
  return promptMetaMatchesParsedKey(meta, parsed);
}

/** Best-effort id → display name map for mentorship / metrics (users.json + fleet export + feedback). */
export async function buildFeedbackDisplayNameByUserId(
  prisma: PrismaClient,
): Promise<Map<string, string>> {
  const rows = await prisma.feedback.findMany({
    where: { createdById: { not: null } },
    select: { createdById: true, createdByName: true, createdByEmail: true },
  });
  const out = new Map<string, string>();
  for (const row of rows) {
    const id = row.createdById?.trim().toLowerCase();
    if (!id) continue;
    const name = row.createdByName?.trim();
    if (isValidAuthorDisplayName(name)) {
      out.set(id, name!);
      continue;
    }
    const email = row.createdByEmail?.trim();
    if (email?.includes("@") && !out.has(id)) {
      out.set(id, email);
    }
  }
  return out;
}

/** Prefer fleet export and feedback names over UUID placeholders in `users/users.json`. */
export async function buildEnrichedUserDisplayNames(
  prisma: PrismaClient,
  base: Map<string, string>,
): Promise<Map<string, string>> {
  const fleetExport = loadUsersWithJoinDatesExport();
  return mergeDisplayNameByUserId(
    base,
    fleetJoinExportToDisplayNameByUserId(fleetExport.members),
    await buildFeedbackDisplayNameByUserId(prisma),
  );
}

export async function buildUserDirectory(
  prisma: PrismaClient,
  nameByUserId: Map<string, string>,
): Promise<UserDirectoryEntry[]> {
  const [feedbackMinimal, promptMeta] = await Promise.all([
    prisma.feedback.findMany({
      select: {
        createdById: true,
        createdByEmail: true,
        createdByName: true,
      },
    }),
    fetchPromptLibraryMeta(prisma),
  ]);

  const counts = new Map<string, { promptCount: number; feedbackCount: number }>();
  const displayCandidates = new Map<
    string,
    { name?: string; email?: string; id?: string }
  >();

  for (const r of feedbackMinimal) {
    const k = canonicalKeyFromFeedbackSlice(r);
    const cur = counts.get(k) ?? { promptCount: 0, feedbackCount: 0 };
    cur.feedbackCount += 1;
    counts.set(k, cur);
    const cand = displayCandidates.get(k) ?? {};
    if (!cand.name && r.createdByName?.trim()) cand.name = r.createdByName.trim();
    if (!cand.email && r.createdByEmail?.trim()) cand.email = r.createdByEmail.trim();
    if (!cand.id && r.createdById?.trim()) cand.id = r.createdById.trim();
    displayCandidates.set(k, cand);
  }

  for (const m of promptMeta) {
    const raw = getCreatedByIdFromExtra(m.extra);
    const k = raw ? `id:${raw.toLowerCase()}` : "unknown";
    const cur = counts.get(k) ?? { promptCount: 0, feedbackCount: 0 };
    cur.promptCount += 1;
    counts.set(k, cur);
    if (raw) {
      const cand = displayCandidates.get(k) ?? {};
      if (!cand.id) cand.id = raw;
      displayCandidates.set(k, cand);
    }
  }

  const entries: UserDirectoryEntry[] = [];
  for (const [key, c] of counts) {
    if (c.promptCount === 0 && c.feedbackCount === 0) continue;
    const cand = displayCandidates.get(key) ?? {};
    entries.push({
      key,
      displayName: resolveDisplayName(key, cand, nameByUserId),
      contactEmail: cand.email?.trim() ?? null,
      promptCount: c.promptCount,
      feedbackCount: c.feedbackCount,
    });
  }

  entries.sort((a, b) => {
    const ta = directoryListSortTier(a);
    const tb = directoryListSortTier(b);
    if (ta !== tb) return ta - tb;
    return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" });
  });
  return entries;
}

export async function fetchUserDetail(
  prisma: PrismaClient,
  nameByUserId: Map<string, string>,
  parsed: ParsedUserKey,
): Promise<{
  key: string;
  displayName: string;
  secondaryEmail: string | null;
  prompts: PromptRow[];
  feedback: Array<{
    id: string;
    body: string;
    score: string | null;
    rationale: string | null;
    projectKey: string;
    envKey: string | null;
    taskId: string | null;
    taskKey: string | null;
    createdAt: string;
    analyzedAt: string | null;
    promptQualityRating: FeedbackPromptQualityRating | null;
    extra: unknown;
  }>;
}> {
  const key = formatUserKey(parsed);

  const [feedbackCandidates, meta] = await Promise.all([
    prisma.feedback.findMany({
      where:
        parsed.kind === "id"
          ? { NOT: { createdById: null } }
          : parsed.kind === "email"
            ? { NOT: { createdByEmail: null } }
            : parsed.kind === "name"
              ? { NOT: { createdByName: null } }
              : {},
      orderBy: { createdAt: "desc" },
    }),
    fetchPromptLibraryMeta(prisma),
  ]);

  const feedbackRows = feedbackCandidates.filter((r) =>
    feedbackRowMatchesParsedKey(r, parsed),
  );
  const cand = feedbackRowsToDisplayCandidate(feedbackRows, parsed);
  const displayName = resolveDisplayName(key, cand, nameByUserId);
  const secondaryEmail = secondaryContactEmailLine({
    key,
    displayName,
    contactEmail: cand.email ?? null,
  });
  const promptIds = meta
    .filter((m) => promptMetaMatchesParsedKey(m, parsed))
    .map((m) => m.id);

  const fullPrompts =
    promptIds.length === 0
      ? []
      : await prisma.prompt.findMany({
          where: { id: { in: promptIds } },
          include: { guideline: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        });

  const orderIndex = new Map(promptIds.map((id, idx) => [id, idx] as const));
  fullPrompts.sort(
    (a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0),
  );

  const prompts = fullPrompts.map((row) => prismaPromptToPromptRow(row, nameByUserId));

  const feedback = feedbackRows.map((r) => ({
    id: r.id,
    body: r.body,
    score: r.score,
    rationale: r.rationale,
    projectKey: r.projectKey,
    envKey: r.envKey,
    taskId: r.taskId,
    taskKey: r.taskKey,
    createdAt: r.createdAt.toISOString(),
    analyzedAt: r.analyzedAt?.toISOString() ?? null,
    promptQualityRating: parseFeedbackPromptQualityRating(r.extra),
    extra: r.extra,
  }));

  return { key, displayName, secondaryEmail, prompts, feedback };
}
