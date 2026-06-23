// OS-specific path resolution for Claude Code settings scopes.
// Imported by cli.mjs and render.mjs. Pure logic, no side effects.

import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Absolute path to the enterprise managed-settings.json for the given platform.
 * @param {NodeJS.Platform} [platform=process.platform]
 * @returns {string}
 */
export function managedSettingsPath(platform = process.platform) {
  switch (platform) {
    case "darwin":
      return "/Library/Application Support/ClaudeCode/managed-settings.json";
    case "win32":
      return "C:\\ProgramData\\ClaudeCode\\managed-settings.json";
    case "linux":
    default:
      // Linux + WSL
      return "/etc/claude-code/managed-settings.json";
  }
}

/**
 * Absolute path to the enterprise/managed CLAUDE.md (org-wide guidance memory).
 * NOTE: on Windows this lives under Program Files, NOT the ProgramData settings dir.
 * @param {NodeJS.Platform} [platform=process.platform]
 */
export function managedClaudeMdPath(platform = process.platform) {
  switch (platform) {
    case "darwin":
      return "/Library/Application Support/ClaudeCode/CLAUDE.md";
    case "win32":
      return "C:\\Program Files\\ClaudeCode\\CLAUDE.md";
    case "linux":
    default:
      return "/etc/claude-code/CLAUDE.md";
  }
}

/** Per-user settings path (~/.claude/settings.json). */
export function userSettingsPath() {
  return join(homedir(), ".claude", "settings.json");
}

/** Project-scope settings path for a repo root. */
export function projectSettingsPath(repoRoot) {
  return join(repoRoot, ".claude", "settings.json");
}

/** True when writing the managed path requires elevation on this platform. */
export function managedPathNeedsElevation(platform = process.platform) {
  // All three managed locations are root/admin-owned by design.
  return platform === "darwin" || platform === "linux" || platform === "win32";
}
