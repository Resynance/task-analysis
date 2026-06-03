import { describe, expect, it } from "vitest";
import { extractPromptTextFromRow } from "@/lib/prompt-body-extract";

describe("extractPromptTextFromRow", () => {
  it("uses body when present", () => {
    expect(
      extractPromptTextFromRow({
        body: "Open QuickBooks and create an invoice",
        extra: null,
      }),
    ).toBe("Open QuickBooks and create an invoice");
  });

  it("falls back to extra.eval_task_versions.prompt when body is empty", () => {
    expect(
      extractPromptTextFromRow({
        body: "",
        extra: {
          eval_task_versions: {
            prompt: "Create a sprint in Foundry for nano modules",
          },
        },
      }),
    ).toBe("Create a sprint in Foundry for nano modules");
  });
});
