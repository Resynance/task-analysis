/** Shown when server-side Fleet session is missing or expired. */
export const FLEET_SESSION_SETUP_HINT =
  "No valid Fleet session on the server. Run npm run fleet:login (uses installed Chrome — not Playwright Chromium), or npm run fleet:session -- save --cookie-file … after copying the Cookie header from DevTools.";

export type FleetSessionStatusResponse = {
  filePath: string;
  fileExists: boolean;
  supabaseRef: string | null;
  savedAtIso: string | null;
  refreshedAtIso: string | null;
  accessTokenExpiresAt: number | null;
  accessTokenExpired: boolean;
  hasRefreshToken: boolean;
};

export function fleetSessionStatusLabel(status: FleetSessionStatusResponse): string {
  if (!status.fileExists) return "No Fleet session saved";
  if (!status.hasRefreshToken) return "Fleet session incomplete";
  if (status.accessTokenExpired) return "Fleet session needs refresh";
  if (status.accessTokenExpiresAt) {
    const expires = new Date(status.accessTokenExpiresAt * 1000);
    return `Fleet session active · expires ${expires.toLocaleString()}`;
  }
  return "Fleet session active";
}
