import { describe, expect, it } from "vitest";
import { buildOffboardingUserTasksReportHtml } from "@/lib/offboarding-user-tasks-pdf";
import type { OffboardingUserTasksPdfInput } from "@/lib/offboarding-user-tasks-pdf";

describe("offboarding user tasks pdf", () => {
  it("renders prompt, environment, lifecycle, QA reviewed, and created date", () => {
    const input: OffboardingUserTasksPdfInput = {
      generatedAtIso: new Date().toISOString(),
      user: {
        userId: "user-1",
        displayName: "Ada Lovelace",
        email: "ada@example.com",
      },
      tasks: [
        {
          taskKey: "TASK-1",
          project: "Finance (finance)",
          prompt: "Do the thing",
          environment: "harbor",
          lifecycleStage: "production",
          hasQaFeedback: true,
          createdAtIso: "2026-01-15T12:00:00.000Z",
        },
        {
          taskKey: "TASK-2",
          project: "Long Horizon",
          prompt: "Staging task",
          environment: "fira",
          lifecycleStage: "staging",
          hasQaFeedback: false,
          createdAtIso: "2026-05-31T12:00:00.000Z",
        },
      ],
    };
    const html = buildOffboardingUserTasksReportHtml(input);
    expect(html).toContain("Do the thing");
    expect(html).toContain("Finance (finance)");
    expect(html).toContain("harbor");
    expect(html).not.toContain("Fleet id");
    expect(html).toContain("production");
    expect(html).toContain("staging");
    expect(html).toContain("Staging task");
    expect(html).toContain("TASK-1");
    expect(html).toContain("QA reviewed");
    expect(html).toContain("<td>Yes</td>");
    expect(html).toContain("<td>No</td>");
    expect(html).not.toContain("ingested");
    expect(html).not.toContain("missing locally");
  });
});
