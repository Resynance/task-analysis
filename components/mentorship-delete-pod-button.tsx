"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deletePodAction,
  deletePodFromDetailAction,
} from "@/app/mentorship/actions";

type Props = {
  podId: string;
  podName: string;
  memberCount?: number;
  /** After delete, redirect to /mentorship (pod detail page). */
  fromDetail?: boolean;
  className?: string;
  label?: string;
};

export function MentorshipDeletePodButton(props: Props) {
  const {
    podId,
    podName,
    memberCount,
    fromDetail = false,
    className,
    label = fromDetail ? "Delete pod" : "Delete",
  } = props;

  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirmName, setConfirmName] = useState("");

  const nameMatches =
    confirmName.trim().toLowerCase() === podName.trim().toLowerCase();

  function openDialog() {
    setConfirmName("");
    dialogRef.current?.showModal();
  }

  function closeDialog() {
    dialogRef.current?.close();
    setConfirmName("");
  }

  function handleDelete() {
    if (!nameMatches) return;
    const fd = new FormData();
    fd.set("podId", podId);
    startTransition(async () => {
      if (fromDetail) {
        await deletePodFromDetailAction(fd);
      } else {
        await deletePodAction(fd);
        closeDialog();
        router.refresh();
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className={
          className ??
          (fromDetail
            ? "rounded-lg border border-rose-900/70 px-3 py-2 text-sm text-rose-300/90 transition hover:bg-rose-950/40"
            : "rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 transition hover:border-rose-900/80 hover:text-rose-300")
        }
      >
        {label}
      </button>

      <dialog
        ref={dialogRef}
        className="fixed left-1/2 top-1/2 z-[200] m-0 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-rose-900/40 bg-zinc-950 p-0 text-zinc-200 shadow-2xl [&::backdrop]:bg-black/70"
        aria-labelledby="delete-pod-title"
        onClick={(e) => {
          if (e.target === e.currentTarget && !pending) closeDialog();
        }}
      >
        <div className="border-b border-zinc-800/80 px-5 py-4">
          <h2 id="delete-pod-title" className="text-lg font-semibold text-rose-200/95">
            Delete pod?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            This permanently removes{" "}
            <span className="font-medium text-zinc-200">{podName}</span>
            {memberCount != null ? (
              <>
                {" "}
                and its {memberCount} member{memberCount === 1 ? "" : "s"}
              </>
            ) : null}
            . This cannot be undone.
          </p>
          <label className="mt-4 flex flex-col gap-1.5 text-sm text-zinc-400">
            <span>
              Type <span className="font-mono text-zinc-300">{podName}</span> to
              confirm
            </span>
            <input
              type="text"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              autoComplete="off"
              disabled={pending}
              placeholder={podName}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 disabled:opacity-60"
            />
          </label>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-800/80 bg-zinc-950/80 px-5 py-4">
          <button
            type="button"
            onClick={closeDialog}
            disabled={pending}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-600 hover:bg-zinc-900/50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={pending || !nameMatches}
            className="rounded-lg border border-rose-800/80 bg-rose-950/50 px-4 py-2 text-sm text-rose-100 transition hover:bg-rose-950/80 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pending ? "Deleting…" : "Delete pod"}
          </button>
        </div>
      </dialog>
    </>
  );
}
