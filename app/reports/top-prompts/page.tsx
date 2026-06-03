import { ReportsSubnav } from "@/components/reports-subnav";
import { TopPromptsReportPanel } from "@/components/top-prompts-report-panel";
import { prisma } from "@/lib/prisma";
import { buildTopPromptsReport } from "@/lib/top-prompts-report";
import {
  buildEnvFilterOptionsFromRows,
  envFilterInList,
  getEnvFilterShortLabel,
  parseEnvFilter,
  serializeEnvQueryValue,
} from "@/lib/task-environment";
import {
  buildProjectFilterOptionsFromRows,
  getProjectFilterShortLabel,
  parseProjectFilter,
  projectFilterInList,
  serializeProjectQueryValue,
} from "@/lib/task-project";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function redirectWithParams(
  sp: Record<string, string | string[] | undefined>,
  overrides: Record<string, string | null>,
) {
  const p = new URLSearchParams();
  for (const [key, val] of Object.entries(sp)) {
    if (key in overrides) continue;
    if (typeof val === "string") p.set(key, val);
    else if (Array.isArray(val)) {
      for (const v of val) {
        if (typeof v === "string") p.append(key, v);
      }
    }
  }
  for (const [key, val] of Object.entries(overrides)) {
    if (val == null) p.delete(key);
    else p.set(key, val);
  }
  const qs = p.toString();
  redirect(qs ? `/reports/top-prompts?${qs}` : "/reports/top-prompts");
}

export default async function TopPromptsReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;

  const scopeRows = await prisma.prompt.findMany({
    select: { projectKey: true, envKey: true },
  });

  const projectFilterOptions = buildProjectFilterOptionsFromRows(scopeRows);
  const projectOptionsNoAll = projectFilterOptions.filter((p) => p !== "all");

  let projectFilter = parseProjectFilter(sp);
  if (
    projectFilter !== "all" &&
    !projectFilterInList(projectFilterOptions, projectFilter)
  ) {
    redirectWithParams(sp, { project: null, env: null });
  }

  if (projectFilter === "all") {
    const first = projectOptionsNoAll[0];
    if (first) {
      redirectWithParams(sp, {
        project: serializeProjectQueryValue(first),
        env: null,
      });
    }
  }

  let envFilterOptions = buildEnvFilterOptionsFromRows(scopeRows, projectFilter);
  const envOptionsNoAll = envFilterOptions.filter((e) => e !== "all");

  let envFilter = parseEnvFilter(sp);
  if (envFilter !== "all" && !envFilterInList(envFilterOptions, envFilter)) {
    redirectWithParams(sp, { env: null });
  }

  if (projectFilter !== "all" && envFilter === "all") {
    const firstEnv = envOptionsNoAll[0];
    if (firstEnv) {
      redirectWithParams(sp, { env: serializeEnvQueryValue(firstEnv) });
    }
  }

  const scopeReady = projectFilter !== "all" && envFilter !== "all";

  const report = await buildTopPromptsReport(prisma, {
    projectFilter,
    envFilter,
    projectLabel: getProjectFilterShortLabel(projectFilter),
    envLabel: getEnvFilterShortLabel(envFilter),
  });

  return (
    <>
      <ReportsSubnav active="top-prompts" />
      <TopPromptsReportPanel
        report={report}
        projectOptions={projectOptionsNoAll}
        envOptions={envOptionsNoAll}
        scopeReady={scopeReady}
      />
    </>
  );
}
