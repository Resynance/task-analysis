import { describe, expect, it } from "vitest";
import { buildProjectLifecycleByEnvReport } from "@/lib/project-lifecycle-by-env-report";

describe("buildProjectLifecycleByEnvReport", () => {
  it("groups task counts by environment and lifecycle status", async () => {
    const prisma = {
      prompt: {
        findMany: async () => [
          {
            projectKey: "finance_long_horizon",
            envKey: "finance-lh",
            extra: { task_lifecycle_status: "production" },
          },
          {
            projectKey: "finance_long_horizon",
            envKey: "finance-lh",
            extra: { task_lifecycle_status: "staging" },
          },
          {
            projectKey: "finance_long_horizon",
            envKey: "quickbooks",
            extra: { task_lifecycle_status: "production" },
          },
          {
            projectKey: "other",
            envKey: "finance-lh",
            extra: { task_lifecycle_status: "production" },
          },
        ],
      },
    };

    const report = await buildProjectLifecycleByEnvReport(
      prisma as never,
      "finance_long_horizon",
    );

    expect(report.totalTasks).toBe(3);
    expect(report.environments).toHaveLength(2);
    const flh = report.environments.find((e) => e.envKey === "finance-lh");
    expect(flh?.totalTasks).toBe(2);
    expect(flh?.countsByLifecycle.production).toBe(1);
    expect(flh?.countsByLifecycle.staging).toBe(1);
    expect(report.lifecycleColumns.map((c) => c.key)).toContain("production");
  });
});
