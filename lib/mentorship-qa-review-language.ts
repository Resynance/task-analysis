/**
 * Shared wording for mentorship metrics shown to operators and passed to LLM reports.
 * "Rejected" QA rows = the mentee rejected a task iteration and left corrective feedback,
 * not that their feedback was rejected.
 */

/** Lines appended to mentorship LLM system prompts (pod coaching + cross-pod). */
export const MENTORSHIP_QA_REVIEW_LLM_GUIDANCE = [
  "**QA review records (`createdBy*`):** Each counted row is one review the mentee performed as a QA reviewer on someone else's task iteration.",
  "**\"Rejected\" / `is_positive=false`:** The mentee **rejected that iteration** (did not approve it) and submitted **corrective feedback** explaining why (e.g. unclear prompt, user story). It does **not** mean their feedback was rejected, was low quality, or failed review.",
  "**\"Approved\" / `is_positive=true`:** The mentee **approved that iteration**.",
  "**Rejection rate:** rejected ÷ (approved + rejected) = share of **iterations they reviewed** that they rejected. Interpret as iteration outcomes and rubric/task patterns — not \"bad feedback\" or \"feedback calibration\".",
  "Say: \"rejected N iterations (with feedback)\", \"approved M iterations\", \"% of reviewed iterations rejected\".",
  "Never say: \"QA feedback is rejected\", \"feedback quality\", \"feedback calibration\", \"their feedback was rejected\", or that mentees need to \"improve QA feedback quality\" based on rejection rate alone.",
].join("\n");

/** Cross-pod / fleet reports: uneven QA counts are often expected. */
export const MENTORSHIP_QA_PARTICIPATION_LLM_GUIDANCE = [
  "**QA access is limited:** Not every mentee can QA tasks. Many mentees with zero or few QA review records is **expected**.",
  "Do **not** recommend broadening QA review participation, flag that \"only a few mentees do QA\", or treat uneven feedback counts as a pod gap unless operator additional context explicitly asks about QA access expansion.",
].join("\n");

/** Short note for metrics blocks in LLM context payloads. */
export const MENTORSHIP_QA_METRICS_CONTEXT_NOTE =
  "QA approve/reject counts are reviews the mentee wrote as QA reviewer: rejected = they rejected that task iteration and left corrective feedback (not their feedback being rejected). Many mentees cannot QA — low/zero review counts are expected.";
