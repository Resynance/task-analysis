import { createHash } from "node:crypto";

/** Marker on `users_with_join_dates.json` members created from the pod roster CSV. */
export const SPREADSHEET_STUB_FIELD = "spreadsheet_stub" as const;

export type SpreadsheetStubInput = {
  email: string;
  name?: string;
  joinDateIso?: string | null;
};

export type FleetJoinExportMember = {
  id: string;
  full_name: string;
  email: string;
  avatar_url: null;
  status: "ACTIVE";
  role: "MEMBER";
  waitlist_type: null;
  permissions: [];
  date_joined: string | null;
  date_joined_raw: string | null;
  spreadsheet_stub: true;
};

export function isSpreadsheetStubMember(
  member: { [key: string]: unknown } | null | undefined,
): boolean {
  return member?.[SPREADSHEET_STUB_FIELD] === true;
}

/** Stable placeholder id until a Fleet fetch provides the real profile id. */
export function spreadsheetStubIdForEmail(email: string): string {
  const hex = createHash("sha256")
    .update(`fleet-spreadsheet-stub:${email.trim().toLowerCase()}`)
    .digest("hex");
  const variant = ((Number.parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, "0");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(18, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

export function formatJoinDateLabel(isoDate: string): string {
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

function displayNameFromInput(input: SpreadsheetStubInput): string {
  const name = input.name?.trim();
  if (name) return name;
  const local = input.email.split("@")[0] ?? input.email;
  return local.replace(/[._]/g, " ");
}

export function buildSpreadsheetStubMember(
  input: SpreadsheetStubInput,
): FleetJoinExportMember {
  const email = input.email.trim().toLowerCase();
  const joinIso = input.joinDateIso?.trim() || null;
  return {
    id: spreadsheetStubIdForEmail(email),
    full_name: displayNameFromInput({ ...input, email }),
    email,
    avatar_url: null,
    status: "ACTIVE",
    role: "MEMBER",
    waitlist_type: null,
    permissions: [],
    date_joined: joinIso ? formatJoinDateLabel(joinIso) : null,
    date_joined_raw: joinIso ? joinDateRawFromIso(joinIso) : null,
    spreadsheet_stub: true,
  };
}

type JoinExportMemberLoose = Record<string, unknown> & {
  email?: string;
};

/**
 * After a Fleet fetch, drop spreadsheet stubs whose email now exists in the export;
 * keep stubs for emails still missing from Fleet.
 */
export function mergeFleetExportPreservingSpreadsheetStubs<
  T extends JoinExportMemberLoose,
>(fetchedMembers: T[], existingMembers: JoinExportMemberLoose[]): T[] {
  const stubs = existingMembers.filter(isSpreadsheetStubMember);
  if (stubs.length === 0) return fetchedMembers;

  const fetchedEmails = new Set(
    fetchedMembers
      .map((m) => (typeof m.email === "string" ? m.email.trim().toLowerCase() : ""))
      .filter(Boolean),
  );

  const keptStubs = stubs.filter((stub) => {
    const email =
      typeof stub.email === "string" ? stub.email.trim().toLowerCase() : "";
    return email && !fetchedEmails.has(email);
  });

  return [...fetchedMembers, ...(keptStubs as T[])];
}
