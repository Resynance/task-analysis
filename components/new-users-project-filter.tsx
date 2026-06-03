"use client";

import { useRouter } from "next/navigation";
import type { RecentOnboardsProjectOption } from "@/lib/recent-onboards-analysis";
import {
  serializeProjectQueryValue,
  UNASSIGNED_PROJECT_QUERY,
  type ProjectFilter,
} from "@/lib/task-project";

const SELECT_CLASS =
  "rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-200";

function optionValueForFilter(filter: ProjectFilter): string {
  if (filter === "all") return "all";
  if (filter === UNASSIGNED_PROJECT_QUERY) return "unassigned";
  return filter;
}

function filterFromOptionValue(value: string): ProjectFilter {
  if (value === "all") return "all";
  if (value === "unassigned") return UNASSIGNED_PROJECT_QUERY;
  return value;
}

export function NewUsersProjectFilter(props: {
  projectFilter: ProjectFilter;
  projectOptions: RecentOnboardsProjectOption[];
  /** Report path for project scope navigation (default: new-users report). */
  basePath?: string;
}) {
  const router = useRouter();
  const basePath = props.basePath ?? "/reports/new-users";
  const currentValue = optionValueForFilter(props.projectFilter);

  function onChange(nextRaw: string) {
    const params = new URLSearchParams(window.location.search);
    const next = filterFromOptionValue(nextRaw);
    if (next === "all") {
      params.delete("project");
    } else {
      params.set("project", serializeProjectQueryValue(next));
    }
    const qs = params.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  if (props.projectOptions.length === 0) {
    return (
      <p className="text-sm text-zinc-500">No imported tasks in this cohort yet.</p>
    );
  }

  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium uppercase tracking-[0.16em] text-zinc-500">
        Project
      </span>
      <select
        className={SELECT_CLASS}
        value={currentValue}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="all">All projects</option>
        {props.projectOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label} ({opt.count} tasks)
          </option>
        ))}
      </select>
    </label>
  );
}
