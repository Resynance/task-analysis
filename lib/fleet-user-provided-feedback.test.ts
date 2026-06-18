import { describe, expect, it } from "vitest";
import {
  buildUserProvidedQaFeedbackCountUrl,
  buildUserProvidedQaFeedbackPageUrl,
  flattenUserProvidedQaFeedbackRow,
  parseSupabaseContentRangeTotal,
  summarizeUserProvidedQaFeedback,
  USER_PROVIDED_QA_FEEDBACK_SELECT,
} from "@/lib/fleet-user-provided-feedback";

/** Shape captured from feedback.har — expert profile activity → approved task feedback. */
const HAR_APPROVED_FEEDBACK: Parameters<typeof flattenUserProvidedQaFeedbackRow>[0] = {
  id: 1112151,
  created_at: "2026-05-27T15:43:28.135168+00:00",
  eval_task_id: "1a58a747-329c-4b78-97b2-cfaa7e59c56b",
  feedback_content: "Task approved by QA reviewer",
  is_admin_feedback: false,
  is_system_feedback: false,
  is_positive_feedback: true,
  created_by: "6fb01142-0cd6-42da-a4b9-d4689201506e",
  proposed_prompt_changes: null,
  proposed_verifier_changes: null,
  feedback_data: {
    qa_checklist: {
      achievable: true,
      clearSolution: true,
      wellSpecified: true,
    },
    prompt_quality_rating: "top_10",
    qa_review_duration_seconds: 1077,
  },
  qa_tool_use_workflow: null,
  eval_tasks: {
    id: "1a58a747-329c-4b78-97b2-cfaa7e59c56b",
    key: "task_qz8jqb9swugd_n_1779815770041_jsedy6898",
    task_lifecycle_status: "production",
    task_project_target_id: "a65b3cd9-ac86-4f90-9840-1bcf7c7d7430",
    task_project_targets: {
      id: "a65b3cd9-ac86-4f90-9840-1bcf7c7d7430",
      project_id: "fdb45251-c257-4e09-8fd8-6cec78bc4370",
      task_projects: {
        id: "fdb45251-c257-4e09-8fd8-6cec78bc4370",
        name: "FosHR Tryout",
        project_key: "fos-hr",
      },
    },
  },
};

describe("flattenUserProvidedQaFeedbackRow", () => {
  it("maps HAR-approved feedback with embedded task + rating", () => {
    const row = flattenUserProvidedQaFeedbackRow(HAR_APPROVED_FEEDBACK);
    expect(row).toMatchObject({
      id: 1112151,
      isPositive: true,
      feedbackContent: "Task approved by QA reviewer",
      promptQualityRating: "top_10",
      evalTaskId: "1a58a747-329c-4b78-97b2-cfaa7e59c56b",
      taskKey: "task_qz8jqb9swugd_n_1779815770041_jsedy6898",
      taskLifecycleStatus: "production",
      projectName: "FosHR Tryout",
      projectKey: "fos-hr",
    });
  });

  it("maps rejection feedback with rejection_reason_label", () => {
    const row = flattenUserProvidedQaFeedbackRow({
      id: 99,
      created_at: "2026-01-01T00:00:00Z",
      eval_task_id: "task-uuid",
      feedback_content: "Prompt needs work",
      is_positive_feedback: false,
      is_admin_feedback: false,
      is_system_feedback: false,
      created_by: "reviewer-1",
      feedback_data: {
        rejection_reason_label: "Prompt is unclear or ambiguous",
      },
    });
    expect(row?.isPositive).toBe(false);
    expect(row?.rejectionReasonLabel).toBe("Prompt is unclear or ambiguous");
  });
});

describe("buildUserProvidedQaFeedbackPageUrl", () => {
  it("scopes by created_by (matches Fleet expert profile activity)", () => {
    const userId = "6fb01142-0cd6-42da-a4b9-d4689201506e";
    const url = buildUserProvidedQaFeedbackPageUrl(
      "https://ehefoavidbttssbleuyv.supabase.co/rest/v1",
      userId,
      { limit: 1000, offset: 0 },
    );

    expect(decodeURIComponent(url)).toContain(
      `/eval_task_qa_feedback?select=${USER_PROVIDED_QA_FEEDBACK_SELECT}`,
    );
    expect(url).toContain(`created_by=eq.${userId}`);
    expect(url).toContain("order=created_at.desc");
    expect(url).not.toContain("team_id=eq.");
  });

  it("supports approved-only filter", () => {
    const url = buildUserProvidedQaFeedbackPageUrl(
      "https://example.supabase.co/rest/v1",
      "user-1",
      { verdict: "approved" },
    );
    expect(url).toContain("is_positive_feedback=eq.true");
  });
});

describe("buildUserProvidedQaFeedbackCountUrl", () => {
  it("requests count=exact rows with non-system filter by default", () => {
    const url = buildUserProvidedQaFeedbackCountUrl(
      "https://example.supabase.co/rest/v1",
      "user-1",
    );
    expect(url).toContain("created_by=eq.user-1");
    expect(url).toContain("is_system_feedback=eq.false");
    expect(url).toContain("select=id");
  });
});

describe("parseSupabaseContentRangeTotal", () => {
  it("parses total from Content-Range header", () => {
    expect(parseSupabaseContentRangeTotal("0-97/98")).toBe(98);
    expect(parseSupabaseContentRangeTotal("*/0")).toBe(0);
    expect(parseSupabaseContentRangeTotal(null)).toBeNull();
  });
});

describe("summarizeUserProvidedQaFeedback", () => {
  it("counts approvals and rejections", () => {
    const summary = summarizeUserProvidedQaFeedback([
      { isPositive: true, isSystem: false, isAdmin: false } as never,
      { isPositive: false, isSystem: true, isAdmin: false } as never,
    ]);
    expect(summary).toEqual({
      total: 2,
      approvedCount: 1,
      rejectedCount: 1,
      systemCount: 1,
      adminCount: 0,
    });
  });
});
