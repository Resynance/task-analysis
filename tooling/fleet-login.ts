#!/usr/bin/env npx tsx
/**
 * Open a headed browser to log into Fleet (Google OAuth), then save cookies to
 * projects/.fleet-session.json for server-side API/tooling use.
 *
 * Usage:
 *   npm run fleet:login
 *   npm run fleet:login -- --browser chrome
 *   npm run fleet:login -- --browser edge
 *
 * Google blocks Playwright's bundled Chromium for sign-in — use installed Chrome
 * (default) or Edge. If you previously logged in with Chromium, delete
 * projects/.fleet-chrome-profile and retry.
 *
 * Fallback when Google still blocks automation:
 *   npm run fleet:session -- save --cookie-file ~/fleet-cookie.txt
 *   (paste Cookie header from DevTools while logged into fleetai.com in normal Chrome)
 */
import "dotenv/config";
import path from "node:path";

import { chromium, type BrowserContext } from "playwright";

import { loadOffboardingFleetApiConfig } from "../lib/offboarding-fleet-api-config";
import { saveFleetSession } from "../lib/fleet-session-manager";

const PROFILE_REL = "projects/.fleet-chrome-profile";
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

type BrowserChoice = "chrome" | "edge" | "chromium";

function parseArgs(argv: string[]): { browser: BrowserChoice } {
  let browser: BrowserChoice = "chrome";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--browser" && argv[i + 1]) {
      const value = argv[++i]?.trim().toLowerCase();
      if (value === "chrome" || value === "edge" || value === "chromium") {
        browser = value;
      } else {
        throw new Error(`Unknown --browser value "${value}". Use chrome, edge, or chromium.`);
      }
    }
  }
  const fromEnv = process.env.FLEET_LOGIN_BROWSER?.trim().toLowerCase();
  if (fromEnv === "chrome" || fromEnv === "edge" || fromEnv === "chromium") {
    browser = fromEnv;
  }
  return { browser };
}

function dashboardOrigin(): string {
  const fromEnv = process.env.FLEET_DASHBOARD_ORIGIN?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  try {
    return loadOffboardingFleetApiConfig().dashboardOrigin.replace(/\/$/, "");
  } catch {
    return "https://fleetai.com";
  }
}

function cookieDomainMatches(hostname: string, cookieDomain: string): boolean {
  const host = hostname.replace(/^www\./, "");
  const domain = cookieDomain.replace(/^\./, "");
  return host === domain || host.endsWith(`.${domain}`) || domain.includes(host);
}

async function launchLoginContext(
  profileDir: string,
  browser: BrowserChoice,
): Promise<BrowserContext> {
  const common = {
    headless: false,
    viewport: { width: 1280, height: 900 },
    ignoreDefaultArgs: ["--enable-automation"],
    args: ["--disable-blink-features=AutomationControlled"],
  } as const;

  if (browser === "chromium") {
    console.warn(
      "Warning: Google often blocks Playwright Chromium for sign-in. Prefer --browser chrome.",
    );
    return chromium.launchPersistentContext(profileDir, common);
  }

  const channel = browser === "edge" ? "msedge" : "chrome";
  try {
    return await chromium.launchPersistentContext(profileDir, {
      ...common,
      channel,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not launch ${browser} (${channel}). Install Google Chrome or Microsoft Edge, ` +
        `or run: npx playwright install chrome\n${message}`,
    );
  }
}

async function reduceAutomationSignals(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", {
      get: () => undefined,
    });
  });
}

async function main(): Promise<void> {
  const { browser } = parseArgs(process.argv.slice(2));
  const origin = dashboardOrigin();
  const profileDir =
    process.env.FLEET_BROWSER_PROFILE_PATH?.trim() ||
    path.join(process.cwd(), PROFILE_REL);

  console.log(`Fleet login · ${origin}`);
  console.log(`Browser: ${browser} (persistent profile: ${profileDir})`);
  console.log(
    "Sign in with Google if prompted. Use your normal Google account — this opens real Chrome/Edge, not Playwright Chromium.",
  );

  const context = await launchLoginContext(profileDir, browser);
  await reduceAutomationSignals(context);

  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(`${origin}/dashboard`, { waitUntil: "domcontentloaded" });

    const deadline = Date.now() + LOGIN_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const cookies = await context.cookies();
      const hasAuth = cookies.some((cookie) => /sb-.+-auth-token/.test(cookie.name));
      const onDashboard = /\/dashboard/.test(page.url());
      if (hasAuth && onDashboard) break;
      await page.waitForTimeout(1500);
    }

    const hostname = new URL(origin).hostname;
    const cookies = await context.cookies();
    const relevant = cookies.filter((cookie) =>
      cookieDomainMatches(hostname, cookie.domain),
    );

    if (!relevant.some((cookie) => /sb-.+-auth-token/.test(cookie.name))) {
      throw new Error(
        [
          "Timed out waiting for Fleet login.",
          "If Google showed “This browser or app may not be secure”:",
          "  1. Close the window and run: rm -rf projects/.fleet-chrome-profile",
          "  2. Retry: npm run fleet:login",
          "  3. Or log in via normal Chrome, copy the Cookie header from DevTools, then:",
          "     npm run fleet:session -- save --cookie-file ~/fleet-cookie.txt",
        ].join("\n"),
      );
    }

    const cookieHeader = relevant.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
    const saved = saveFleetSession(cookieHeader);
    console.log(`Saved Fleet session to projects/.fleet-session.json`);
    if (saved.supabaseRef) console.log(`Supabase ref: ${saved.supabaseRef}`);
    if (saved.accessTokenExpiresAt) {
      console.log(
        `Access token expires: ${new Date(saved.accessTokenExpiresAt * 1000).toISOString()}`,
      );
    }
  } finally {
    await context.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
