/** HTTP headers (including Authorization) must be ByteStrings — ASCII only. */
const ASCII_PRINTABLE = /^[\x20-\x7E]+$/;

export function assertAsciiHttpHeaderValue(label: string, value: string): void {
  if (!ASCII_PRINTABLE.test(value)) {
    throw new Error(
      `${label} is invalid: it must be plain ASCII (letters, numbers, and common symbols only). If you pasted an error log or stack trace into the API key field, clear it in Configuration → LLM target and enter only your real key.`,
    );
  }
}

export function normalizeApiKeyInput(value: string): string {
  return value.trim();
}

export function isPlausibleOpenRouterApiKey(value: string): boolean {
  const key = normalizeApiKeyInput(value);
  if (key.length < 20 || key.length > 200) return false;
  if (!ASCII_PRINTABLE.test(key)) return false;
  if (/\s/.test(key)) return false;
  return /^sk-or-v1-[A-Za-z0-9_-]+$/.test(key) || /^sk-[A-Za-z0-9_-]+$/.test(key);
}

export function validateOpenRouterApiKeyForUse(key: string): void {
  const normalized = normalizeApiKeyInput(key);
  assertAsciiHttpHeaderValue("OpenRouter API key", normalized);
  if (!isPlausibleOpenRouterApiKey(normalized)) {
    throw new Error(
      "Stored OpenRouter API key does not look valid. Open Configuration → LLM target, remove the stored key, and paste only your sk-or-… key (not an error message).",
    );
  }
}

export function validateRemoteApiKeyForUse(key: string): void {
  const normalized = normalizeApiKeyInput(key);
  assertAsciiHttpHeaderValue("API key", normalized);
  if (normalized.length < 8 || normalized.length > 512) {
    throw new Error(
      "Stored remote API key does not look valid. Re-enter it in Configuration → LLM target.",
    );
  }
}
