import Link from "next/link";
import { DiscardedTaskWritersFetchProjectTasks } from "@/components/discarded-task-writers-fetch-project-tasks";
import { DiscardedTaskWritersPdfExport } from "@/components/discarded-task-writers-pdf-export";
import {
  DISCARDED_TASK_HIGH_REVISION_THRESHOLD,
  normalizeDiscardedTaskWritersReport,
  type DiscardedTaskSample,
  type DiscardedTaskWritersProjectAuthor,
  type DiscardedTaskWritersReport,
} from "@/lib/discarded-task-writers-types";
import { encodeUserKeyForPath } from "@/lib/users-directory-keys";
import type { ProjectFilter } from "@/lib/task-project";
import {
  getProjectFilterShortLabel,
  serializeProjectQueryValue,
} from "@/lib/task-project";

function formatWindowRange(startIso: string, endIso: string): string {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  return `${fmt(startIso)} – ${fmt(endIso)}`;
}

function userProfileHref(authorKey: string, email: string | null): string | null {
  if (authorKey.includes("@")) {
    return `/users/${encodeUserKeyForPath(`email:${authorKey}`)}`;
  }
  if (authorKey) {
    return `/users/${encodeUserKeyForPath(`id:${authorKey}`)}`;
  }
  if (email) {
    return `/users/${encodeUserKeyForPath(`email:${email}`)}`;
  }
  return null;
}

