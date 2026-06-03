import type { EnvFilter } from "@/lib/task-environment";
import { envMatchesFilter } from "@/lib/task-environment";
import type { ProjectFilter } from "@/lib/task-project";
import { projectMatchesFilter } from "@/lib/task-project";
import type { PromptScopeRow } from "@/lib/prompt-scope-fields";

type ScopedRow = PromptScopeRow;

export function filterRowsByEffectiveProject<T extends ScopedRow>(
  rows: T[],
  filter: ProjectFilter,
): T[] {
  if (filter === "all") return rows;
  return rows.filter((r) =>
    projectMatchesFilter({ projectKey: r.effectiveProjectKey }, filter),
  );
}

export function filterRowsByEffectiveEnv<T extends ScopedRow>(
  rows: T[],
  filter: EnvFilter,
): T[] {
  if (filter === "all") return rows;
  return rows.filter((r) => envMatchesFilter(r.effectiveEnvKey, filter));
}
