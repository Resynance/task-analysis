import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { isValidAuthorDisplayName } from "@/lib/author-display";
import type { FleetProfileLookupMatch } from "@/lib/fleet-profiles-lookup";

export type OffboardingFleetProfileCacheEntry = {
  userId: string;
  fullName: string;
  email: string | null;
  resolvedAtIso: string;
};

type OffboardingFleetProfileCacheFile = {
  updatedAtIso: string;
  entries: OffboardingFleetProfileCacheEntry[];
};

const CACHE_RELATIVE = "projects/offboarding-review/fleet-profile-cache.json";

function cacheAbsolutePath(): string {
  return path.join(process.cwd(), ...CACHE_RELATIVE.split("/"));
}

function readCacheFile(): OffboardingFleetProfileCacheFile {
  const file = cacheAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), entries: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<OffboardingFleetProfileCacheFile>;
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      entries: entries.filter(
        (entry): entry is OffboardingFleetProfileCacheEntry =>
          typeof entry === "object" &&
          entry !== null &&
          typeof (entry as OffboardingFleetProfileCacheEntry).userId === "string" &&
          typeof (entry as OffboardingFleetProfileCacheEntry).fullName === "string",
      ),
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), entries: [] };
  }
}

export function fleetProfileCacheToDisplayNameByUserId(): Map<string, string> {
  const out = new Map<string, string>();
  for (const entry of loadOffboardingFleetProfileCacheMap().values()) {
    if (isValidAuthorDisplayName(entry.fullName)) {
      out.set(entry.userId, entry.fullName);
    }
  }
  return out;
}

export function loadOffboardingFleetProfileCacheMap(): Map<string, OffboardingFleetProfileCacheEntry> {
  const map = new Map<string, OffboardingFleetProfileCacheEntry>();
  for (const entry of readCacheFile().entries) {
    const userId = entry.userId.trim().toLowerCase();
    if (!userId) continue;
    map.set(userId, {
      ...entry,
      userId,
      email: entry.email?.trim().toLowerCase() ?? null,
      fullName: entry.fullName.trim(),
    });
  }
  return map;
}

export async function mergeOffboardingFleetProfileCache(
  profiles: FleetProfileLookupMatch[],
): Promise<OffboardingFleetProfileCacheEntry[]> {
  const file = readCacheFile();
  const byUserId = new Map(
    file.entries.map((entry) => [entry.userId.trim().toLowerCase(), entry] as const),
  );
  const nowIso = new Date().toISOString();
  const merged: OffboardingFleetProfileCacheEntry[] = [];

  for (const profile of profiles) {
    const userId = profile.userId.trim().toLowerCase();
    if (!userId) continue;
    const next: OffboardingFleetProfileCacheEntry = {
      userId,
      fullName: profile.fullName.trim(),
      email: profile.email?.trim().toLowerCase() ?? null,
      resolvedAtIso: nowIso,
    };
    byUserId.set(userId, next);
    merged.push(next);
  }

  const entries = [...byUserId.values()].sort(
    (a, b) => a.fullName.localeCompare(b.fullName) || a.userId.localeCompare(b.userId),
  );
  const outPath = cacheAbsolutePath();
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(
    outPath,
    `${JSON.stringify({ updatedAtIso: nowIso, entries }, null, 2)}\n`,
    "utf8",
  );
  return merged;
}
