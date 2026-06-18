import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadOffboardingFleetFeedbackFile } from "@/lib/offboarding-review-fleet-feedback";
import type { SeniorReviewFlagFleetFeedbackCache } from "@/lib/senior-review-flags-types";

export type SeniorReviewFlagFlaggerFeedbackCountsStore = Record<
  string,
  SeniorReviewFlagFleetFeedbackCache
>;

const RELATIVE_PATH = "projects/senior-review-flags/flagger-feedback-counts.json";

function storePath(): string {
  return path.join(process.cwd(), ...RELATIVE_PATH.split("/"));
}

export function loadSeniorReviewFlagFlaggerFeedbackCountsStore(): SeniorReviewFlagFlaggerFeedbackCountsStore {
  const file = storePath();
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8")) as SeniorReviewFlagFlaggerFeedbackCountsStore;
  } catch {
    return {};
  }
}

export function saveSeniorReviewFlagFlaggerFeedbackCountsStore(
  store: SeniorReviewFlagFlaggerFeedbackCountsStore,
): string {
  const file = storePath();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  return file;
}

export function upsertSeniorReviewFlagFlaggerFeedbackCount(
  userId: string,
  entry: SeniorReviewFlagFleetFeedbackCache,
): SeniorReviewFlagFlaggerFeedbackCountsStore {
  const key = userId.trim().toLowerCase();
  const store = loadSeniorReviewFlagFlaggerFeedbackCountsStore();
  store[key] = entry;
  saveSeniorReviewFlagFlaggerFeedbackCountsStore(store);
  return store;
}

export function cachedFleetFeedbackCountForFlagger(
  userId: string,
  countsStore: SeniorReviewFlagFlaggerFeedbackCountsStore = loadSeniorReviewFlagFlaggerFeedbackCountsStore(),
): SeniorReviewFlagFleetFeedbackCache | null {
  const key = userId.trim().toLowerCase();
  const fromStore = countsStore[key];
  if (fromStore) return fromStore;

  const fromFeedbackFile = loadOffboardingFleetFeedbackFile(userId);
  if (!fromFeedbackFile) return null;

  return {
    feedbackCount: fromFeedbackFile.feedbackCount,
    fetchedAtIso: fromFeedbackFile.fetchedAtIso,
  };
}
