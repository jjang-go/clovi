// Ed25519 signing/verification for the managed-policy supply chain.
// No external tools: uses node:crypto only. IT signs a rendered policy into an
// immutable bundle; every machine verifies the bundle against a trusted public
// key BEFORE writing it to the managed path. Pure functions — callers do I/O.

import { createHash, generateKeyPairSync, sign as cryptoSign, verify as cryptoVerify, createPublicKey } from "node:crypto";

/** Deterministic JSON (sorted keys) so signatures are stable across machines. */
export function canonicalize(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + canonicalize(value[k]))
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Short, stable id for a public key (SPKI PEM). */
export function keyIdOf(publicKeyPem) {
  return createHash("sha256").update(publicKeyPem).digest("hex").slice(0, 16);
}

/** Generate an Ed25519 keypair as PEM strings. Private = IT only; public = distributed. */
export function keygen() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  return {
    privatePem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicPem,
    keyId: keyIdOf(publicPem),
  };
}

/**
 * Sign a rendered policy object into a self-describing bundle.
 * @param {object} policy rendered managed-settings object
 * @param {string} privateKeyPem PKCS8 Ed25519 private key PEM
 */
export function signPolicy(policy, privateKeyPem) {
  const publicPem = createPublicKey(privateKeyPem).export({ type: "spki", format: "pem" }).toString();
  const data = Buffer.from(canonicalize(policy));
  const signature = cryptoSign(null, data, privateKeyPem).toString("base64");
  return { _cloviSignedPolicy: 1, algo: "ed25519", keyId: keyIdOf(publicPem), policy, signature };
}

/**
 * Verify a bundle against a trusted public key.
 * @returns {{ok: boolean, reason?: string, policy?: object}}
 */
export function verifyBundle(bundle, trustedPublicKeyPem) {
  if (!bundle || bundle._cloviSignedPolicy !== 1 || bundle.algo !== "ed25519") {
    return { ok: false, reason: "not a clovi ed25519 signed-policy bundle" };
  }
  const trustedId = keyIdOf(trustedPublicKeyPem);
  if (bundle.keyId !== trustedId) {
    return { ok: false, reason: `keyId mismatch (bundle=${bundle.keyId} trusted=${trustedId})` };
  }
  let ok = false;
  try {
    ok = cryptoVerify(null, Buffer.from(canonicalize(bundle.policy)), trustedPublicKeyPem, Buffer.from(bundle.signature, "base64"));
  } catch {
    ok = false;
  }
  return ok ? { ok: true, policy: bundle.policy } : { ok: false, reason: "signature verification failed" };
}
