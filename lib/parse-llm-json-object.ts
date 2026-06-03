import { extractOuterJsonObject } from "@/lib/extract-outer-json-object";

function stripMarkdownJsonFence(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

function isTrailingJsonComma(json: string, commaIndex: number): boolean {
  for (let i = commaIndex + 1; i < json.length; i++) {
    const char = json[i]!;
    if (char === " " || char === "\n" || char === "\r" || char === "\t") continue;
    return char === "}" || char === "]";
  }
  return true;
}

function stripTrailingJsonCommas(json: string): string {
  let repaired = "";
  let inString = false;
  let isEscaped = false;

  for (let index = 0; index < json.length; index++) {
    const char = json[index]!;
    if (inString) {
      repaired += char;
      if (isEscaped) {
        isEscaped = false;
      } else if (char === "\\") {
        isEscaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      repaired += char;
      continue;
    }

    if (char === "," && isTrailingJsonComma(json, index)) {
      continue;
    }

    repaired += char;
  }

  return repaired;
}

/**
 * Parse a model reply that should be a single JSON object (markdown fences and leading prose ok).
 */
export function parseLlmJsonObject(raw: string): unknown {
  const cleaned = stripMarkdownJsonFence(raw);
  const json = extractOuterJsonObject(cleaned);
  try {
    return JSON.parse(json) as unknown;
  } catch (firstError) {
    try {
      return JSON.parse(stripTrailingJsonCommas(json)) as unknown;
    } catch {
      throw firstError;
    }
  }
}
