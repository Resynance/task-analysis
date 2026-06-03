export const OPENCLAW_WORLD_BODY_FORMATS = ["text", "json"] as const;

/** Redacted OpenClaw filesystem-generation manifest (Cindy Shen) served from /public. */
export const OPENCLAW_JSON_WORLD_EXAMPLE_URL =
  "/examples/openclaw/cindy-shen-openclaw-manifest.external-redacted.json";

export const OPENCLAW_JSON_WORLD_EXAMPLE_NAME = "Cindy Shen (OpenClaw manifest)";

export type OpenclawWorldBodyFormat = (typeof OPENCLAW_WORLD_BODY_FORMATS)[number];

export function isOpenclawWorldBodyFormat(
  value: string,
): value is OpenclawWorldBodyFormat {
  return (OPENCLAW_WORLD_BODY_FORMATS as readonly string[]).includes(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Canonical string stored in `OpenclawWorld.body`. */
export function serializeOpenclawWorldBody(
  value: string | Record<string, unknown>,
  format: OpenclawWorldBodyFormat,
): string {
  if (format === "json") {
    if (isPlainObject(value)) {
      return JSON.stringify(value, null, 2);
    }
    const trimmed = value.trim();
    if (!trimmed) return "{}";
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("Body must be valid JSON.");
    }
    if (!isPlainObject(parsed)) {
      throw new Error("JSON body must be an object (not an array or primitive).");
    }
    return JSON.stringify(parsed, null, 2);
  }

  if (isPlainObject(value)) {
    throw new Error("Pass body as a string for text format, or set bodyFormat to json.");
  }
  return value;
}

export type NormalizedOpenclawWorldBody = {
  body: string;
  bodyFormat: OpenclawWorldBodyFormat;
};

/**
 * Accept API input: plain text, JSON object, or JSON string when format is json.
 */
export function normalizeOpenclawWorldBodyInput(input: {
  body: unknown;
  bodyFormat?: unknown;
}): NormalizedOpenclawWorldBody {
  const formatRaw =
    typeof input.bodyFormat === "string" ? input.bodyFormat.trim() : "";
  let format: OpenclawWorldBodyFormat =
    formatRaw && isOpenclawWorldBodyFormat(formatRaw) ? formatRaw : "text";

  if (isPlainObject(input.body)) {
    format = "json";
    return {
      bodyFormat: format,
      body: serializeOpenclawWorldBody(input.body, "json"),
    };
  }

  if (typeof input.body !== "string") {
    throw new Error("Body must be a string or a JSON object.");
  }

  if (format === "json") {
    return {
      bodyFormat: format,
      body: serializeOpenclawWorldBody(input.body, "json"),
    };
  }

  return { bodyFormat: "text", body: input.body };
}

/** Text passed to LLM audit / writer pre-check. */
export function formatOpenclawWorldBodyForPrompt(
  body: string,
  bodyFormat: string | null | undefined,
): string {
  const trimmed = body.trim();
  if (!trimmed) return "";

  if (bodyFormat === "json") {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (isPlainObject(parsed)) {
        return JSON.stringify(parsed, null, 2);
      }
    } catch {
      /* fall through */
    }
  }

  return body;
}