function WriterTaskTable({ tasks }: { tasks: DiscardedTaskSample[] }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-zinc-800 text-zinc-500">
            <th className="px-2 py-2 font-medium">Task</th>
            <th className="px-2 py-2 font-medium">Status</th>
            <th className="px-2 py-2 font-medium">Environment</th>
            <th className="px-2 py-2 font-medium">Revisions</th>
            <th className="px-2 py-2 font-medium">Created</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.promptId} className="border-b border-zinc-800/60">
              <td className="px-2 py-2 font-mono text-zinc-300">
                {task.sourceKey ?? task.promptId}
              </td>
              <td className="px-2 py-2 text-zinc-400">{task.lifecycleLabel}</td>
              <td className="px-2 py-2 text-zinc-400">{task.envLabel}</td>
              <td className="px-2 py-2">
                {task.revisionCount != null ? (
                  <span
                    className={
                      task.highRevision
                        ? "rounded-full border border-amber-800/70 bg-amber-950/40 px-2 py-0.5 font-mono text-amber-200/90"
                        : "font-mono text-zinc-400"
                    }
                  >
                    {task.revisionCount}
                    {task.highRevision ? " · >2" : ""}
                  </span>
                ) : (
                  <span className="text-zinc-600">—</span>
                )}
              </td>
              <td className="px-2 py-2 text-zinc-500">
                {new Date(task.createdAtIso).toLocaleString("en-US", {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WriterCategorySection(props: {
  title: string;
  description: string;
  emptyMessage: string;
  writers: Array<{
    authorKey: string;
    displayName: string;
    email: string | null;
    countLabel: string;
    countClassName: string;
    tasks: DiscardedTaskSample[];
  }>;
}) {
  const { title, description, emptyMessage, writers } = props;

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-zinc-100">
          {title}
        </h2>
        <p className="mt-2 text-sm text-zinc-500">{description}</p>
      </div>

      {writers.length === 0 ? (
        <p className="text-sm text-zinc-500">{emptyMessage}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {writers.map((writer) => {
            const profileHref = userProfileHref(writer.authorKey, writer.email);
            return (
              <li
                key={writer.authorKey}
                className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div>
                    {profileHref ? (
                      <Link
                        href={profileHref}
                        className="font-[family-name:var(--font-display)] text-lg font-semibold text-zinc-100 transition hover:text-amber-200/90"
                      >
                        {writer.displayName}
                      </Link>
                    ) : (
                      <h3 className="font-[family-name:var(--font-display)] text-lg font-semibold text-zinc-100">
                        {writer.displayName}
                      </h3>
                    )}
                    {writer.email ? (
                      <p className="mt-1 text-xs text-zinc-500">{writer.email}</p>
                    ) : null}
                  </div>
                  <p className={`text-right text-sm font-mono ${writer.countClassName}`}>
                    {writer.countLabel}
                  </p>
                </div>
                <WriterTaskTable tasks={writer.tasks} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DiscardedTaskWritersPanel(props: {
  report: DiscardedTaskWritersReport;
  projectOptions: ProjectFilter[];
  selectedProject: ProjectFilter;
  projectAuthors: DiscardedTaskWritersProjectAuthor[];
}) {
  const { projectOptions, selectedProject, projectAuthors } = props;
  const report = normalizeDiscardedTaskWritersReport(props.report);

  const aliasNote =
    report.projectFilter === "long-horizon" ||
    report.projectFilter === "finance_long_horizon" ? (
      <>
        {" "}
        (includes <span className="text-zinc-300">long-horizon</span> and{" "}
        <span className="text-zinc-300">finance_long_horizon</span> imports)
      </>
    ) : null;

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <form method="get" className="flex flex-wrap items-end gap-4">
          <label className="flex min-w-[14rem] flex-1 flex-col gap-1.5 text-sm text-zinc-400">
            <span>Project</span>
            <select
              name="project"
              defaultValue={serializeProjectQueryValue(selectedProject)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 outline-none focus:border-amber-700/80"
            >
              {projectOptions
                .filter((option) => option !== "all")
                .map((option) => (
                  <option key={option} value={serializeProjectQueryValue(option)}>
                    {getProjectFilterShortLabel(option)}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="submit"
            className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500"
          >
            Update report
          </button>
        </form>
        <p className="mt-4 text-sm text-zinc-500">
          Two writer lists for tasks created in the past{" "}
          <span className="text-zinc-300">{report.windowDays}</span> days in any environment for{" "}
          <span className="text-zinc-300">{report.projectLabel}</span>
          {aliasNote}: multiple <span className="text-zinc-300">discarded</span> tasks, and tasks
          with more than{" "}
          <span className="text-zinc-300">{DISCARDED_TASK_HIGH_REVISION_THRESHOLD}</span> revisions in
          any lifecycle status.
        </p>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">Window</dt>
            <dd className="mt-1 text-zinc-300">
              {formatWindowRange(report.windowStartIso, report.windowEndIso)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              Discarded tasks (window)
            </dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {report.totalDiscardedTasksInWindow.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              Writers (≥{report.minDiscardedCount} discarded)
            </dt>
            <dd className="mt-1 font-mono text-zinc-200">
              {report.discardedWritersMatchingThreshold.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              High-revision tasks (window)
            </dt>
            <dd className="mt-1 font-mono text-amber-200/90">
              {report.totalHighRevisionTasksInWindow.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-zinc-600">
              Writers (&gt;{DISCARDED_TASK_HIGH_REVISION_THRESHOLD} revisions)
            </dt>
            <dd className="mt-1 font-mono text-amber-200/90">
              {report.highRevisionWritersCount.toLocaleString()}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <DiscardedTaskWritersPdfExport report={report} />
          <DiscardedTaskWritersFetchProjectTasks
            projectFilter={selectedProject}
            authors={projectAuthors}
          />
        </div>
      </section>

      <WriterCategorySection
        title="Multiple discarded tasks"
        description={`Writers with at least ${report.minDiscardedCount} tasks in discarded lifecycle during the window.`}
        emptyMessage="No writers matched the discarded-task threshold for this project and window."
        writers={report.discardedWriters.map((writer) => ({
          authorKey: writer.authorKey,
          displayName: writer.displayName,
          email: writer.email,
          countLabel: `${writer.discardedCount} discarded`,
          countClassName: "text-rose-300/90",
          tasks: writer.tasks,
        }))}
      />

      <WriterCategorySection
        title="High-revision tasks"
        description={`Writers with at least one task with more than ${DISCARDED_TASK_HIGH_REVISION_THRESHOLD} revisions in any lifecycle status during the window.`}
        emptyMessage="No writers had high-revision tasks in this project and window."
        writers={report.highRevisionWriters.map((writer) => ({
          authorKey: writer.authorKey,
          displayName: writer.displayName,
          email: writer.email,
          countLabel: `${writer.highRevisionCount} high revision${writer.highRevisionCount === 1 ? "" : "s"}`,
          countClassName: "text-amber-300/90",
          tasks: writer.tasks,
        }))}
      />
    </div>
  );
}
