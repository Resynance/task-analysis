import { createSign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

export type GoogleServiceAccountCredentials = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

const SHEETS_READONLY_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";

function base64UrlEncode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function signJwt(
  payload: Record<string, string | number>,
  privateKeyPem: string,
): string {
  const header = { alg: "RS256", typ: "JWT" };
  const segments = [
    base64UrlEncode(JSON.stringify(header)),
    base64UrlEncode(JSON.stringify(payload)),
  ];
  const signingInput = segments.join(".");
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKeyPem.replace(/\\n/g, "\n"), "base64url");
  return `${signingInput}.${signature}`;
}

export function loadGoogleServiceAccountCredentials(): GoogleServiceAccountCredentials | null {
  const inline = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "").trim();
  if (inline) {
    try {
      const parsed = JSON.parse(inline) as GoogleServiceAccountCredentials;
      if (parsed.client_email && parsed.private_key) return parsed;
    } catch {
      return null;
    }
  }

  const credentialsPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "").trim();
  if (credentialsPath && existsSync(credentialsPath)) {
    try {
      const parsed = JSON.parse(
        readFileSync(credentialsPath, "utf8"),
      ) as GoogleServiceAccountCredentials;
      if (parsed.client_email && parsed.private_key) return parsed;
    } catch {
      return null;
    }
  }

  return null;
}

export function isGoogleSheetsApiConfigured(): boolean {
  return loadGoogleServiceAccountCredentials() !== null;
}

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

export async function getGoogleSheetsAccessToken(
  credentials = loadGoogleServiceAccountCredentials(),
): Promise<string> {
  if (!credentials?.client_email || !credentials.private_key) {
    throw new Error(
      "Google Sheets API is not configured. Set GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.",
    );
  }

  const nowMs = Date.now();
  if (cachedAccessToken && cachedAccessToken.expiresAtMs > nowMs + 60_000) {
    return cachedAccessToken.token;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const jwt = signJwt(
    {
      iss: credentials.client_email,
      scope: SHEETS_READONLY_SCOPE,
      aud: credentials.token_uri ?? "https://oauth2.googleapis.com/token",
      exp: nowSec + 3600,
      iat: nowSec,
    },
    credentials.private_key,
  );

  const tokenUri = credentials.token_uri ?? "https://oauth2.googleapis.com/token";
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: jwt,
  });

  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `Google service account token request failed (${response.status}): ${detail.slice(0, 300)}`,
    );
  }

  const parsed = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!parsed.access_token) {
    throw new Error("Google service account token response missing access_token.");
  }

  const expiresInSec =
    typeof parsed.expires_in === "number" && parsed.expires_in > 0
      ? parsed.expires_in
      : 3600;
  cachedAccessToken = {
    token: parsed.access_token,
    expiresAtMs: nowMs + expiresInSec * 1000,
  };
  return parsed.access_token;
}
