/** Effective project/env for filtering when column values are missing but import metadata has them. */

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

type RowWithScope = {
  projectKey?: string | null;
  envKey?: string | null;
  extra?: unknown;
};

export function getEffectiveProjectKey(row: RowWithScope): string {
  const direct = row.projectKey?.trim();
  if (direct) return direct.toLowerCase();

  const extra = asRecord(row.extra);
  const fromExtra = extra?.import_project_key;
  if (typeof fromExtra === "string" && fromExtra.trim()) {
    return fromExtra.trim().toLowerCase();
  }

  return "";
}

export function getEffectiveEnvKey(row: RowWithScope): string | null {
  const direct = row.envKey?.trim();
  if (direct) return direct;

  const extra = asRecord(row.extra);
  const fromExtra = extra?.env_key;
  if (typeof fromExtra === "string" && fromExtra.trim()) {
    return fromExtra.trim();
  }

  const etv = asRecord(extra?.eval_task_versions);
  const fromEtv = etv?.env_key;
  if (typeof fromEtv === "string" && fromEtv.trim()) return fromEtv.trim();

  return null;
}

export type PromptScopeRow = RowWithScope & {
  effectiveProjectKey: string;
  effectiveEnvKey: string | null;
};

export function enrichPromptScopeRow<T extends RowWithScope>(row: T): T & PromptScopeRow {
  return {
    ...row,
    effectiveProjectKey: getEffectiveProjectKey(row),
    effectiveEnvKey: getEffectiveEnvKey(row),
  };
}

export function enrichPromptScopeRows<T extends RowWithScope>(rows: T[]): Array<T & PromptScopeRow> {
  return rows.map(enrichPromptScopeRow);
}
