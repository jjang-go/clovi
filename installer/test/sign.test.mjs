import { test } from "node:test";
import assert from "node:assert/strict";
import { keygen, signPolicy, verifyBundle, canonicalize, keyIdOf } from "../src/sign.mjs";

const POLICY = { env: { ANTHROPIC_MODEL: "claude-opus-4-8" }, permissions: { deny: ["Bash(rm -rf /:*)"] } };

test("a freshly signed bundle verifies against its public key", () => {
  const { privatePem, publicPem, keyId } = keygen();
  const bundle = signPolicy(POLICY, privatePem);
  assert.equal(bundle.keyId, keyId);
  const res = verifyBundle(bundle, publicPem);
  assert.equal(res.ok, true);
  assert.deepEqual(res.policy, POLICY);
});

test("a tampered policy is rejected", () => {
  const { privatePem, publicPem } = keygen();
  const bundle = signPolicy(POLICY, privatePem);
  bundle.policy.env.ANTHROPIC_MODEL = "evil-model"; // tamper after signing
  const res = verifyBundle(bundle, publicPem);
  assert.equal(res.ok, false);
});

test("verification fails against a different (untrusted) key", () => {
  const signer = keygen();
  const attacker = keygen();
  const bundle = signPolicy(POLICY, signer.privatePem);
  const res = verifyBundle(bundle, attacker.publicPem);
  assert.equal(res.ok, false);
  assert.match(res.reason, /keyId mismatch/);
});

test("canonicalize is stable regardless of key insertion order", () => {
  assert.equal(canonicalize({ a: 1, b: 2 }), canonicalize({ b: 2, a: 1 }));
});

test("keyIdOf is deterministic for the same key", () => {
  const { publicPem } = keygen();
  assert.equal(keyIdOf(publicPem), keyIdOf(publicPem));
});
