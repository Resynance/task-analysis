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
          taskId: "744aa53f-218b-49cc-96d9-9471e415794f",
          taskKey: "TASK-1",
          project: "Finance (finance)",
          prompt: "Do the thing",
          environment: "harbor",
          lifecycleStage: "production",
          hasQaFeedback: true,
          createdAtIso: "2026-01-15T12:00:00.000Z",
          writerNotes: null,
        },
        {
          taskId: "task-2-uuid",
          taskKey: "TASK-2",
          project: "Long Horizon",
          prompt: "Staging task",
          environment: "fira",
          lifecycleStage: "staging",
          hasQaFeedback: false,
          createdAtIso: "2026-05-31T12:00:00.000Z",
          writerNotes: null,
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
    expect(html).toContain(
      `href="https://fleetai.com/dashboard/data/tasks/744aa53f-218b-49cc-96d9-9471e415794f"`,
    );
    expect(html).toContain("QA reviewed");
    expect(html).toContain("<td>Yes</td>");
    expect(html).toContain("<td>No</td>");
    expect(html).not.toContain("ingested");
    expect(html).not.toContain("missing locally");
  });

  it("renders writer notes when present", () => {
    const html = buildOffboardingUserTasksReportHtml({
      generatedAtIso: new Date().toISOString(),
      user: {
        userId: "user-1",
        displayName: "Ada Lovelace",
        email: "ada@example.com",
      },
      tasks: [
        {
          taskId: "task-1",
          taskKey: "TASK-1",
          project: "Demo",
          prompt: "Do the thing",
          environment: "harbor",
          lifecycleStage: "production",
          hasQaFeedback: false,
          createdAtIso: "2026-01-15T12:00:00.000Z",
          writerNotes: "v2: Updated per QA feedback on verifier.",
        },
      ],
    });
    expect(html).toContain("Writer notes");
    expect(html).toContain("v2: Updated per QA feedback on verifier.");
  });
});
