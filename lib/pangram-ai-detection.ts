const DEFAULT_PANGRAM_V3_URL = "https://text.api.pangram.com/v3";
const DEFAULT_CONCURRENCY = 3;

export type PangramWindow = {
  text: string;
  label: string;
  aiAssistanceScore: number;
  confidence: string | null;
  startIndex: number | null;
  endIndex: number | null;
};

export type PangramDetectionResult = {
  headline: string | null;
  predictionShort: string | null;
  prediction: string | null;
  fractionAi: number | null;
  fractionAiAssisted: number | null;
  fractionHuman: number | null;
  windows: PangramWindow[];
  error: string | null;
};

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parsePangramWindow(value: unknown): PangramWindow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const text = readString(row.text);
  const label = readString(row.label);
  if (!text || !label) return null;
  return {
    text,
    label,
    aiAssistanceScore: readNumber(row.ai_assistance_score) ?? 0,
    confidence: readString(row.confidence),
    startIndex: readNumber(row.start_index),
    endIndex: readNumber(row.end_index),
  };
}

export function parsePangramDetectionResponse(
  json: unknown,
): PangramDetectionResult {
  if (!json || typeof json !== "object") {
    return emptyPangramResult("Invalid Pangram response.");
  }
  const row = json as Record<string, unknown>;
  const message = readString(row.message) ?? readString(row.error);
  if (message && !readString(row.headline) && row.fraction_ai == null) {
    return emptyPangramResult(message);
  }

  const windowsRaw = Array.isArray(row.windows) ? row.windows : [];
  const windows = windowsRaw
    .map(parsePangramWindow)
    .filter((window): window is PangramWindow => window != null);

  return {
    headline: readString(row.headline),
    predictionShort: readString(row.prediction_short),
    prediction: readString(row.prediction),
    fractionAi: readNumber(row.fraction_ai),
    fractionAiAssisted: readNumber(row.fraction_ai_assisted),
    fractionHuman: readNumber(row.fraction_human),
    windows,
    error: null,
  };
}

function emptyPangramResult(error: string): PangramDetectionResult {
  return {
    headline: null,
    predictionShort: null,
    prediction: null,
    fractionAi: null,
    fractionAiAssisted: null,
    fractionHuman: null,
    windows: [],
    error,
  };
}

/** Document-level AI score on a 0–100 scale (matches offboarding high-risk bands). */
export function pangramAiScorePercent(result: PangramDetectionResult): number {
  const fractionAi = result.fractionAi ?? 0;
  return Math.round(Math.min(1, Math.max(0, fractionAi)) * 100);
}

export function topPangramWindows(
  result: PangramDetectionResult,
  limit = 5,
): PangramWindow[] {
  return [...result.windows]
    .sort((a, b) => b.aiAssistanceScore - a.aiAssistanceScore)
    .slice(0, limit);
}

function resolvePangramApiKey(apiKey?: string): string {
  const resolved = (apiKey ?? process.env.PANGRAM_API_KEY ?? "").trim();
  if (!resolved) {
    throw new Error(
      "PANGRAM_API_KEY is not configured. Add it to your environment to run Pangram AI detection.",
    );
  }
  return resolved;
}

function resolvePangramUrl(): string {
  return (process.env.PANGRAM_API_URL ?? DEFAULT_PANGRAM_V3_URL).trim();
}

export async function detectAiWithPangram(
  text: string,
  opts?: { apiKey?: string; fetchImpl?: typeof fetch },
): Promise<PangramDetectionResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return emptyPangramResult("Prompt text is empty.");
  }

  const fetchImpl = opts?.fetchImpl ?? fetch;
  const response = await fetchImpl(resolvePangramUrl(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": resolvePangramApiKey(opts?.apiKey),
    },
    body: JSON.stringify({ text: trimmed }),
  });

  const bodyText = await response.text();
  let parsed: unknown;
  try {
    parsed = bodyText ? JSON.parse(bodyText) : null;
  } catch {
    return emptyPangramResult(
      response.ok
        ? "Pangram returned a non-JSON response."
        : `Pangram request failed (${response.status}).`,
    );
  }

  if (!response.ok) {
    const parsedResult = parsePangramDetectionResponse(parsed);
    const message =
      parsedResult.error ??
      readString((parsed as Record<string, unknown> | null)?.message) ??
      `Pangram request failed (${response.status}).`;
    return emptyPangramResult(message);
  }

  return parsePangramDetectionResponse(parsed);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }
  const workers = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}

export async function detectAiWithPangramBatch(
  texts: string[],
  opts?: {
    apiKey?: string;
    concurrency?: number;
    fetchImpl?: typeof fetch;
  },
): Promise<PangramDetectionResult[]> {
  const concurrency = opts?.concurrency ?? DEFAULT_CONCURRENCY;
  return mapWithConcurrency(texts, concurrency, (text) =>
    detectAiWithPangram(text, opts),
  );
}
