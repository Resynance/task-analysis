import type { FleetUserEvalTaskRow } from "@/lib/fleet-user-eval-tasks";

function slugifyProjectKey(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "offboarding-fleet";
}

/** Project slug for ingested Fleet tasks (matches `Prompt.projectKey`). */
export function projectKeyFromFleetTask(task: FleetUserEvalTaskRow): string {
  const fromKey = task.project_key?.trim();
  if (fromKey) return fromKey.toLowerCase();
  const fromName = task.project_name?.trim();
  if (fromName) return slugifyProjectKey(fromName);
  return "offboarding-fleet";
}
