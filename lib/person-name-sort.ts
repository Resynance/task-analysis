/** Sort key: last token of display name (or email local-part), then full name, then email. */
export function lastNameSortKey(displayName: string, email: string): string {
  const source =
    displayName.trim() === email.trim()
      ? (email.split("@")[0] ?? email)
      : displayName.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const last = parts.at(-1) ?? source;
  return `${last.toLowerCase()} ${source.toLowerCase()} ${email.toLowerCase()}`;
}

export function compareByLastName(
  a: { displayName: string; email: string },
  b: { displayName: string; email: string },
): number {
  return lastNameSortKey(a.displayName, a.email).localeCompare(
    lastNameSortKey(b.displayName, b.email),
  );
}
