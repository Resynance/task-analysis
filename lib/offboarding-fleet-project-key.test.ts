import { describe, expect, it } from "vitest";
import { projectKeyFromFleetTask } from "@/lib/offboarding-fleet-project-key";
import type { FleetUserEvalTaskRow } from "@/lib/fleet-user-eval-tasks";

const base: FleetUserEvalTaskRow = {
  id: "1",
  key: null,
  task_lifecycle_status: null,
  created_at: null,
  env_key: null,
  task_project_target_id: null,
  project_id: null,
  project_name: null,
  project_key: null,
  taskScenarioId: null,
  scenarioTitle: null,
  userStory: null,
  hasQaFeedback: false,
};

describe("projectKeyFromFleetTask", () => {
  it("prefers Fleet project_key", () => {
    expect(
      projectKeyFromFleetTask({ ...base, project_key: "TRYOUTS" }),
    ).toBe("tryouts");
  });

  it("slugifies project_name when Fleet project_key is an internal proj_* id", () => {
    expect(
      projectKeyFromFleetTask({
        ...base,
        project_key: "proj_1775588126638_i71kuo0a9",
        project_name: "Long-Horizon ",
      }),
    ).toBe("long-horizon");
  });

  it("slugifies project_name when key is absent", () => {
    expect(
      projectKeyFromFleetTask({ ...base, project_name: "Offboarding Demo" }),
    ).toBe("offboarding-demo");
  });

  it("falls back to offboarding-fleet", () => {
    expect(projectKeyFromFleetTask(base)).toBe("offboarding-fleet");
  });
});
