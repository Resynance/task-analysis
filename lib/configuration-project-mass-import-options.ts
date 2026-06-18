const DAY_MS = 24 * 60 * 60 * 1000;

export const PROJECT_MASS_IMPORT_WINDOW_DAYS = [7, 14, 30] as const;

export type ProjectMassImportWindowDays =
  (typeof PROJECT_MASS_IMPORT_WINDOW_DAYS)[number];

export function parseProjectMassImportWindowDays(
  raw: string | number | null | undefined,
): ProjectMassImportWindowDays | null {
  const value =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number.parseInt(raw.trim(), 10)
        : Number.NaN;
  if (value === 7 || value === 14 || value === 30) {
    return value;
  }
  return null;
}

export function createdSinceFromWindowDays(
  windowDays: ProjectMassImportWindowDays,
  now: Date = new Date(),
): Date {
  return new Date(now.getTime() - windowDays * DAY_MS);
}
