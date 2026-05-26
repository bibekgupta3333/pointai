#!/usr/bin/env node

const { execSync } = require("child_process");
const path = require("path");

const APPLE_ID = process.env.APPLE_ID;
const APPLE_TEAM_ID = process.env.APPLE_TEAM_ID;
const APPLE_APP_SPECIFIC_PASSWORD = process.env.APPLE_APP_SPECIFIC_PASSWORD;

if (!APPLE_ID || !APPLE_TEAM_ID || !APPLE_APP_SPECIFIC_PASSWORD) {
  console.log("Skipping notarization — APPLE_ID, APPLE_TEAM_ID, or APPLE_APP_SPECIFIC_PASSWORD not set");
  process.exit(0);
}

const appPath = process.argv.find((a) => a.endsWith(".app") || a.endsWith(".dmg"));

if (!appPath) {
  console.error("No .app or .dmg path provided");
  process.exit(0);
}

try {
  execSync(
    `xcrun notarytool submit "${appPath}" --apple-id "${APPLE_ID}" --team-id "${APPLE_TEAM_ID}" --password "${APPLE_APP_SPECIFIC_PASSWORD}" --wait`,
    { stdio: "inherit", timeout: 600000 },
  );
  console.log("Notarization successful");
} catch (e) {
  console.error("Notarization failed:", e.message);
  process.exit(1);
}
