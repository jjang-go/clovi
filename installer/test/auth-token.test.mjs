import { test } from "node:test";
import assert from "node:assert/strict";
import {
  upsertTokenBlock,
  stripBlock,
  validateToken,
  BLOCK_START,
} from "../../policy/inject-claude-token.mjs";

// A stand-in for the existing telemetry block already in /etc/zsh/zshenv.
const TELEMETRY = `export CLAUDE_CODE_ENABLE_TELEMETRY=1
typeset -r CLAUDE_CODE_ENABLE_TELEMETRY`;

test("upsertTokenBlock appends the auth block and leaves existing content intact", () => {
  const out = upsertTokenBlock(TELEMETRY, "sk-ant-oat01-abc");

  assert.ok(out.includes("export CLAUDE_CODE_ENABLE_TELEMETRY=1")); // telemetry untouched
  assert.ok(out.includes("export CLAUDE_CODE_OAUTH_TOKEN='sk-ant-oat01-abc'"));
  assert.ok(out.includes("typeset -r CLAUDE_CODE_OAUTH_TOKEN")); // read-only lock
});

test("upsertTokenBlock is idempotent and rotation-safe (one block, newest token)", () => {
  const once = upsertTokenBlock(TELEMETRY, "sk-ant-oat01-aaaa");
  const twice = upsertTokenBlock(once, "sk-ant-oat01-bbbb");

  assert.equal(twice.split(BLOCK_START).length - 1, 1); // exactly one block, never duplicated
  assert.ok(twice.includes("'sk-ant-oat01-bbbb'")); // new token wins
  assert.ok(!twice.includes("'sk-ant-oat01-aaaa'")); // old token gone
  assert.ok(twice.includes("export CLAUDE_CODE_ENABLE_TELEMETRY=1")); // telemetry survives rotation
});

test("stripBlock removes only the managed block", () => {
  const withBlock = upsertTokenBlock(TELEMETRY, "sk-ant-oat01-xyz");
  assert.equal(stripBlock(withBlock).replace(/\n+$/, ""), TELEMETRY);
});

test("validateToken trims valid tokens and rejects empty/malformed input", () => {
  assert.equal(validateToken("  sk-ant-oat01-ok \n"), "sk-ant-oat01-ok");
  assert.throws(() => validateToken(""), /empty token/);
  assert.throws(() => validateToken("   "), /empty token/);
  assert.throws(() => validateToken("two tokens"), /unexpected characters/);
  assert.throws(() => validateToken("bad$(whoami)"), /unexpected characters/);
});
