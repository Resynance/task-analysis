import { existsSync } from "node:fs";
import path from "node:path";

/** Bundled limits: Slack tier base rates (boost=0), committed in repo. */
export const SLACKDUMP_API_LIMITS_REL = "config/slackdump-api-limits.toml";

/**
 * Path to slackdump `-api-config` TOML, or null if none (slackdump built-in defaults).
 * Set `SLACKDUMP_API_CONFIG` to override; use `"none"` to disable the bundled file.
 */
export function resolveSlackdumpApiConfigPath(
  projectRoot: string = process.cwd(),
): string | null {
  const explicit = process.env.SLACKDUMP_API_CONFIG?.trim();
  if (explicit) {
    if (explicit.toLowerCase() === "none" || explicit === "0") return null;
    const p = path.isAbsolute(explicit)
      ? explicit
      : path.join(projectRoot, explicit);
    if (!existsSync(p)) {
      throw new Error(`SLACKDUMP_API_CONFIG not found: ${p}`);
    }
    return p;
  }

  const bundled = path.join(projectRoot, SLACKDUMP_API_LIMITS_REL);
  if (existsSync(bundled)) return bundled;
  return null;
}

/** Subcommands that accept `-api-config` in slackdump 4.x (not `list`). */
const API_CONFIG_SUBCOMMANDS = new Set(["archive", "resume"]);

/**
 * Apply `-api-config` where slackdump 4.x supports it (after the subcommand name).
 */
export function withSlackdumpApiConfig(
  args: string[],
  projectRoot?: string,
): string[] {
  const configPath = resolveSlackdumpApiConfigPath(projectRoot);
  if (!configPath || !API_CONFIG_SUBCOMMANDS.has(args[0] ?? "")) return args;
  return [args[0]!, "-api-config", configPath, ...args.slice(1)];
}

/** @deprecated Use {@link withSlackdumpApiConfig}. */
export function withSlackdumpGlobalFlags(
  args: string[],
  projectRoot?: string,
): string[] {
  return withSlackdumpApiConfig(args, projectRoot);
}

export function slackdumpGlobalFlags(projectRoot?: string): string[] {
  const configPath = resolveSlackdumpApiConfigPath(projectRoot);
  if (!configPath) return [];
  return ["-api-config", configPath];
}
