"use client";

import { useEffect, useRef } from "react";
import type { TaskUserStoryAlignmentRow } from "@/lib/task-user-story-alignment-types";

type Props = {
  row: TaskUserStoryAlignmentRow | null;
  onClose: () => void;
};

function alignmentClass(alignment: string | undefined): string {
  if (alignment === "strong") return "text-emerald-300";
  if (alignment === "partial") return "text-amber-300";
  if (alignment === "weak" || alignment === "contradicts") return "text-rose-300";
  return "text-zinc-500";
}

function alignmentLabel(alignment: string | undefined): string {
  if (!alignment) return "Not reviewed";
  if (alignment === "contradicts") return "Contradicts story";
  return alignment.charAt(0).toUpperCase() + alignment.slice(1);
}

export function TaskUserStoryAlignmentDetailModal({ row, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (row) {
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (dialog.open) dialog.close();
  }, [row]);

  function handleClose(): void {
    dialogRef.current?.close();
    onClose();
  }

  const taskLabel = row?.sourceKey ?? row?.promptId ?? "Task";

  return (
    <dialog
      ref={dialogRef}
      className="w-[min(72rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-zinc-700 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      {row ? (
        <div className="flex max-h-[min(85vh,56rem)] flex-col">
          <header className="border-b border-zinc-800 px-5 py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="truncate font-[family-name:var(--font-mono)] text-base font-semibold text-zinc-50">
                  {taskLabel}
                </h2>
                <p className="mt-1 text-sm text-zinc-400">
                  {row.envLabel} · {row.authorLabel}
                  {row.userStory
                    ? ` · ${row.keywordCoveragePercent}% coverage · ${row.lexicalOverlapPercent}% overlap`
                    : " · no user story"}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="shrink-0 rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 transition hover:border-zinc-600 hover:bg-zinc-900"
              >
                Close
              </button>
            </div>
            {row.llm ? (
              <p className="mt-3 text-sm">
                <span className="text-zinc-500">LLM alignment: </span>
                <span className={alignmentClass(row.llm.alignment)}>
                  {alignmentLabel(row.llm.alignment)}
                </span>
                {row.llm.rationale ? (
                  <span className="text-zinc-400"> — {row.llm.rationale}</span>
                ) : null}
              </p>
            ) : row.heuristicFlag ? (
              <p className="mt-3 text-sm text-amber-300">Heuristic flag — review recommended</p>
            ) : null}
          </header>

          <div className="grid min-h-0 flex-1 gap-4 overflow-hidden p-5 md:grid-cols-2">
            <DetailBlock
              title="User story"
              emptyLabel="No user story resolved for this task."
              text={row.userStory}
            />
            <DetailBlock title="Prompt" text={row.promptBody} />
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

function DetailBlock({
  title,
  text,
  emptyLabel,
}: {
  title: string;
  text: string | null;
  emptyLabel?: string;
}) {
  return (
    <div className="flex min-h-0 flex-col">
      <p className="text-xs uppercase tracking-[0.14em] text-zinc-500">{title}</p>
      <pre className="mt-2 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950/80 px-4 py-3 text-sm leading-relaxed text-zinc-300">
        {text?.trim() ? text : (emptyLabel ?? "—")}
      </pre>
    </div>
  );
}
