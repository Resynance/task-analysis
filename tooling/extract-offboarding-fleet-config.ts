#!/usr/bin/env npx tsx
/**
 * Refresh projects/offboarding-review/fleet-api-config.json from a Fleet browser HAR.
 *
 * Usage:
 *   npm run offboarding:extract-fleet-config -- /path/to/fulltasks.har
 */
import {
  clearOffboardingFleetApiConfigCache,
  offboardingFleetApiConfigPath,
  writeOffboardingFleetApiConfigFromHar,
} from "@/lib/offboarding-fleet-api-config";

const harPath = process.argv[2]?.trim();
if (!harPath) {
  console.error("Usage: npm run offboarding:extract-fleet-config -- <path-to.har>");
  process.exit(1);
}

const config = writeOffboardingFleetApiConfigFromHar(harPath);
clearOffboardingFleetApiConfigCache();
console.log(`Wrote ${offboardingFleetApiConfigPath()}`);
console.log(JSON.stringify(config, null, 2));
