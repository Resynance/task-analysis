import { describe, expect, it } from "vitest";
import { prioritizeExpertTaskStatsActionCandidates } from "@/lib/fleet-expert-task-stats-action";

describe("fleet expert task stats action discovery", () => {
  it("prioritizes action ids near totalSubmissions in page chunks", () => {
    const chunks = [
      'createServerReference("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa").noop()',
      [
        'createServerReference("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")',
        "function loadExpertTaskStats(){return totalSubmissions}",
      ].join(""),
    ];

    expect(prioritizeExpertTaskStatsActionCandidates(chunks)).toEqual([
      "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    ]);
  });
});
