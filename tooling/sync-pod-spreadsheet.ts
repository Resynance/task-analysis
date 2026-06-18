#!/usr/bin/env npx tsx
/**
 * Cross-reference a pod roster spreadsheet (join date, pod number, email) with:
 * - Mentorship pod memberships in the database
 * - `users/users_with_join_dates.json` (Fleet join metadata for UI grouping)
 *
 * Rows without a pod number keep slackdump channel pods from
 * `mentoring/mentoring_channel_members.csv` (never removed). Duplicate emails
 * merge without dropping an assigned pod from any row.
 *
 * Usage:
 *   npx tsx tooling/sync-pod-spreadsheet.ts --csv "/path/to/roster.csv"
 *   npx tsx tooling/sync-pod-spreadsheet.ts --csv roster.csv --apply
 */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PodMemberRole } from "@/generated/prisma/enums";
import { parseCsvToRows } from "@/lib/dataset/csv-rfc4180";
import { parseMentoringChannelMembersCsv } from "@/lib/mentorship-slack-import";
import type { MentoringChannelMemberRow } from "@/lib/slackdump-mentoring-export";
import { getUsersWithJoinDatesJsonAbsolute } from "@/lib/repo-paths";
import { prisma } from "@/lib/prisma";
import {
  buildSpreadsheetStubMember,
} from "@/lib/users-with-join-dates-stubs";
import {
  reconcilePodMembershipUserKeys,
  resolvePodMemberUserKey,
} from "@/lib/mentorship-user-key-resolve";
import { syncPodMentorsFromCsv } from "@/lib/mentorship-pod-mentors-sync";
import {
  mentorshipPodDisplayNameForPodNumber,
  mentorshipSlackChannelForPodNumber,
  podDisplayNameFromSlackChannel,
  podNumberForSlackChannelName,
} from "@/lib/mentorship-slack-channels";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

function resolvePodId(
  podIdByName: Map<string, string>,
  podNumber: number,
): string | undefined {
  const display = mentorshipPodDisplayNameForPodNumber(podNumber);
  if (display) {
    const id = podIdByName.get(display);
    if (id) return id;
  }
  const slack = mentorshipSlackChannelForPodNumber(podNumber);
  if (slack) return podIdByName.get(slack);
  return undefined;
}

type SheetRow = {
  email: string;
  name: string;
  podNumber: number | null;
  joinDateIso: string | null;
  joinDateRaw: string;
};

type FleetMember = {
  id?: string;
  full_name?: string;
  email?: string;
  date_joined?: string | null;
  date_joined_raw?: string | null;
  [key: string]: unknown;
};

