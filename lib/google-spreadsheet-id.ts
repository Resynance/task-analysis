/** Extract a Google Spreadsheet document id from common URL shapes. */

const SPREADSHEET_ID_PATTERN =
  /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/;

export function extractGoogleSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(SPREADSHEET_ID_PATTERN);
  return match?.[1] ?? null;
}
