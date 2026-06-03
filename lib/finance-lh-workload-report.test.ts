import { describe, expect, it } from "vitest";
import {
  buildFinanceLhWorkloadReport,
  FINANCE_LH_WORKLOAD_DEFAULT_CUTOFF,
} from "@/lib/finance-lh-workload-report";

describe("buildFinanceLhWorkloadReport", () => {
  it("aggregates created and production slices", async () => {
    const report = await buildFinanceLhWorkloadReport(
      {
        prompt: {
          findMany: async () => [
            {
              extra: {
                created_by: "user-a",
                task_lifecycle_status: "production",
              },
              sourceCreated: new Date("2026-05-15"),
            },
            {
              extra: {
                created_by: "user-a",
                task_lifecycle_status: "staging",
              },
              sourceCreated: new Date("2026-05-16"),
            },
            {
              extra: {
                created_by: "user-b",
                task_lifecycle_status: "staging",
              },
              sourceCreated: new Date("2026-05-17"),
            },
          ],
        },
      } as never,
      { cutoffDate: FINANCE_LH_WORKLOAD_DEFAULT_CUTOFF },
    );

    expect(report.created.totalTasks).toBe(3);
    expect(report.production.totalTasks).toBe(1);
    expect(report.created.uniqueAuthors).toBe(2);
    expect(report.prodPctOfCreated).toBe(33.3);
    expect(report.topAuthorsCrosswalk[0]?.created).toBe(2);
    expect(report.topAuthorsCrosswalk[0]?.production).toBe(1);
  });
});
