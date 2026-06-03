"use client";

import { useEffect } from "react";

export function PromptSimilarityReportAutoprint({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    const t = window.setTimeout(() => window.print(), 600);
    return () => window.clearTimeout(t);
  }, [enabled]);

  return null;
}
