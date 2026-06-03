/** Resolve comparable prompt text from a stored Prompt row (body + import metadata fallbacks). */

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function firstNonEmptyString(...candidates: unknown[]): string {
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c.trim();
  }
  return "";
}

/**
 * Text used for similarity indexing. Prefers `body`, then nested import fields on `extra`
 * (including legacy rows that still carry `eval_task_versions.prompt`).
 */
export function extractPromptTextFromRow(row: {
  body: string;
  extra?: unknown;
}): string {
  const fromBody = row.body?.trim() ?? "";
  if (fromBody.length > 0) return fromBody;

  const extra = asRecord(row.extra);
  if (!extra) return "";

  const etv = asRecord(extra.eval_task_versions);
  const fromEtv = etv
    ? firstNonEmptyString(etv.prompt, etv.body, etv.text, etv.content)
    : "";
  if (fromEtv) return fromEtv;

  return firstNonEmptyString(
    extra.prompt,
    extra.body,
    extra.text,
    extra.instruction,
    extra.user_prompt,
  );
}
