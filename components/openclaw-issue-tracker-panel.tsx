"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type {
  OpenclawIssueStatus,
  OpenclawIssueTrackerRunReport,
  OpenclawTrackedIssue,
} from "@/lib/openclaw-issue-tracker-types";
import type { OpenclawIssueTrackerStreamEvent } from "@/lib/openclaw-issue-tracker-stream";
import {
  openclawIssuesToCsv,
  openclawIssueTrackerExportFilename,
} from "@/lib/openclaw-issue-tracker-csv";

const ISSUE_STATUSES: OpenclawIssueStatus[] = [
  "open",
  "in_progress",
  "resolved",
  "wont_fix",
  "duplicate",
];

type RunProgress = {
  completed: number;
  total: number;
  label: string;
};

type IssueDraft = {
  title: string;
  description: string;
  status: OpenclawIssueStatus;
  notes: string;
  reportedBy: string;
};

const emptyDraft = (): IssueDraft => ({
  title: "",
  description: "",
  status: "open",
  notes: "",
  reportedBy: "",
});

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

function statusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

function statusClass(status: string): string {
  switch (status) {
    case "open":
      return "border-amber-800/70 bg-amber-950/40 text-amber-100/95";
    case "in_progress":
      return "border-sky-800/70 bg-sky-950/40 text-sky-100/95";
    case "resolved":
      return "border-emerald-800/70 bg-emerald-950/40 text-emerald-100/95";
    case "wont_fix":
    case "duplicate":
      return "border-zinc-700 bg-zinc-900/60 text-zinc-400";
    default:
      return "border-zinc-700 bg-zinc-900/60 text-zinc-300";
  }
}

function IssueForm(props: {
  draft: IssueDraft;
  onChange: (draft: IssueDraft) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
  pending: boolean;
}) {
  const { draft, onChange, onSubmit, onCancel, submitLabel, pending } = props;
  return (
    <div className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
      <label className="grid gap-1 text-sm">
        <span className="text-zinc-500">Title</span>
        <input
          value={draft.title}
          onChange={(e) => onChange({ ...draft, title: e.target.value })}
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
          maxLength={200}
        />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-zinc-500">Description</span>
        <textarea
          value={draft.description}
          onChange={(e) => onChange({ ...draft, description: e.target.value })}
          rows={3}
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
          maxLength={2000}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-500">Status</span>
          <select
            value={draft.status}
            onChange={(e) =>
              onChange({ ...draft, status: e.target.value as OpenclawIssueStatus })
            }
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
          >
            {ISSUE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-500">Reported by (optional)</span>
          <input
            value={draft.reportedBy}
            onChange={(e) => onChange({ ...draft, reportedBy: e.target.value })}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
            maxLength={120}
          />
        </label>
      </div>
      <label className="grid gap-1 text-sm">
        <span className="text-zinc-500">Notes (optional)</span>
        <textarea
          value={draft.notes}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })}
          rows={2}
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
          maxLength={1000}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={pending}
          className="rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2 text-sm font-medium text-amber-100/95 transition hover:bg-amber-950/55 disabled:opacity-50"
        >
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 py-2 text-sm text-zinc-300"
          >
            Cancel
          </button>
        ) : null}
      </div>
    </div>
  );
}

