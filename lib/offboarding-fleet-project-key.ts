import type { FleetUserEvalTaskRow } from "@/lib/fleet-user-eval-tasks";

function slugifyProjectKey(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "offboarding-fleet";
}

/** Fleet `task_projects.project_key` values like `proj_1775588126638_…` are ids, not import slugs. */
export function isFleetInternalProjectKey(
  projectKey: string | null | undefined,
): boolean {
  return /^proj_/i.test(projectKey?.trim() ?? "");
}

/** Project slug for ingested Fleet tasks (matches `Prompt.projectKey`). */
export function projectKeyFromFleetTask(task: FleetUserEvalTaskRow): string {
  const fromKey = task.project_key?.trim();
  const fromName = task.project_name?.trim();
  if (fromKey && !isFleetInternalProjectKey(fromKey)) {
    return fromKey.toLowerCase();
  }
  if (fromName) return slugifyProjectKey(fromName);
  if (fromKey) return fromKey.toLowerCase();
  return "offboarding-fleet";
}
