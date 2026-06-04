"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  notes: string | null;
  onEdit: () => void;
};

export function OffboardingReviewNotesPreview({ notes, onEdit }: Props) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [truncated, setTruncated] = useState(false);
  const fullNotes = notes?.trim() ?? "";
  const displayText = fullNotes || "Add notes…";

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;

    const checkTruncation = () => {
      setTruncated(fullNotes.length > 0 && el.scrollHeight > el.clientHeight + 1);
    };

    checkTruncation();
    const observer = new ResizeObserver(checkTruncation);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fullNotes]);

  return (
    <button
      type="button"
      onClick={onEdit}
      title={truncated ? undefined : "Click to edit notes"}
      className="group/notes relative mt-1 block w-full rounded-md px-1 py-0.5 text-left transition hover:bg-zinc-900/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-600/70"
    >
      <span className="text-[10px] uppercase tracking-wide text-zinc-500">Notes</span>
      <p
        ref={textRef}
        className="line-clamp-3 whitespace-pre-wrap text-zinc-300 underline-offset-2 group-hover/notes:underline"
      >
        {displayText}
      </p>
      {truncated ? (
        <div
          role="tooltip"
          className="pointer-events-none invisible absolute bottom-full left-0 z-50 mb-1.5 w-max max-w-[min(24rem,calc(100vw-2rem))] rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap text-zinc-200 shadow-xl group-hover/notes:visible group-focus-visible/notes:visible"
        >
          {fullNotes}
        </div>
      ) : null}
    </button>
  );
}
