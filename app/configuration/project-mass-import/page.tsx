"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  PROJECT_MASS_IMPORT_WINDOW_DAYS,
  type ProjectMassImportWindowDays,
} from "@/lib/configuration-project-mass-import-options";

type ImportResponse = {
  message?: string;
  error?: string;
  projectLabel?: string;
  windowDays?: number;
  createdSinceIso?: string;
  disk?: {
    prompts?: { synced: number; message: string } | null;
    feedback?: { synced: number; message: string } | null;
    errors?: string[];
  };
  fleet?: {
    authors?: Array<{ userId: string; displayName: string | null }>;
    tasks?: { totalSynced: number; usersProcessed: number; message: string } | null;
    feedback?: { totalSynced: number; usersProcessed: number; message: string } | null;
    errors?: string[];
  } | null;
  userStories?: {
    scanned: number;
    updated: number;
    fromScenarios: number;
    fromFleet: number;
    alreadyPresent: number;
    message: string;
  };
};

export default function ProjectMassImportPage() {
  const [projects, setProjects] = useState<string[]>([]);
  const [project, setProject] = useState("");
  const [windowDays, setWindowDays] = useState<ProjectMassImportWindowDays>(14);
  const [includeDisk, setIncludeDisk] = useState(true);
  const [includeFleet, setIncludeFleet] = useState(true);
  const [includeNonProduction, setIncludeNonProduction] = useState(true);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadProjects(): Promise<void> {
      setLoadingProjects(true);
      try {
        const res = await fetch("/api/configuration/project-mass-import");
        const data = (await res.json()) as { projects?: string[]; error?: string };
        if (!res.ok) {
          if (!cancelled) {
            setError(typeof data.error === "string" ? data.error : "Failed to load projects");
          }
          return;
        }
        const next = Array.isArray(data.projects) ? data.projects : [];
        if (!cancelled) {
          setProjects(next);
          setProject((current) => current || next[0] || "");
        }
      } catch {
        if (!cancelled) setError("Failed to load projects");
      } finally {
        if (!cancelled) setLoadingProjects(false);
      }
    }
    void loadProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleImport(): Promise<void> {
    setRunning(true);
    setError(null);
    setNotice(null);
    setResult(null);

    try {
      const res = await fetch("/api/configuration/project-mass-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project,
          includeDisk,
          includeFleet,
          includeNonProduction,
          windowDays,
        }),
      });
      const data = (await res.json()) as ImportResponse;
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Import failed");
        return;
      }
      setResult(data);
      setNotice(typeof data.message === "string" ? data.message : "Import completed.");
    } catch {
      setError("Request failed");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-14">
      <div>
        <Link
          href="/configuration"
          className="text-sm text-zinc-500 transition hover:text-amber-200/90"
        >
          ← Back to configuration
        </Link>
      </div>

      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          Configuration / Data
        </p>
        <h1 className="font-[family-name:var(--font-display)] text-4xl font-semibold tracking-tight text-zinc-50">
          Project mass import
        </h1>
        <p className="mt-3 text-zinc-400">
          Import tasks, user stories, and QA feedback for one prompt project within a rolling date
          window. Disk import reads that project&apos;s prompt exports and every{" "}
          <code>feedback/&lt;project&gt;/&lt;env&gt;.csv</code> file. Fleet import pulls missing
          tasks and feedback across all environments. User stories are stored on each task from
          Fleet scenario data, CSV/JSON exports, <code>scenarios/&lt;env&gt;.json</code>, or a
          Fleet backfill for any tasks still missing stories.
        </p>
      </header>

      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-6">
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm text-zinc-400">
            <span>Project</span>
            <select
              value={project}
              onChange={(event) => setProject(event.target.value)}
              disabled={loadingProjects || projects.length === 0}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 outline-none focus:border-amber-700/80 disabled:opacity-50"
            >
              {projects.length === 0 ? (
                <option value="">
                  {loadingProjects ? "Loading projects…" : "No projects found"}
                </option>
              ) : (
                projects.map((slug) => (
                  <option key={slug} value={slug}>
                    {slug}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm text-zinc-400">
            <span>Date window</span>
            <select
              value={windowDays}
              onChange={(event) =>
                setWindowDays(Number(event.target.value) as ProjectMassImportWindowDays)
              }
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 outline-none focus:border-amber-700/80"
            >
              {PROJECT_MASS_IMPORT_WINDOW_DAYS.map((days) => (
                <option key={days} value={days}>
                  Past {days} days
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={includeDisk}
              onChange={(event) => setIncludeDisk(event.target.checked)}
            />
            Import from disk (prompts + all feedback CSVs for this project)
          </label>

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={includeFleet}
              onChange={(event) => setIncludeFleet(event.target.checked)}
            />
            Import from Fleet (requires active Fleet session)
          </label>

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={includeNonProduction}
              disabled={!includeFleet}
              onChange={(event) => setIncludeNonProduction(event.target.checked)}
            />
            Include non-production Fleet tasks
          </label>
        </div>

        <button
          type="button"
          onClick={handleImport}
          disabled={running || (!includeDisk && !includeFleet) || !project}
          className="mt-6 rounded-full border border-sky-800/60 bg-sky-950/30 px-5 py-2.5 text-sm font-medium text-sky-200/90 transition hover:border-sky-600/70 hover:bg-sky-900/40 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {running ? "Importing…" : "Run project import"}
        </button>

        <p className="mt-3 text-xs text-zinc-500">
          Fleet import discovers authors from tasks in the selected project within the date window.
          Run a disk import first, or ingest a few recent tasks manually, if Fleet author discovery
          returns zero users. Use <code>npm run fleet:login</code> when Fleet import is enabled.
        </p>

        {notice ? (
          <p
            className="mt-4 rounded-lg border border-emerald-900/50 bg-emerald-950/20 px-3 py-2 text-sm text-emerald-200/90"
            role="status"
          >
            {notice}
          </p>
        ) : null}
        {error ? (
          <p
            className="mt-4 rounded-lg border border-rose-900/60 bg-rose-950/20 px-3 py-2 text-sm text-rose-200/90"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        {result ? (
          <div className="mt-6 space-y-3 text-sm text-zinc-300">
            {result.disk?.prompts ? (
              <p>
                <span className="text-zinc-500">Disk prompts:</span> {result.disk.prompts.message}
              </p>
            ) : null}
            {result.disk?.feedback ? (
              <p>
                <span className="text-zinc-500">Disk feedback:</span> {result.disk.feedback.message}
              </p>
            ) : null}
            {result.fleet?.authors && result.fleet.authors.length > 0 ? (
              <p>
                <span className="text-zinc-500">Fleet authors:</span> {result.fleet.authors.length}
              </p>
            ) : null}
            {result.fleet?.tasks ? (
              <p>
                <span className="text-zinc-500">Fleet tasks:</span> {result.fleet.tasks.message}
              </p>
            ) : null}
            {result.fleet?.feedback ? (
              <p>
                <span className="text-zinc-500">Fleet feedback:</span> {result.fleet.feedback.message}
              </p>
            ) : null}
            {result.userStories ? (
              <p>
                <span className="text-zinc-500">User stories:</span> {result.userStories.message}
              </p>
            ) : null}
            {[...(result.disk?.errors ?? []), ...(result.fleet?.errors ?? [])].map((warning) => (
              <p key={warning} className="text-amber-200/90">
                {warning}
              </p>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
