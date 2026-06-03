import { describe, expect, it } from "vitest";
import {
  enrichPromptScopeRow,
  getEffectiveEnvKey,
  getEffectiveProjectKey,
} from "@/lib/prompt-scope-fields";
import { filterRowsByEffectiveEnv, filterRowsByEffectiveProject } from "@/lib/filter-prompts-by-scope";

describe("prompt-scope-fields", () => {
  it("reads project and env from extra when columns are empty", () => {
    const row = enrichPromptScopeRow({
      projectKey: "",
      envKey: null,
      extra: {
        import_project_key: "fos_code",
        eval_task_versions: { env_key: "fos-code" },
      },
    });
    expect(row.effectiveProjectKey).toBe("fos_code");
    expect(row.effectiveEnvKey).toBe("fos-code");
  });

  it("filters by effective scope", () => {
    const rows = [
      enrichPromptScopeRow({
        projectKey: "",
        envKey: null,
        extra: {
          import_project_key: "fos_code",
          eval_task_versions: { env_key: "fos-code" },
        },
      }),
    ];
    const inProject = filterRowsByEffectiveProject(rows, "fos_code");
    expect(inProject).toHaveLength(1);
    const inEnv = filterRowsByEffectiveEnv(inProject, {
      kind: "raw_env",
      normalized: "fos-code",
    });
    expect(inEnv).toHaveLength(1);
  });

  it("prefers column values over extra", () => {
    expect(
      getEffectiveProjectKey({
        projectKey: "pm",
        extra: { import_project_key: "fos_code" },
      }),
    ).toBe("pm");
    expect(
      getEffectiveEnvKey({
        envKey: "harbor",
        extra: { eval_task_versions: { env_key: "fos-code" } },
      }),
    ).toBe("harbor");
  });
});
