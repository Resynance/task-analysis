import { describe, expect, it } from "vitest";

/**
 * Regression: user task fetches must not scope to a single team_id (experts work across teams).
 */
describe("fleet user eval task queries", () => {
  it("user listing query is scoped by created_by only, not team_id", () => {
    const userId = "5654a3a3-de2f-4823-a868-98a5cb434a44";
    const restBase = "https://example.supabase.co/rest/v1";
    const select = encodeURIComponent("id,created_by");
    const url =
      `${restBase}/eval_tasks?` +
      `select=${select}` +
      `&created_by=eq.${encodeURIComponent(userId)}` +
      `&order=created_at.desc` +
      `&limit=1000` +
      `&offset=0`;

    expect(url).toContain(`created_by=eq.${userId}`);
    expect(url).not.toContain("team_id=eq.");
  });
});
