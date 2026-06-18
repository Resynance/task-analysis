import { describe, expect, it } from "vitest";
import {
  computePodLifecycleCounts,
  sortPodLifecycleCounts,
} from "@/lib/mentorship-pod-lifecycle";
import type { MenteeActivityMatcher } from "@/lib/mentorship-metrics";
import type { PromptLibraryMetaRow } from "@/lib/prompt-library-page";

const matcher: MenteeActivityMatcher = {
  rawKey: "email:ada@example.com",
  matchKeys: new Set(["email:ada@example.com"]),
  matchesPrompt: () => true,
  matchesAuthorKeys: () => false,
};

function prompt(extra: Record<string, string>): PromptLibraryMetaRow {
  return {
    id: `p-${extra.created_by}`,
    projectKey: "proj",
    envKey: null,
    guidelineId: "g1",
    extra,
    createdAt: new Date("2026-05-10T00:00:00.000Z"),
    analyzedAt: null,
    score: null,
    rationale: null,
    sourceKey: `task-${extra.created_by}`,
    sourceId: null,
    taskModality: null,
    sourceCreated: null,
    versionNo: null,
  };
}

describe("mentorship-pod-lifecycle", () => {
  it("counts tasks by lifecycle status", () => {
    const meta = [
      prompt({
        created_by: "u1",
        task_lifecycle_status: "production",
      }),
      prompt({
        created_by: "u2",
        task_lifecycle_status: "staging",
      }),
      prompt({ created_by: "u3" }),
    ];

    const counts = computePodLifecycleCounts(meta, [matcher]);
    expect(counts.find((c) => c.key === "production")?.count).toBe(1);
    expect(counts.find((c) => c.key === "staging")?.count).toBe(1);
    expect(counts.find((c) => c.key === "_unset")?.count).toBe(1);
  });

  it("sorts production before staging", () => {
    const sorted = sortPodLifecycleCounts([
      { key: "staging", label: "Staging", count: 5 },
      { key: "production", label: "Production", count: 2 },
    ]);
    expect(sorted[0]?.key).toBe("production");
  });
});
