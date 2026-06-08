export type FleetDataSyncPhase =
  | "pending"
  | "tasks"
  | "feedback"
  | "ingest"
  | "done"
  | "skipped"
  | "error";

export type FleetDataSyncProgress = {
  phase: FleetDataSyncPhase;
  message: string | null;
};

export type FleetDataSyncMemberInput = {
  syncKey: string;
  userKey: string;
  displayName: string;
  role: "MENTOR" | "MENTEE";
  fleetUserId: string | null;
  fleetEmail: string | null;
  podNames?: string[];
};

type TasksResponse = {
  taskCount?: number;
  ingestedCount?: number;
  missingCount?: number;
  error?: string;
};

type FeedbackResponse = {
  feedbackCount?: number;
  missingCount?: number;
  ingestedCount?: number;
  error?: string;
};

type IngestResponse = {
  synced?: number;
  missingFound?: number;
  message?: string;
  error?: string;
};

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export async function runFleetDataSyncForMember(
  member: FleetDataSyncMemberInput,
  onProgress: (update: FleetDataSyncProgress) => void,
): Promise<void> {
  if (!member.fleetUserId) {
    onProgress({
      phase: "skipped",
      message: "No matched Fleet user id",
    });
    return;
  }

  const payload = {
    userId: member.fleetUserId,
    displayName: member.displayName,
    email: member.fleetEmail,
  };

  onProgress({ phase: "tasks", message: null });
  const tasks = await postJson<TasksResponse>(
    "/api/special-projects/offboarding-review/fetch-tasks",
    payload,
  );

  onProgress({ phase: "feedback", message: null });
  const feedback = await postJson<FeedbackResponse>(
    "/api/special-projects/offboarding-review/fetch-feedback",
    payload,
  );

  let summary = `${tasks.taskCount ?? 0} tasks (${tasks.ingestedCount ?? 0} ingested)`;
  summary += ` · ${feedback.feedbackCount ?? 0} feedback`;

  if ((feedback.missingCount ?? 0) > 0) {
    onProgress({
      phase: "ingest",
      message: `${feedback.missingCount} missing in library`,
    });
    const ingest = await postJson<IngestResponse>(
      "/api/special-projects/offboarding-review/ingest-missing-feedback",
      payload,
    );
    summary += ` · ingested ${ingest.synced ?? ingest.missingFound ?? 0}`;
  }

  onProgress({ phase: "done", message: summary });
}

export function fleetDataSyncPhaseLabel(phase: FleetDataSyncPhase): string {
  switch (phase) {
    case "pending":
      return "Waiting";
    case "tasks":
      return "Get My Tasks…";
    case "feedback":
      return "Get My Feedback…";
    case "ingest":
      return "Ingesting missing feedback…";
    case "done":
      return "Done";
    case "skipped":
      return "Skipped";
    case "error":
      return "Failed";
    default:
      return phase;
  }
}

export function fleetDataSyncPhaseTone(phase: FleetDataSyncPhase): string {
  switch (phase) {
    case "done":
      return "text-emerald-300/90";
    case "error":
      return "text-rose-300/90";
    case "skipped":
      return "text-zinc-500";
    case "pending":
      return "text-zinc-600";
    default:
      return "text-amber-200/90";
  }
}
