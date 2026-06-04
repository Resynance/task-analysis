const FLEET_USER_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FLEET_EXPERT_PROFILE_PATH_RE =
  /\/dashboard\/data\/experts\/([^/?#]+)/i;

export type ParsedFleetExpertProfileUrl = {
  userId: string;
  normalizedUrl: string;
};

function isFleetUserId(value: string): boolean {
  return FLEET_USER_ID_RE.test(value.trim());
}

function parseUrlCandidate(raw: string): ParsedFleetExpertProfileUrl | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const url = trimmed.includes("://") ? new URL(trimmed) : new URL(trimmed, "https://fleetai.com");
    const match = url.pathname.match(FLEET_EXPERT_PROFILE_PATH_RE);
    if (!match?.[1]) return null;

    const userId = decodeURIComponent(match[1]).trim();
    if (!isFleetUserId(userId)) return null;

    return {
      userId: userId.toLowerCase(),
      normalizedUrl: `${url.origin}${url.pathname}`.replace(/\/+$/, ""),
    };
  } catch {
    return null;
  }
}

/** Parse a Fleet expert export profile URL or bare Fleet user UUID. */
export function parseFleetExpertProfileUrl(raw: string): ParsedFleetExpertProfileUrl | null {
  const fromUrl = parseUrlCandidate(raw);
  if (fromUrl) return fromUrl;

  const trimmed = raw.trim();
  if (isFleetUserId(trimmed)) {
    const userId = trimmed.toLowerCase();
    return {
      userId,
      normalizedUrl: `https://fleetai.com/dashboard/data/experts/${userId}`,
    };
  }

  return null;
}

export function fleetExpertProfileUrlFromUserId(userId: string): string {
  const trimmed = userId.trim();
  if (!isFleetUserId(trimmed)) {
    throw new Error("Invalid Fleet user id.");
  }
  return `https://fleetai.com/dashboard/data/experts/${trimmed.toLowerCase()}`;
}
