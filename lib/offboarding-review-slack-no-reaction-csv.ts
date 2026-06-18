/** Client-safe CSV builder for offboarding Slack threads with no reaction flags. */

export type OffboardingSlackNoReactionCsvRow = {
  displayName: string;
  email: string | null;
  threadUrl: string;
};

export type OffboardingSlackNoReactionCsvInput = {
  generatedAtIso: string;
  rows: OffboardingSlackNoReactionCsvRow[];
};

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildOffboardingSlackNoReactionCsv(
  input: OffboardingSlackNoReactionCsvInput,
): string {
  const lines = [
    `report_generated_at,${csvCell(input.generatedAtIso)}`,
    "name,email,slack_thread_url",
    ...input.rows.map((row) =>
      [row.displayName, row.email ?? "", row.threadUrl].map(csvCell).join(","),
    ),
  ];
  return `${lines.join("\n")}\n`;
}

export function offboardingSlackNoReactionCsvFilename(generatedAtIso: string): string {
  const stamp = generatedAtIso.slice(0, 10);
  return `offboarding-no-reaction-threads-${stamp}.csv`;
}

export function downloadOffboardingSlackNoReactionCsv(
  csv: string,
  generatedAtIso: string,
): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = offboardingSlackNoReactionCsvFilename(generatedAtIso);
  anchor.click();
  URL.revokeObjectURL(url);
}