function parseArgs(argv: string[]) {
  const out = {
    csv: "",
    slackCsv: path.join(process.cwd(), "mentorship", "mentoring_channel_members.csv"),
    apply: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--csv" && argv[i + 1]) out.csv = argv[++i];
    else if (a === "--slack-csv" && argv[i + 1]) out.slackCsv = argv[++i];
    else if (a === "--apply") out.apply = true;
  }
  return out;
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Parse M/D/YY join dates; single-digit values are cohort markers (no date). */
export function parseSpreadsheetJoinDate(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (/^\d{1,2}$/.test(text)) return null;
  const m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  const month = Number.parseInt(m[1]!, 10);
  const day = Number.parseInt(m[2]!, 10);
  let year = Number.parseInt(m[3]!, 10);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

export function formatDateJoinedLabel(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00.000Z`);
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function joinDateRawFromIso(isoDate: string): string {
  return `${isoDate}T12:00:00.000Z`;
}

/** Merge duplicate spreadsheet rows without dropping an assigned pod number. */
export function mergeSpreadsheetRow(existing: SheetRow, candidate: SheetRow): SheetRow {
  return {
    email: existing.email,
    name: candidate.name.trim() || existing.name,
    podNumber: existing.podNumber ?? candidate.podNumber,
    joinDateIso: candidate.joinDateIso ?? existing.joinDateIso,
    joinDateRaw: candidate.joinDateIso ? candidate.joinDateRaw : existing.joinDateRaw,
  };
}

function looksLikePositionalPodRow(cells: string[]): boolean {
  const pod = (cells[0] ?? "").trim();
  const email = (cells[cells.length - 1] ?? "").trim();
  return /^\d+$/.test(pod) && email.includes("@");
}

function parsePositionalPodRows(rows: string[][]): SheetRow[] {
  const byEmail = new Map<string, SheetRow>();
  for (const row of rows) {
    if (!looksLikePositionalPodRow(row)) continue;
    const email = normalizeEmail(row[row.length - 1] ?? "");
    if (!email) continue;
    const podNumber = Number.parseInt(row[0]!.trim(), 10);
    const name = row.slice(1, row.length - 1).join(",").trim();
    const candidate: SheetRow = {
      email,
      name,
      podNumber,
      joinDateIso: null,
      joinDateRaw: "",
    };
    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, candidate);
      continue;
    }
    byEmail.set(email, mergeSpreadsheetRow(existing, candidate));
  }
  return [...byEmail.values()];
}

export function parseSpreadsheetRows(content: string): SheetRow[] {
  const rows = parseCsvToRows(content.trim());
  if (rows.length === 0) return [];

  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const joinIdx = header.indexOf("join date");
  let podIdx = header.indexOf("pod number");
  if (podIdx < 0) podIdx = header.indexOf("pod");
  const nameIdx = header.indexOf("name");
  const emailIdx = header.indexOf("email");

  if (emailIdx < 0 || podIdx < 0) {
    if (looksLikePositionalPodRow(rows[0]!)) {
      return parsePositionalPodRows(rows);
    }
    throw new Error(
      "CSV must include Pod/Pod Number and Email columns, or use pod,name,email rows",
    );
  }

  const byEmail = new Map<string, SheetRow>();
  for (const row of rows.slice(1)) {
    const email = normalizeEmail(row[emailIdx] ?? "");
    if (!email) continue;
    const podRaw = (row[podIdx] ?? "").trim();
    const podNumber = /^\d+$/.test(podRaw) ? Number.parseInt(podRaw, 10) : null;
    const joinDateRaw = joinIdx >= 0 ? (row[joinIdx] ?? "").trim() : "";
    const candidate: SheetRow = {
      email,
      name: nameIdx >= 0 ? (row[nameIdx] ?? "").trim() : "",
      podNumber,
      joinDateIso: parseSpreadsheetJoinDate(joinDateRaw),
      joinDateRaw,
    };

    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, candidate);
      continue;
    }
    byEmail.set(email, mergeSpreadsheetRow(existing, candidate));
  }
  return [...byEmail.values()];
}

/** Slack channel names for a spreadsheet email (slackdump export, match on email or username). */
export function slackChannelNamesForEmail(
  email: string,
  slackRows: MentoringChannelMemberRow[],
): string[] {
  const normalized = normalizeEmail(email);
  const localPart = normalized.split("@")[0] ?? normalized;
  const channels = new Set<string>();
  for (const row of slackRows) {
    const rowEmail = row.email?.trim().toLowerCase();
    const username = row.slackUsername.trim().toLowerCase();
    if (rowEmail === normalized || username === localPart) {
      channels.add(row.channelName.trim());
    }
  }
  return [...channels];
}

function loadFleetExport(): { members: FleetMember[] } {
  const filePath = getUsersWithJoinDatesJsonAbsolute();
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as { members?: FleetMember[] };
  return { members: Array.isArray(raw.members) ? raw.members : [] };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const csvPath = path.resolve(
    args.csv ||
      path.join(
        process.env.HOME ?? "",
        "Downloads",
        "Untitled spreadsheet - Sheet1 (1).csv",
      ),
  );
  const content = readFileSync(csvPath, "utf8");
  const sheetRows = parseSpreadsheetRows(content);
  const slackCsvPath = path.resolve(args.slackCsv);
  const slackRows = parseMentoringChannelMembersCsv(
    readFileSync(slackCsvPath, "utf8"),
  );

  const pods = await prisma.mentorshipPod.findMany({
    select: { id: true, name: true },
  });
  const podIdByName = new Map<string, string>();
  for (const pod of pods) {
    podIdByName.set(pod.name, pod.id);
  }

  const memberships = await prisma.podMembership.findMany({
    select: { podId: true, userKey: true, role: true, pod: { select: { name: true } } },
  });

  const fleet = loadFleetExport();
  const userProfiles = loadUserLookupProfiles();
  const fleetByEmail = new Map<string, FleetMember>();
  const fleetById = new Map<string, FleetMember>();
  for (const member of fleet.members) {
    const email = typeof member.email === "string" ? normalizeEmail(member.email) : "";
    if (email) fleetByEmail.set(email, member);
    const id = typeof member.id === "string" ? member.id.toLowerCase() : "";
    if (id) fleetById.set(id, member);
  }

  const dbPodsByEmail = new Map<string, Set<string>>();
  for (const m of memberships) {
    const podName = m.pod.name;
    const key = m.userKey.toLowerCase();
    let email: string | null = null;
    if (key.startsWith("email:")) email = normalizeEmail(key.slice(6));
    else if (key.startsWith("id:")) {
      const fleetMember = fleetById.get(key.slice(3));
      if (fleetMember?.email) email = normalizeEmail(String(fleetMember.email));
    } else if (key.startsWith("name:")) {
      // matched later via fleet name if needed
    }
    if (!email) continue;
    const set = dbPodsByEmail.get(email) ?? new Set<string>();
    set.add(podName);
    dbPodsByEmail.set(email, set);
  }

  const podAdds: Array<{
    email: string;
    podNumber: number;
    userKey: string;
    source: "spreadsheet" | "slack";
  }> = [];
  const joinUpdates: Array<{
    email: string;
    from: string | null;
    to: string;
  }> = [];
  const stubsToCreate: SheetRow[] = [];
  const joinSkippedNoDate: string[] = [];
  const unknownPods: number[] = [];

  function userKeyForEmail(email: string): string {
    return resolvePodMemberUserKey(email, userProfiles);
  }

  for (const row of sheetRows) {
    const fleetMember = fleetByEmail.get(row.email);

    if (!fleetMember) {
      stubsToCreate.push(row);
    }

    if (row.podNumber != null) {
      const displayName = mentorshipPodDisplayNameForPodNumber(row.podNumber);
      if (!displayName) {
        unknownPods.push(row.podNumber);
        continue;
      }
      const podId = resolvePodId(podIdByName, row.podNumber);
      if (!podId) {
        console.warn(`Pod not in database: ${displayName} (pod ${row.podNumber})`);
        continue;
      }
      const inPod = dbPodsByEmail.get(row.email)?.has(displayName);
      if (!inPod) {
        podAdds.push({
          email: row.email,
          podNumber: row.podNumber,
          userKey: userKeyForEmail(row.email),
          source: "spreadsheet",
        });
      }
    } else {
      // Spreadsheet has no pod — keep slackdump channel membership when present.
      for (const channelName of slackChannelNamesForEmail(row.email, slackRows)) {
        const podNumber = podNumberForSlackChannelName(channelName);
        if (podNumber == null) continue;
        const displayName = podDisplayNameFromSlackChannel(channelName);
        const inPod = dbPodsByEmail.get(row.email)?.has(displayName);
        if (inPod) continue;
        podAdds.push({
          email: row.email,
          podNumber,
          userKey: userKeyForEmail(row.email),
          source: "slack",
        });
      }
    }

    if (!row.joinDateIso) {
      if (row.joinDateRaw && !/^\d{1,2}$/.test(row.joinDateRaw.trim())) {
        joinSkippedNoDate.push(row.email);
      }
      continue;
    }

    if (!fleetMember) {
      continue;
    }
    const current = (fleetMember.date_joined_raw as string | null | undefined)?.slice(0, 10) ?? null;
    if (current !== row.joinDateIso) {
      joinUpdates.push({ email: row.email, from: current, to: row.joinDateIso });
    }
  }

  const spreadsheetPodAdds = podAdds.filter((p) => p.source === "spreadsheet");
  const slackPodAdds = podAdds.filter((p) => p.source === "slack");

  console.log(`Spreadsheet: ${csvPath}`);
  console.log(`Slack members: ${slackCsvPath}`);
  console.log(`  ${sheetRows.length} unique emails`);
  console.log(`\nPlanned changes${args.apply ? " (applying)" : " (dry-run)"}:`);
  console.log(`  pod memberships to add (spreadsheet pod #): ${spreadsheetPodAdds.length}`);
  console.log(
    `  pod memberships to add (slackdump, CSV unassigned): ${slackPodAdds.length}`,
  );
  console.log(`  join dates to update: ${joinUpdates.length}`);
  console.log(`  Fleet export stubs to create: ${stubsToCreate.length}`);
  if (joinSkippedNoDate.length > 0) {
    console.log(`  join dates skipped (unparsed): ${joinSkippedNoDate.length}`);
  }

  if (spreadsheetPodAdds.length > 0) {
    console.log("\nSpreadsheet pod adds (first 10):");
    for (const item of spreadsheetPodAdds.slice(0, 10)) {
      console.log(`  pod ${item.podNumber}  ${item.email}  ${item.userKey}`);
    }
    if (spreadsheetPodAdds.length > 10) {
      console.log(`  … and ${spreadsheetPodAdds.length - 10} more`);
    }
  }
  if (slackPodAdds.length > 0) {
    console.log("\nSlackdump pod adds for CSV-unassigned (first 10):");
    for (const item of slackPodAdds.slice(0, 10)) {
      console.log(`  ${item.email} → pod ${item.podNumber}  ${item.userKey}`);
    }
    if (slackPodAdds.length > 10) {
      console.log(`  … and ${slackPodAdds.length - 10} more`);
    }
  }

  if (joinUpdates.length > 0) {
    console.log("\nJoin date updates (first 15):");
    for (const item of joinUpdates.slice(0, 15)) {
      console.log(`  ${item.email}: ${item.from ?? "(none)"} → ${item.to}`);
    }
    if (joinUpdates.length > 15) console.log(`  … and ${joinUpdates.length - 15} more`);
  }

  if (stubsToCreate.length > 0) {
    console.log("\nExport stubs (first 10):");
    for (const row of stubsToCreate.slice(0, 10)) {
      console.log(
        `  ${row.email}  ${row.name || "(no name)"}  join=${row.joinDateIso ?? "—"}`,
      );
    }
    if (stubsToCreate.length > 10) {
      console.log(`  … and ${stubsToCreate.length - 10} more`);
    }
  }

  if (!args.apply) {
    console.log("\n(dry-run: pass --apply to write changes)");
    return;
  }

  let membershipsAdded = 0;
  for (const item of podAdds) {
    const podId = resolvePodId(podIdByName, item.podNumber);
    if (!podId) continue;
    await prisma.podMembership.upsert({
      where: {
        podId_userKey: { podId, userKey: item.userKey },
      },
      create: {
        podId,
        userKey: item.userKey,
        role: PodMemberRole.MENTEE,
      },
      update: {},
    });
    membershipsAdded += 1;
  }

  const membershipsReconciled = await reconcilePodMembershipUserKeys(
    prisma,
    userProfiles,
  );

  const fleetPath = getUsersWithJoinDatesJsonAbsolute();
  const fleetDoc = JSON.parse(readFileSync(fleetPath, "utf8")) as {
    members: FleetMember[];
    total?: number;
  };
  const updateByEmail = new Map(joinUpdates.map((u) => [u.email, u.to]));
  let joinDatesUpdated = 0;
  for (const member of fleetDoc.members) {
    const email =
      typeof member.email === "string" ? normalizeEmail(member.email) : "";
    const iso = updateByEmail.get(email);
    if (!iso) continue;
    member.date_joined = formatDateJoinedLabel(iso);
    member.date_joined_raw = joinDateRawFromIso(iso);
    joinDatesUpdated += 1;
  }

  const existingEmails = new Set(
    fleetDoc.members
      .map((m) => (typeof m.email === "string" ? normalizeEmail(m.email) : ""))
      .filter(Boolean),
  );
  let stubsAdded = 0;
  for (const row of stubsToCreate) {
    if (existingEmails.has(row.email)) continue;
    fleetDoc.members.push(
      buildSpreadsheetStubMember({
        email: row.email,
        name: row.name,
        joinDateIso: row.joinDateIso,
      }) as FleetMember,
    );
    existingEmails.add(row.email);
    stubsAdded += 1;
  }

  fleetDoc.total = fleetDoc.members.length;
  writeFileSync(fleetPath, `${JSON.stringify(fleetDoc, null, 4)}\n`, "utf8");

  const mentorsResult = await syncPodMentorsFromCsv(prisma, {
    profiles: userProfiles,
  });

  console.log("\nApplied:");
  console.log(`  pod memberships upserted: ${membershipsAdded}`);
  console.log(`  pod membership keys reconciled: ${membershipsReconciled}`);
  for (const p of mentorsResult.pods) {
    console.log(
      `  pod ${p.podNumber} mentors: ${p.mentorsSet} set, ${p.demoted} demoted`,
    );
  }
  if (mentorsResult.keysReconciled > 0) {
    console.log(`  mentor keys reconciled: ${mentorsResult.keysReconciled}`);
  }
  console.log(`  join dates updated in ${path.relative(process.cwd(), fleetPath)}: ${joinDatesUpdated}`);
  console.log(`  spreadsheet stubs added to export: ${stubsAdded}`);
}

const isMain =
  process.argv[1] != null &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  main()
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
