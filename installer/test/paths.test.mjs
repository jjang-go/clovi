import { test } from "node:test";
import assert from "node:assert/strict";
import { managedSettingsPath, managedClaudeMdPath, managedPathNeedsElevation } from "../src/paths.mjs";

test("managedSettingsPath returns the correct path per platform", () => {
  assert.equal(managedSettingsPath("linux"), "/etc/claude-code/managed-settings.json");
  assert.equal(managedSettingsPath("darwin"), "/Library/Application Support/ClaudeCode/managed-settings.json");
  assert.equal(managedSettingsPath("win32"), "C:\\ProgramData\\ClaudeCode\\managed-settings.json");
});

test("managedClaudeMdPath per platform (Windows uses Program Files, not ProgramData)", () => {
  assert.equal(managedClaudeMdPath("linux"), "/etc/claude-code/CLAUDE.md");
  assert.equal(managedClaudeMdPath("darwin"), "/Library/Application Support/ClaudeCode/CLAUDE.md");
  assert.equal(managedClaudeMdPath("win32"), "C:\\Program Files\\ClaudeCode\\CLAUDE.md");
});

test("unknown platforms fall back to the linux path", () => {
  assert.equal(managedSettingsPath("freebsd"), "/etc/claude-code/managed-settings.json");
});

test("all managed paths require elevation", () => {
  for (const p of ["linux", "darwin", "win32"]) {
    assert.equal(managedPathNeedsElevation(p), true);
  }
});
