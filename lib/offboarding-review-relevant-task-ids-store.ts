import "server-only";

import { existsSync, readFileSync } from "node:fs";
import { parseCsvToRows, normalizeCsvHeader } from "@/lib/dataset/csv-rfc4180";
import {
  enrichOffboardingAddedUsersWithFlagTaskIds,
  resolveRelevantTaskIdsForAddedUser,
} from "@/lib/offboarding-review-flag-task-ids";
import { loadOffboardingReviewAddedUsers } from "@/lib/offboarding-review-added-users";
import {
  getOffboardingReviewCsvAbsolutePath,
  type OffboardingReviewRoster,
} from "@/lib/offboarding-review-roster";
import { uniqueRelevantTaskIds } from "@/lib/offboarding-review-flagged-authenticity-tasks";
import { loadSeniorReviewFlagsSnapshot } from "@/lib/senior-review-flags-store";
import type { SeniorReviewFlagsOffboardingPresence } from "@/lib/senior-review-flags-types";

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "_");
}

function normalizeCsvValue(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function splitTaskIds(value: string | null): string[] {
  if (!value?.trim()) return [];
  return uniqueRelevantTaskIds(value.split(/[,\s]+/));
}

function relevantTaskIdsFromCsvRow(
  row: string[],
  taskIdsIndex: number,
): string[] {
  if (taskIdsIndex < 0) return [];
  return splitTaskIds(normalizeCsvValue(row[taskIdsIndex]));
}

function loadCsvRelevantTaskIdsByUserKey(
  roster: OffboardingReviewRoster,
): Map<string, string[]> {
  const csvPath = getOffboardingReviewCsvAbsolutePath(roster);
  if (!existsSync(csvPath)) return new Map();

  const rows = parseCsvToRows(readFileSync(csvPath, "utf8")).filter((row) =>
    row.some((cell) => cell.trim().length > 0),
  );
  if (rows.length === 0) return new Map();

  const header = rows[0]!.map(normalizeKey);
  const emailIndex = header.findIndex((cell) => cell === "email");
  const taskIdsIndex = header.findIndex((cell) => cell === "relevant_task_ids");
  const byKey = new Map<string, string[]>();

  for (const row of rows.slice(1)) {
    const email =
      emailIndex >= 0 ? normalizeCsvValue(row[emailIndex])?.toLowerCase() ?? null : null;
    const taskIds = relevantTaskIdsFromCsvRow(row, taskIdsIndex);
    if (!email || taskIds.length === 0) continue;
    const existing = byKey.get(email) ?? [];
    byKey.set(email, uniqueRelevantTaskIds([...existing, ...taskIds]));
  }

  return byKey;
}

/** Resolve flag task ids without loading the full offboarding dashboard (no Prisma). */
export function resolveRelevantTaskIdsFromOffboardingStore(input: {
  userId: string;
  email: string | null;
  roster?: OffboardingReviewRoster;
}): string[] {
  const userId = input.userId.trim();
  const emailNorm = input.email?.trim().toLowerCase() ?? null;
  const rosters: OffboardingReviewRoster[] = input.roster
    ? [input.roster]
    : ["task_writers", "qa_feedback"];
  const snapshot = loadSeniorReviewFlagsSnapshot();
  const collected: string[] = [];

  for (const roster of rosters) {
    const csvByEmail = loadCsvRelevantTaskIdsByUserKey(roster);
    if (emailNorm) {
      collected.push(...(csvByEmail.get(emailNorm) ?? []));
    }

    const entries = enrichOffboardingAddedUsersWithFlagTaskIds(
      loadOffboardingReviewAddedUsers(roster),
      roster,
      snapshot,
    );
    for (const entry of entries) {
      if (entry.userId.trim() !== userId) continue;
      if (emailNorm && entry.email?.trim().toLowerCase() !== emailNorm) continue;
      collected.push(...resolveRelevantTaskIdsForAddedUser(entry, roster, snapshot));
    }
  }

  return uniqueRelevantTaskIds(collected);
}

/** Lightweight roster presence for senior-review flags (no Prisma / prompt stats). */
export function loadSeniorReviewFlagsOffboardingPresenceLight(): SeniorReviewFlagsOffboardingPresence {
  const slice = (roster: OffboardingReviewRoster) => {
    const userIds = new Set<string>();
    const emails = new Set<string>();

    for (const entry of loadOffboardingReviewAddedUsers(roster)) {
      userIds.add(entry.userId.trim());
      const email = entry.email?.trim().toLowerCase();
      if (email) emails.add(email);
    }

    const csvPath = getOffboardingReviewCsvAbsolutePath(roster);
    if (existsSync(csvPath)) {
      const rows = parseCsvToRows(readFileSync(csvPath, "utf8")).filter((row) =>
        row.some((cell) => cell.trim().length > 0),
      );
      if (rows.length > 0) {
        const header = rows[0]!.map(normalizeKey);
        const emailIndex = header.findIndex((cell) => cell === "email");
        for (const row of rows.slice(1)) {
          const email =
            emailIndex >= 0
              ? normalizeCsvValue(row[emailIndex])?.toLowerCase() ?? null
              : null;
          if (email) emails.add(email);
        }
      }
    }

    return {
      userIds: [...userIds],
      emails: [...emails],
    };
  };

  return {
    task_writers: slice("task_writers"),
    qa_feedback: slice("qa_feedback"),
  };
}
