import { getUserStoryFromPromptExtra } from "@/lib/prompt-extra-user-story";
import { getUserStoryForPrompt } from "@/lib/scenarios/task-user-story";

export type PromptUserStorySource = "extra" | "scenarios" | null;

export function resolvePromptUserStory(
  envKey: string | null | undefined,
  extra: unknown,
): { userStory: string | null; source: PromptUserStorySource } {
  const fromExtra = getUserStoryFromPromptExtra(extra);
  if (fromExtra) {
    return { userStory: fromExtra, source: "extra" };
  }
  const fromScenarios = getUserStoryForPrompt(envKey, extra);
  if (fromScenarios) {
    return { userStory: fromScenarios, source: "scenarios" };
  }
  return { userStory: null, source: null };
}
