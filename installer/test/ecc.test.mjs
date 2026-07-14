import { test } from "node:test";
import assert from "node:assert/strict";
import { eccInstallNpxArgs, userScopeHasEcc } from "../src/ecc.mjs";

test("eccInstallNpxArgs scopes the claude install to rules-core only", () => {
  // Arrange / Act
  const args = eccInstallNpxArgs();

  // Assert — rules-core avoids duplicating plugin-provided agents/commands
  assert.deepEqual(args, [
    "--yes",
    "--package=ecc-universal",
    "ecc-install",
    "--target",
    "claude",
    "--modules",
    "rules-core",
  ]);
});

test("userScopeHasEcc is true when ecc@clovi is enabled", () => {
  assert.equal(userScopeHasEcc({ enabledPlugins: { "ecc@clovi": true } }), true);
});

test("userScopeHasEcc is false when ecc is absent, disabled, or settings empty", () => {
  assert.equal(userScopeHasEcc({}), false);
  assert.equal(userScopeHasEcc(undefined), false);
  assert.equal(userScopeHasEcc({ enabledPlugins: { "clovi@clovi": true } }), false);
  assert.equal(userScopeHasEcc({ enabledPlugins: { "ecc@clovi": false } }), false);
});
