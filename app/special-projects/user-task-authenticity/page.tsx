import Link from "next/link";
import { UserTaskAuthenticityReview } from "@/components/user-task-authenticity-review";
import { getChatModel } from "@/lib/llm";
import { resolveLlmConfig } from "@/lib/llm-config";
import { prisma } from "@/lib/prisma";
import {
  analyzeUserTaskAuthenticity,
  loadAuthenticityAuthorOptionsFromPrisma,
  parseUserTaskAuthenticityUserIds,
} from "@/lib/user-task-authenticity-analysis";
import { loadUserDisplayNames } from "@/lib/users-lookup";

export const dynamic = "force-dynamic";

export default async function UserTaskAuthenticityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const selectedUserIds = parseUserTaskAuthenticityUserIds(sp.users);
  const nameByUserId = loadUserDisplayNames();
  const userOptions = await loadAuthenticityAuthorOptionsFromPrisma(prisma, nameByUserId);
  const allowedUserIds = new Set(userOptions.map((option) => option.id));
  const initialSelectedUserIds = selectedUserIds.filter((id) => allowedUserIds.has(id));
  const analysis = await analyzeUserTaskAuthenticity(prisma, {
    runLlm: false,
    userIds: initialSelectedUserIds.length > 0 ? initialSelectedUserIds : undefined,
    authorCount: userOptions.length,
  });
  const defaultModel = getChatModel(await resolveLlmConfig(prisma));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-14">
      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          Special projects / User task authenticity
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          User task authenticity review
        </h1>
        <p className="mt-3 max-w-3xl text-zinc-400">
          Reviews imported task prompts from the prompt library for signals they may be
          AI-generated before submission. Filter by author to focus on specific users.
        </p>
        <p className="mt-3 text-sm">
          <Link
            href="/special-projects"
            className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
          >
            ← All special projects
          </Link>
        </p>
      </header>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Input</h2>
            <p className="mt-2 text-sm text-zinc-400">
              Loads every prompt in the app database (the same records shown in the{" "}
              <Link
                href="/"
                className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
              >
                prompt library
              </Link>
              ). Authors are matched from{" "}
              <code className="text-zinc-300">extra.created_by</code> on each imported task.
              Use the user filter below to narrow the review. Without a filter, the
              newest prompts are loaded first (capped for performance).
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3 text-sm">
            <p
              className={
                analysis.loadError
                  ? "text-amber-300"
                  : analysis.dataSource.loadedTaskCount > 0
                    ? "text-emerald-300"
                    : "text-amber-300"
              }
            >
              {analysis.loadError
                ? "Load failed"
                : analysis.dataSource.loadedTaskCount > 0
                  ? "Prompts loaded"
                  : "No prompts with text"}
            </p>
            <p className="mt-1 text-zinc-500">
              {analysis.dataSource.loadedTaskCount} task
              {analysis.dataSource.loadedTaskCount === 1 ? "" : "s"} ·{" "}
              {analysis.dataSource.authorCount} author
              {analysis.dataSource.authorCount === 1 ? "" : "s"}
            </p>
            <p className="mt-1 font-[family-name:var(--font-mono)] text-[11px] text-zinc-600">
              {analysis.dataSource.promptCount} in library
              {analysis.dataSource.truncated
                ? ` · showing newest ${analysis.dataSource.loadLimit}`
                : null}
              {analysis.dataSource.skippedEmptyBody > 0
                ? ` · ${analysis.dataSource.skippedEmptyBody} empty body skipped`
                : null}
            </p>
          </div>
        </div>
        {analysis.loadError ? (
          <p className="mt-4 rounded-xl border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-200">
            Failed to load prompts: {analysis.loadError}
          </p>
        ) : null}
      </section>

      <UserTaskAuthenticityReview
        key={initialSelectedUserIds.join(",") || "all-users"}
        initialAnalysis={analysis}
        defaultModels={[defaultModel, "", ""]}
        userOptions={userOptions}
        initialSelectedUserIds={initialSelectedUserIds}
      />
    </div>
  );
}
