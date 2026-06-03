import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SLACKDUMP_API_LIMITS_REL,
  resolveSlackdumpApiConfigPath,
  withSlackdumpApiConfig,
} from "@/lib/slackdump-api-config";

describe("slackdump-api-config", () => {
  it("applies -api-config only on archive (slackdump 4.x)", () => {
    const root = process.cwd();
    const configPath = resolveSlackdumpApiConfigPath(root);
    expect(configPath).toBe(path.join(root, SLACKDUMP_API_LIMITS_REL));

    expect(
      withSlackdumpApiConfig(
        ["archive", "-o", "out", "-files=false", "C123"],
        root,
      ),
    ).toEqual([
      "archive",
      "-api-config",
      configPath!,
      "-o",
      "out",
      "-files=false",
      "C123",
    ]);

    expect(
      withSlackdumpApiConfig(
        ["list", "channels", "-format", "JSON", "-load-env"],
        root,
      ),
    ).toEqual(["list", "channels", "-format", "JSON", "-load-env"]);

    expect(
      withSlackdumpApiConfig(["resume", "out", "C123"], root),
    ).toEqual(["resume", "-api-config", configPath!, "out", "C123"]);
  });
});
