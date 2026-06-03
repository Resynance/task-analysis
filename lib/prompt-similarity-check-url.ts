import type { EnvFilter } from "@/lib/task-environment";
import { serializeEnvQueryValue } from "@/lib/task-environment";
import type { ProjectFilter } from "@/lib/task-project";
import { serializeProjectQueryValue } from "@/lib/task-project";

export type PromptSimilarityScope = "environment" | "user";

export function similarityCheckQueryString(opts: {
  project: ProjectFilter;
  env: EnvFilter;
  scope: PromptSimilarityScope;
  minPercent: number;
  includeTryouts?: boolean;
}): string {
  const params = new URLSearchParams();
  params.set("project", serializeProjectQueryValue(opts.project));
  params.set("env", serializeEnvQueryValue(opts.env));
  params.set("scope", opts.scope);
  params.set("min", String(opts.minPercent));
  if (opts.includeTryouts) {
    params.set("includeTryouts", "1");
  }
  return params.toString();
}

function similarityCheckProjectReportQuery(opts: {
  project: ProjectFilter;
  scope: PromptSimilarityScope;
  minPercent: number;
  includeTryouts?: boolean;
  autoprint?: boolean;
}): string {
  const params = new URLSearchParams();
  params.set("project", serializeProjectQueryValue(opts.project));
  params.set("scope", opts.scope);
  params.set("min", String(opts.minPercent));
  if (opts.includeTryouts) {
    params.set("includeTryouts", "1");
  }
  if (opts.autoprint) {
    params.set("autoprint", "1");
  }
  return params.toString();
}

/** In-app preview (dark UI, optional browser print). */
export function similarityCheckProjectReportHref(opts: {
  project: ProjectFilter;
  scope: PromptSimilarityScope;
  minPercent: number;
  includeTryouts?: boolean;
  autoprint?: boolean;
}): string {
  return `/special-projects/similarity-check/report?${similarityCheckProjectReportQuery(opts)}`;
}

/** Standalone print HTML — use for Save as PDF (no app chrome). */
export function similarityCheckProjectReportPrintHref(opts: {
  project: ProjectFilter;
  scope: PromptSimilarityScope;
  minPercent: number;
  includeTryouts?: boolean;
  autoprint?: boolean;
}): string {
  return `/api/special-projects/similarity-check/report?${similarityCheckProjectReportQuery(opts)}`;
}