function IssueTable(props: {
  issues: OpenclawTrackedIssue[];
  editingId: string | null;
  editDraft: IssueDraft;
  onEditDraftChange: (draft: IssueDraft) => void;
  onStartEdit: (issue: OpenclawTrackedIssue) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  manualPending: boolean;
}) {
  const sorted = [...props.issues].sort((a, b) => {
    const statusOrder = (s: string) => {
      if (s === "open") return 0;
      if (s === "in_progress") return 1;
      if (s === "resolved") return 2;
      return 3;
    };
    const diff = statusOrder(a.status) - statusOrder(b.status);
    if (diff !== 0) return diff;
    return a.title.localeCompare(b.title);
  });

  if (sorted.length === 0) {
    return (
      <p className="text-sm text-zinc-500">
        No issues yet. Add one manually or run the Slack tracker.
      </p>
    );
  }

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-zinc-800 text-left text-xs uppercase tracking-wider text-zinc-600">
          <th className="pb-3 pr-4 font-medium">Status</th>
          <th className="pb-3 pr-4 font-medium">Issue</th>
          <th className="pb-3 pr-4 font-medium">Reported</th>
          <th className="pb-3 pr-4 font-medium">Updated</th>
          <th className="pb-3 font-medium" />
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-800/80">
        {sorted.map((issue) => (
          <tr key={issue.id} className="align-top">
            {props.editingId === issue.id ? (
              <td colSpan={5} className="py-4">
                <IssueForm
                  draft={props.editDraft}
                  onChange={props.onEditDraftChange}
                  onSubmit={props.onSaveEdit}
                  onCancel={props.onCancelEdit}
                  submitLabel="Save changes"
                  pending={props.manualPending}
                />
              </td>
            ) : (
              <>
                <td className="py-4 pr-4">
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass(issue.status)}`}
                  >
                    {statusLabel(issue.status)}
                  </span>
                  {issue.statusLocked ? (
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-zinc-600">
                      Manual status
                    </p>
                  ) : null}
                </td>
                <td className="py-4 pr-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-zinc-100">{issue.title}</p>
                    {issue.manualOrigin ? (
                      <span className="rounded-full border border-violet-800/60 bg-violet-950/30 px-2 py-0.5 text-[10px] uppercase tracking-wider text-violet-200/90">
                        Manual
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-zinc-400">{issue.description}</p>
                  {issue.reportedBy ? (
                    <p className="mt-1 text-xs text-zinc-600">
                      Reported by {issue.reportedBy}
                    </p>
                  ) : null}
                  {issue.notes ? (
                    <p className="mt-2 text-xs text-zinc-500">{issue.notes}</p>
                  ) : null}
                  <p className="mt-1 font-mono text-[10px] text-zinc-700">{issue.id}</p>
                </td>
                <td className="py-4 pr-4 whitespace-nowrap text-zinc-500">
                  {formatWhen(issue.reportedAtIso)}
                </td>
                <td className="py-4 pr-4 whitespace-nowrap text-zinc-500">
                  {formatWhen(issue.lastUpdatedAtIso)}
                </td>
                <td className="py-4">
                  <button
                    type="button"
                    onClick={() => props.onStartEdit(issue)}
                    disabled={props.manualPending}
                    className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-zinc-600 disabled:opacity-50"
                  >
                    Edit
                  </button>
                </td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function OpenclawIssueTrackerPanel(props: {
  initialReport: OpenclawIssueTrackerRunReport | null;
  initialRunId: string | null;
  initialRunAtIso: string | null;
  archivePathDisplay: string;
}) {
  const { initialReport, initialRunId, initialRunAtIso, archivePathDisplay } = props;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [manualPending, setManualPending] = useState(false);
  const [progress, setProgress] = useState<RunProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetchFromSlack, setFetchFromSlack] = useState(true);
  const [forceFullRefresh, setForceFullRefresh] = useState(false);
  const [includeChannelUsers, setIncludeChannelUsers] = useState(false);
  const [liveReport, setLiveReport] = useState<OpenclawIssueTrackerRunReport | null>(
    null,
  );
  const [showAddForm, setShowAddForm] = useState(false);
  const [addDraft, setAddDraft] = useState<IssueDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<IssueDraft>(emptyDraft);
  const abortRef = useRef<AbortController | null>(null);

  const report = liveReport ?? initialReport;

  function issueToDraft(issue: OpenclawTrackedIssue): IssueDraft {
    return {
      title: issue.title,
      description: issue.description,
      status: issue.status,
      notes: issue.notes ?? "",
      reportedBy: issue.reportedBy ?? "",
    };
  }

  function applyStreamEvent(event: OpenclawIssueTrackerStreamEvent) {
    switch (event.type) {
      case "start":
        setProgress({
          completed: 0,
          total: event.total,
          label: event.fetchingFromSlack
            ? event.isFirstRun
              ? "Fetching full Slack history…"
              : "Fetching new Slack messages…"
            : "Starting analysis…",
        });
        break;
      case "progress":
        setProgress({
          completed: event.completed,
          total: event.total,
          label: event.label,
        });
        break;
      case "complete":
        setLiveReport(event.report);
        break;
      case "error":
        setError(event.message);
        break;
      case "keepalive":
        break;
    }
  }

  function stopRun() {
    abortRef.current?.abort();
  }

  async function runTracker() {
    setPending(true);
    setError(null);
    setProgress(null);
    setLiveReport(null);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const res = await fetch("/api/special-projects/openclaw/issue-tracker/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fetchFromSlack, forceFullRefresh, includeChannelUsers }),
        signal: ac.signal,
      });

      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        throw new Error(body.error ?? "Run failed.");
      }

      if (!res.body) throw new Error("Empty response body.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const event = JSON.parse(trimmed) as OpenclawIssueTrackerStreamEvent;
          applyStreamEvent(event);
        }
      }

      router.refresh();
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Run failed.");
    } finally {
      setPending(false);
      setProgress(null);
      abortRef.current = null;
    }
  }

  async function saveNewIssue() {
    setManualPending(true);
    setError(null);
    try {
      const res = await fetch("/api/special-projects/openclaw/issue-tracker/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: addDraft.title,
          description: addDraft.description,
          status: addDraft.status,
          notes: addDraft.notes.trim() || null,
          reportedBy: addDraft.reportedBy.trim() || null,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        report?: OpenclawIssueTrackerRunReport;
      };
      if (!res.ok) throw new Error(body.error ?? "Failed to add issue.");
      if (body.report) setLiveReport(body.report);
      setAddDraft(emptyDraft());
      setShowAddForm(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add issue.");
    } finally {
      setManualPending(false);
    }
  }

  async function saveEditedIssue() {
    if (!editingId) return;
    setManualPending(true);
    setError(null);
    try {
      const res = await fetch("/api/special-projects/openclaw/issue-tracker/issues", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          title: editDraft.title,
          description: editDraft.description,
          status: editDraft.status,
          notes: editDraft.notes.trim() || null,
          reportedBy: editDraft.reportedBy.trim() || null,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        report?: OpenclawIssueTrackerRunReport;
      };
      if (!res.ok) throw new Error(body.error ?? "Failed to update issue.");
      if (body.report) setLiveReport(body.report);
      setEditingId(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update issue.");
    } finally {
      setManualPending(false);
    }
  }

  const openCount = report?.issues.filter((i) => i.status === "open").length ?? 0;
  const inProgressCount =
    report?.issues.filter((i) => i.status === "in_progress").length ?? 0;
  const resolvedCount =
    report?.issues.filter((i) => i.status === "resolved").length ?? 0;

  function downloadCsv() {
    if (!report || report.issues.length === 0) return;
    const csv = openclawIssuesToCsv(report.issues);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = openclawIssueTrackerExportFilename();
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5">
        <p className="text-sm text-zinc-400">
          Pulls message text from{" "}
          <code className="text-zinc-500">#openclaw-task-writing-sprint</code> via
          slackdump (no attachments). The first run archives full channel history and
          extracts issues; later runs resume the archive and analyze only messages since
          the previous run, merging updates into the issue list. Manual status edits and
          manually added issues are preserved across Slack runs.
        </p>
        <p className="mt-2 text-xs text-zinc-600">
          Archive: <code className="text-zinc-500">{archivePathDisplay}</code>
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-zinc-400">
            <input
              type="checkbox"
              checked={fetchFromSlack}
              onChange={(e) => setFetchFromSlack(e.target.checked)}
              disabled={pending}
              className="rounded border-zinc-600 bg-zinc-900"
            />
            Refresh from Slack first
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-400">
            <input
              type="checkbox"
              checked={forceFullRefresh}
              onChange={(e) => setForceFullRefresh(e.target.checked)}
              disabled={pending || !fetchFromSlack}
              className="rounded border-zinc-600 bg-zinc-900"
            />
            Force full re-archive
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-400">
            <input
              type="checkbox"
              checked={includeChannelUsers}
              onChange={(e) => setIncludeChannelUsers(e.target.checked)}
              disabled={pending || !fetchFromSlack}
              className="rounded border-zinc-600 bg-zinc-900"
            />
            Fetch channel user profiles
          </label>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void runTracker()}
            disabled={pending || manualPending}
            className="rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2 text-sm font-medium text-amber-100/95 transition hover:bg-amber-950/55 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Running…" : "Run issue tracker"}
          </button>
          {pending ? (
            <button
              type="button"
              onClick={stopRun}
              className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-600"
            >
              Stop
            </button>
          ) : null}
        </div>

        {progress ? (
          <p className="mt-4 text-sm text-zinc-500">
            {progress.label}
            {progress.total > 0
              ? ` (${progress.completed}/${progress.total})`
              : null}
          </p>
        ) : null}

        {error ? (
          <p className="mt-4 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-200/95">
            {error}
          </p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-zinc-100">Issues</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadCsv}
              disabled={!report || report.issues.length === 0 || pending || manualPending}
              className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 py-2 text-sm text-zinc-200 transition hover:border-zinc-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddForm((v) => !v);
                setEditingId(null);
              }}
              disabled={pending || manualPending}
              className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 py-2 text-sm text-zinc-200 transition hover:border-zinc-600 disabled:opacity-50"
            >
              {showAddForm ? "Cancel add" : "Add issue"}
            </button>
          </div>
        </div>

        {showAddForm ? (
          <div className="mt-4">
            <IssueForm
              draft={addDraft}
              onChange={setAddDraft}
              onSubmit={() => void saveNewIssue()}
              onCancel={() => {
                setShowAddForm(false);
                setAddDraft(emptyDraft());
              }}
              submitLabel="Add issue"
              pending={manualPending}
            />
          </div>
        ) : null}

        {report ? (
          <>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs uppercase tracking-wider text-zinc-600">Open</dt>
                <dd className="mt-1 font-mono text-zinc-200">{openCount}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-zinc-600">
                  In progress
                </dt>
                <dd className="mt-1 font-mono text-zinc-200">{inProgressCount}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-zinc-600">
                  Resolved
                </dt>
                <dd className="mt-1 font-mono text-zinc-200">{resolvedCount}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-zinc-600">
                  Total tracked
                </dt>
                <dd className="mt-1 font-mono text-zinc-200">{report.issues.length}</dd>
              </div>
            </dl>
            <p className="mt-4 text-xs text-zinc-600">
              Last run {formatWhen(initialRunAtIso)} · synced through{" "}
              {formatWhen(report.syncedThroughIso)}
              {initialRunId ? ` · run ${initialRunId.slice(0, 8)}` : null}
            </p>
            {report.analysisNotes ? (
              <p className="mt-3 text-sm text-zinc-500">{report.analysisNotes}</p>
            ) : null}
          </>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <IssueTable
            issues={report?.issues ?? []}
            editingId={editingId}
            editDraft={editDraft}
            onEditDraftChange={setEditDraft}
            onStartEdit={(issue) => {
              setEditingId(issue.id);
              setEditDraft(issueToDraft(issue));
              setShowAddForm(false);
            }}
            onCancelEdit={() => setEditingId(null)}
            onSaveEdit={() => void saveEditedIssue()}
            manualPending={manualPending}
          />
        </div>
      </section>
    </div>
  );
}
