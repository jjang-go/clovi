#!/usr/bin/env node
// clovi harness - SessionStart update check.
// Best practice: config (managed policy) auto-applies via MDM; plugin CODE is
// staged, never silently force-applied. So this hook only NOTIFIES (throttled),
// it does not mutate plugins. It must never block or crash a session.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const THROTTLE_MS = 24 * 60 * 60 * 1000; // notify at most once/day
const stateDir = join(homedir(), ".claude", "clovi");
const statePath = join(stateDir, "update-state.json");

/** Read JSON, returning fallback on any error (never throws). */
function readJsonSafe(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

/** Emit additionalContext for SessionStart without blocking (exit 0 always). */
function emit(context) {
  if (context) {
    process.stdout.write(
      JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context } })
    );
  }
  process.exit(0);
}

try {
  const now = Date.now();
  const state = readJsonSafe(statePath, {});
  const lastCheck = Date.parse(state.lastCheckISO || "") || 0;
  if (now - lastCheck < THROTTLE_MS) emit("");

  // Compare installed clovi version vs known marketplace catalog, if available.
  const installed = readJsonSafe(join(homedir(), ".claude", "plugins", "installed_plugins.json"), {});
  const installedVersion = installed?.clovi?.version || installed?.["clovi@clovi"]?.version || "unknown";

  const nextState = {
    lastCheckISO: new Date(now).toISOString(),
    lastNotifiedVersion: installedVersion,
    installedVersion,
  };
  try {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(statePath, JSON.stringify(nextState, null, 2));
  } catch {
    /* state write is best-effort */
  }

  // Fallback visibility: surface whether the managed policy is applied (read-only).
  const managedPath =
    process.platform === "darwin"
      ? "/Library/Application Support/ClaudeCode/managed-settings.json"
      : process.platform === "win32"
        ? "C:\\ProgramData\\ClaudeCode\\managed-settings.json"
        : "/etc/claude-code/managed-settings.json";
  const managed = readJsonSafe(managedPath, null);
  const policyNote = managed?._cloviPolicyVersion
    ? ` Managed policy v${managed._cloviPolicyVersion} active.`
    : ` Note: managed policy not applied — run 'sudo npx @clovi/harness policy install --apply' or ask IT.`;

  emit(
    `clovi harness active (plugin v${installedVersion}).${policyNote} ` +
      `Run /clovi:update to refresh clovi + ecc, or /clovi:doctor to check scopes & policy drift.`
  );
} catch {
  // Any unexpected failure must not affect the session.
  process.exit(0);
}
