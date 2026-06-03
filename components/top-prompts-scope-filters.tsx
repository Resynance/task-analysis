"use client";

import { useRouter } from "next/navigation";
import {
  getEnvFilterShortLabel,
  parseEnvFilter,
  serializeEnvQueryValue,
  type EnvFilter,
} from "@/lib/task-environment";
import {
  getProjectFilterShortLabel,
  serializeProjectQueryValue,
  type ProjectFilter,
} from "@/lib/task-project";

const SELECT_CLASS =
  "rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-200";

export function TopPromptsScopeFilters(props: {
  projectFilter: ProjectFilter;
  projectOptions: ProjectFilter[];
  envFilter: EnvFilter;
  envOptions: EnvFilter[];
}) {
  const router = useRouter();

  function pushScope(nextProject: ProjectFilter, nextEnv: EnvFilter) {
    const params = new URLSearchParams();
    if (nextProject !== "all") {
      params.set("project", serializeProjectQueryValue(nextProject));
    }
    if (nextEnv !== "all") {
      params.set("env", serializeEnvQueryValue(nextEnv));
    }
    const qs = params.toString();
    router.push(qs ? `/reports/top-prompts?${qs}` : "/reports/top-prompts");
  }

  return (
    <div className="flex flex-wrap items-end gap-4">
      <label className="flex min-w-[12rem] flex-col gap-1.5">
        <span className="text-xs font-medium uppercase tracking-[0.16em] text-zinc-500">
          Project
        </span>
        <select
          className={SELECT_CLASS}
          value={serializeProjectQueryValue(props.projectFilter)}
          onChange={(e) => {
            const next = e.target.value as ProjectFilter;
            pushScope(next, props.envFilter);
          }}
        >
          {props.projectOptions.map((opt) => (
            <option key={serializeProjectQueryValue(opt)} value={serializeProjectQueryValue(opt)}>
              {getProjectFilterShortLabel(opt)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-[12rem] flex-col gap-1.5">
        <span className="text-xs font-medium uppercase tracking-[0.16em] text-zinc-500">
          Environment
        </span>
        <select
          className={SELECT_CLASS}
          value={serializeEnvQueryValue(props.envFilter)}
          onChange={(e) => {
            pushScope(
              props.projectFilter,
              parseEnvFilter({ env: e.target.value }),
            );
          }}
          disabled={props.envOptions.length === 0}
        >
          {props.envOptions.map((opt) => (
            <option key={serializeEnvQueryValue(opt)} value={serializeEnvQueryValue(opt)}>
              {getEnvFilterShortLabel(opt)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
