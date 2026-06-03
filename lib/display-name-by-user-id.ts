import { isValidAuthorDisplayName } from "@/lib/author-display";

/** Merge id → display name maps; later sources replace earlier ones only when the current value is missing or invalid. */
export function mergeDisplayNameByUserId(
  ...sources: Map<string, string>[]
): Map<string, string> {
  const out = new Map<string, string>();
  for (const src of sources) {
    for (const [id, name] of src) {
      if (!isValidAuthorDisplayName(name)) continue;
      const key = id.trim().toLowerCase();
      const trimmed = name.trim();
      const current = out.get(key);
      if (!current || !isValidAuthorDisplayName(current)) {
        out.set(key, trimmed);
      }
    }
  }
  return out;
}

export function fleetJoinExportToDisplayNameByUserId(
  members: Array<{ id: string; displayName: string }>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const member of members) {
    if (!isValidAuthorDisplayName(member.displayName)) continue;
    out.set(member.id.toLowerCase(), member.displayName.trim());
  }
  return out;
}
