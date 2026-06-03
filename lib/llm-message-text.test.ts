import { describe, expect, it } from "vitest";
import { getChatCompletionMessageText } from "@/lib/llm";

describe("getChatCompletionMessageText", () => {
  it("prefers content over reasoning_content", () => {
    expect(
      getChatCompletionMessageText({
        role: "assistant",
        content: '{"score":"excellent"}',
        reasoning_content: "long chain of thought",
        refusal: null,
      }),
    ).toBe('{"score":"excellent"}');
  });

  it("extracts JSON from reasoning_content when content is empty", () => {
    expect(
      getChatCompletionMessageText({
        role: "assistant",
        content: "",
        reasoning_content:
          'Thinking…\n\n{"score":"average","rationale":"ok"}',
        refusal: null,
      }),
    ).toBe('{"score":"average","rationale":"ok"}');
  });
});
