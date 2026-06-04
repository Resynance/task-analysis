"use client";

import { useEffect, useRef, useState } from "react";
import type {
  OffboardingReviewDashboardVariant,
  OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";

type Props = {
  roster: OffboardingReviewDashboardVariant;
  user: OffboardingReviewPerson | null;
  onClose: () => void;
  onNotesSaved: (rowId: string, notes: string | null) => void;
};

export function OffboardingReviewEditNotesModal({
  roster,
  user,
  onClose,
  onNotesSaved,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (user) {
      setDraft(user.notes ?? "");
      setError("");
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (dialog.open) dialog.close();
  }, [user]);

  function handleClose(): void {
    dialogRef.current?.close();
    onClose();
  }

  async function handleSave(): Promise<void> {
    if (!user) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/special-projects/offboarding-review/user-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.userId,
          email: user.csvEmail,
          rowId: user.id,
          notes: draft.trim() || null,
          roster,
        }),
      });
      const data = (await res.json()) as { error?: string; notes?: string | null };
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      onNotesSaved(user.id, data.notes ?? null);
      handleClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to save notes");
    } finally {
      setSaving(false);
    }
  }

  const displayName = user?.matchedDisplayName ?? user?.csvName ?? "User";

  return (
    <dialog
      ref={dialogRef}
      className="w-[min(36rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-zinc-700 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70"
      onClose={onClose}
    >
      <div className="flex flex-col">
        <header className="border-b border-zinc-800 px-5 py-4">
          <h2 className="text-lg font-semibold text-zinc-50">Edit notes</h2>
          <p className="mt-1 text-sm text-zinc-400">{displayName}</p>
        </header>

        <div className="space-y-4 px-5 py-4">
          <label className="block text-xs text-zinc-500">
            Notes
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              rows={8}
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-200 focus:border-violet-700/80 focus:outline-none"
              placeholder="Add notes about this user…"
            />
          </label>
          {error ? (
            <p className="text-sm text-rose-300" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <footer className="flex justify-end gap-2 border-t border-zinc-800 px-5 py-4">
          <button
            type="button"
            disabled={saving}
            onClick={handleClose}
            className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !user}
            onClick={() => void handleSave()}
            className="rounded-lg bg-violet-600/90 px-4 py-2 text-sm font-medium text-zinc-50 hover:bg-violet-500 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save notes"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
