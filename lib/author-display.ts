/** Client-safe author display helpers (no Node.js built-ins). */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reject empty values, UUIDs, and strings that look like emails — not display names. */
export function isValidAuthorDisplayName(
  name: string | null | undefined,
): boolean {
  const t = name?.trim();
  if (!t) return false;
  if (UUID_RE.test(t)) return false;
  if (t.includes("@")) return false;
  return true;
}

export function formatAuthorContactLabel(opts: {
  name: string | null;
  email: string | null;
  userId: string | null;
}): string {
  const { name, email, userId } = opts;
  if (email && name && name.toLowerCase() !== email.toLowerCase()) {
    return `${name} · ${email}`;
  }
  if (email) return email;
  if (name) return name;
  if (userId) return userId;
  return "Unknown author";
}
