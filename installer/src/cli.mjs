#!/usr/bin/env node
// clovi-harness CLI. Bootstraps user/project scopes and injects the managed
// policy. The managed-policy commands are intended for IT/MDM use, not daily
// developer use. Every mutation is backed up and the policy command is dry-run
// by default.

import { readFileSync, writeFileSync, appendFileSync, copyFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { homedir, hostname } from "node:os";
import { createInterface } from "node:readline";
import {
  managedSettingsPath,
  managedClaudeMdPath,
  userSettingsPath,
  projectSettingsPath,
  managedPathNeedsElevation,
} from "./paths.mjs";
import { renderPolicy } from "./render.mjs";
import { keygen, signPolicy, verifyBundle } from "./sign.mjs";
import { deepMerge } from "./merge.mjs";
import { eccInstallNpxArgs, userScopeHasEcc } from "./ecc.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const POLICY_DIR = resolve(HERE, "../../policy");
const MARKETPLACE = { source: { source: "git", url: "https://github.com/jjang-go/clovi.git" } };

// ---------- small helpers ----------
const readJson = (p, fb = undefined) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return fb;
  }
};
const writeJsonAtomic = (p, obj) => {
  mkdirSync(dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n");
  // copy+remove instead of rename to stay safe across filesystem boundaries
  copyFileSync(tmp, p);
  rmSync(tmp, { force: true });
};
const log = (...m) => console.log(...m);
const die = (msg) => {
  console.error(`error: ${msg}`);
  process.exit(1);
};
const hasFlag = (args, f) => args.includes(f);
function argValue(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}
function isElevated() {
  if (process.platform === "win32") return true; // best-effort; rely on MDM/admin shell
  return typeof process.getuid === "function" && process.getuid() === 0;
}

// Yes/No prompt. Non-TTY returns false (safe default) so it never hangs in CI.
function confirm(question) {
  if (!process.stdin.isTTY) return Promise.resolve(false);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(`${question} [y/N] `, (a) => {
      rl.close();
      resolve(/^y(es)?$/i.test(a.trim()));
    })
  );
}

// Auto-elevate on macOS/Linux by re-running the exact same command under sudo.
function reexecWithSudo() {
  log("elevating with sudo…");
  const r = spawnSync("sudo", [process.execPath, ...process.argv.slice(1)], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}

// Fallback model (no MDM): append-only audit trail IT can collect/forward.
const AUDIT_PATH = join(homedir(), ".claude", "clovi", "policy-audit.jsonl");
function auditLog(event) {
  try {
    mkdirSync(dirname(AUDIT_PATH), { recursive: true });
    appendFileSync(AUDIT_PATH, JSON.stringify({ ts: new Date().toISOString(), host: hostname(), ...event }) + "\n");
  } catch {
    /* audit is best-effort; never block */
  }
}

// ---------- subcommands ----------
function cmdInstall() {
  const p = userSettingsPath();
  const next = deepMerge(readJson(p, {}), {
    extraKnownMarketplaces: { clovi: MARKETPLACE },
    enabledPlugins: { "clovi@clovi": true, "ecc@clovi": true },
  });
  writeJsonAtomic(p, next);
  log(`✓ user scope updated: ${p}`);
  log(`  marketplace 'clovi' registered; plugins clovi@clovi, ecc@clovi enabled.`);
  log(`  Next: restart Claude Code, then run /clovi:doctor.`);
}

function cmdInit(args) {
  const withEcc = hasFlag(args, "--with-ecc");

  const tpl = readJson(resolve(HERE, "../../templates/project-settings.json"), {
    enabledPlugins: { "clovi@clovi": true },
  });
  if (withEcc) tpl.enabledPlugins = { ...tpl.enabledPlugins, "ecc@clovi": true };
  const p = projectSettingsPath(process.cwd());
  writeJsonAtomic(p, deepMerge(readJson(p, {}), tpl));
  log(`✓ project scope written: ${p} (commit this).`);

  if (!withEcc) return;
  // New servers / freshly-added accounts start empty, so --with-ecc also makes
  // ECC usable for that user without a separate `install` run: enable the
  // plugin at user scope (idempotent), then lay down the rules layer.
  ensureUserScopeEcc();
  installEccRules();
}

// Enable the ecc plugin at user scope only when it is missing. The plugin
// delivers ECC agents/skills/commands; the marketplace must be registered for
// the `ecc@clovi` id to resolve.
function ensureUserScopeEcc() {
  const p = userSettingsPath();
  const cur = readJson(p, {});
  if (userScopeHasEcc(cur)) {
    log(`  user scope already enables ecc@clovi; left as-is.`);
    return;
  }
  writeJsonAtomic(
    p,
    deepMerge(cur, {
      extraKnownMarketplaces: { clovi: MARKETPLACE },
      enabledPlugins: { "ecc@clovi": true },
    })
  );
  log(`✓ user scope updated: ${p} (marketplace 'clovi' + ecc@clovi enabled).`);
}

// Install ONLY the ECC rules layer (~/.claude/rules/ecc) via the upstream
// installer. agents/skills/commands come from the ecc@clovi plugin, so we scope
// to rules-core to avoid installing them again as loose files. Best-effort:
// a failure warns instead of aborting init (mirrors `update`).
function installEccRules() {
  const npxArgs = eccInstallNpxArgs();
  log(`  installing ECC rules layer: npx ${npxArgs.join(" ")}`);
  const r = spawnSync("npx", npxArgs, { stdio: "inherit" });
  if (r.status === 0) {
    log(`✓ ECC rules installed under ~/.claude/rules/ecc.`);
  } else {
    log(`  (warn) ecc rules install exited ${r.status}; is npx/network available? re-run: npx ${npxArgs.join(" ")}`);
  }
}

function cmdUpdate(args) {
  const cmds = [
    ["claude", ["plugin", "marketplace", "update", "clovi"]],
    ["claude", ["plugin", "update", "clovi@clovi"]],
    ["claude", ["plugin", "update", "ecc@clovi"]],
  ];
  if (hasFlag(args, "--check")) {
    log("Update check — run these to apply:");
    for (const [c, a] of cmds) log(`  ${c} ${a.join(" ")}`);
    return;
  }
  for (const [c, a] of cmds) {
    const r = spawnSync(c, a, { stdio: "inherit" });
    if (r.status !== 0) log(`  (warn) '${c} ${a.join(" ")}' exited ${r.status}; is the Claude CLI on PATH?`);
  }
}

function loadRenderedPolicy(args) {
  const explicit = argValue(args, "--config");
  const configPath = explicit || join(POLICY_DIR, "company.config.json");
  if (!existsSync(configPath)) {
    const example = join(POLICY_DIR, "company.config.example.json");
    if (!explicit && existsSync(example)) {
      copyFileSync(example, configPath);
      log(`(note) created ${configPath} from example — edit real values (model/region/otel/audit) before production use.`);
    } else {
      die(`company config not found: ${configPath}\n  copy policy/company.config.example.json and fill it in.`);
    }
  }
  return renderPolicy(readJson(join(POLICY_DIR, "managed-settings.base.json")), readJson(configPath));
}

// Trusted public key for signature verification: --pubkey > env > default path.
function resolveTrustedPubkey(args) {
  const p =
    argValue(args, "--pubkey") ||
    process.env.CLOVI_POLICY_PUBKEY ||
    join(POLICY_DIR, "keys", "policy-public.pem");
  return existsSync(p) ? { pem: readFileSync(p, "utf8"), path: p } : null;
}

// Decide what policy to apply. If a trusted key is configured, a verified signed
// --bundle is REQUIRED; otherwise (no key) fall back to an unsigned local render.
function resolvePolicyForApply(args) {
  const bundlePath = argValue(args, "--bundle");
  const pub = resolveTrustedPubkey(args);
  if (bundlePath) {
    if (!pub) die("--bundle given but no trusted public key (--pubkey or CLOVI_POLICY_PUBKEY).");
    const res = verifyBundle(readJson(bundlePath), pub.pem);
    if (!res.ok) {
      auditLog({ action: "verify-signature", status: "rejected", reason: res.reason });
      die(`signature verification failed: ${res.reason}`);
    }
    auditLog({ action: "verify-signature", status: "ok", version: res.policy._cloviPolicyVersion });
    return res.policy;
  }
  if (pub) die(`trusted key present (${pub.path}); apply requires a signed --bundle (run: policy sign).`);
  log("(warning) no trusted public key configured; applying UNSIGNED rendered policy.");
  return loadRenderedPolicy(args);
}

// Return a copy of the policy with all telemetry/OTEL env removed (immutable).
// Used when no OTEL collector exists, so we don't force telemetry at a dead endpoint.
const TELEMETRY_KEYS = [
  "CLAUDE_CODE_ENABLE_TELEMETRY",
  "OTEL_METRICS_EXPORTER",
  "OTEL_LOGS_EXPORTER",
  "OTEL_EXPORTER_OTLP_PROTOCOL",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
];
function stripTelemetry(policy) {
  const env = { ...policy.env };
  for (const k of TELEMETRY_KEYS) delete env[k];
  return { ...policy, env };
}

async function cmdPolicy(args) {
  const sub = args[0];
  const overridePath = argValue(args, "--path"); // testing/custom location
  const target = overridePath || managedSettingsPath();
  const interactive = hasFlag(args, "--interactive") || hasFlag(args, "-i");
  if (sub === "keygen") {
    const dir = argValue(args, "--out-dir") || join(POLICY_DIR, "keys");
    const { privatePem, publicPem, keyId } = keygen();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "policy-private.pem"), privatePem, { mode: 0o600 });
    writeFileSync(join(dir, "policy-public.pem"), publicPem);
    log(`✓ Ed25519 keypair written to ${dir} (keyId ${keyId}).`);
    log(`  Keep policy-private.pem secret (IT/signing only). Distribute policy-public.pem with the CLI.`);
    return;
  }
  if (sub === "sign") {
    const keyPath = argValue(args, "--key") || join(POLICY_DIR, "keys", "policy-private.pem");
    if (!existsSync(keyPath)) die(`private key not found: ${keyPath} (run: policy keygen)`);
    const rendered = loadRenderedPolicy(args);
    const bundle = signPolicy(rendered, readFileSync(keyPath, "utf8"));
    const out = argValue(args, "--out") || join(POLICY_DIR, "managed-settings.signed.json");
    writeJsonAtomic(out, bundle);
    log(`✓ signed policy v${rendered._cloviPolicyVersion} -> ${out} (keyId ${bundle.keyId}).`);
    log(`  Deploy with: sudo clovi-harness policy install --bundle ${out} --apply`);
    return;
  }
  if (sub === "status") {
    const deployed = readJson(target);
    if (!deployed) return log(`no managed policy deployed at ${target}`);
    const config = readJson(argValue(args, "--config") || join(POLICY_DIR, "company.config.json"), {});
    const drift = deployed._cloviPolicyVersion !== config.policyVersion;
    log(`deployed: ${deployed._cloviPolicyVersion ?? "?"} | expected: ${config.policyVersion ?? "?"}`);
    log(drift ? "⚠ DRIFT — redeploy with: clovi-harness policy install --apply" : "✓ in sync");
    return;
  }
  if (sub === "verify") {
    // Fallback enforcement: detect drift, record to audit trail, optionally
    // re-apply when elevated. Exits non-zero on drift so schedulers/hooks react.
    const deployed = readJson(target);
    const config = readJson(argValue(args, "--config") || join(POLICY_DIR, "company.config.json"), {});
    const expected = config.policyVersion ?? null;
    const status = !deployed ? "missing" : deployed._cloviPolicyVersion !== expected ? "drift" : "ok";
    auditLog({ action: "verify", status, deployed: deployed?._cloviPolicyVersion ?? null, expected });
    log(`policy ${status} (deployed=${deployed?._cloviPolicyVersion ?? "none"} expected=${expected ?? "?"})`);
    if (status !== "ok" && hasFlag(args, "--reapply")) {
      if (managedPathNeedsElevation() && !isElevated()) {
        log("  drift detected; re-apply needs root/admin (reported to audit).");
        process.exit(2);
      }
      const rendered = resolvePolicyForApply(args);
      if (existsSync(target)) copyFileSync(target, `${target}.bak`);
      writeJsonAtomic(target, rendered);
      auditLog({ action: "reapply", status: "applied", version: rendered._cloviPolicyVersion });
      log(`  ✓ re-applied v${rendered._cloviPolicyVersion}`);
      return;
    }
    if (status !== "ok") process.exit(2);
    return;
  }
  if (sub === "uninstall") {
    if (managedPathNeedsElevation() && !isElevated()) die("policy uninstall requires root/admin.");
    const bak = `${target}.bak`;
    if (existsSync(bak)) {
      copyFileSync(bak, target);
      log(`✓ restored previous policy from ${bak}`);
    } else {
      rmSync(target, { force: true });
      log(`✓ removed ${target}`);
    }
    return;
  }
  // default: install — ONE command sets everything up (creates the OS dir + file).
  if (interactive) {
    const cfgMissing = !argValue(args, "--config") && !existsSync(join(POLICY_DIR, "company.config.json"));
    if (cfgMissing && !(await confirm("No company.config.json — create it from the example?"))) return log("aborted.");
    const unsigned = !resolveTrustedPubkey(args) && !argValue(args, "--bundle");
    if (unsigned && !(await confirm("No trusted public key set — apply an UNSIGNED policy?"))) return log("aborted.");
  }
  let rendered = resolvePolicyForApply(args);

  // OTEL/telemetry opt-out. Skipped for signed bundles (must stay byte-identical).
  const usingBundle = !!argValue(args, "--bundle");
  let dropTelemetry = hasFlag(args, "--no-telemetry");
  if (usingBundle) {
    if (dropTelemetry) log("  (note) --no-telemetry ignored: a signed bundle is immutable.");
  } else {
    if (interactive && !dropTelemetry) {
      const ep = rendered.env?.OTEL_EXPORTER_OTLP_ENDPOINT || "none";
      dropTelemetry = !(await confirm(`Enable OTEL telemetry? (endpoint: ${ep})`));
    }
    if (dropTelemetry) {
      rendered = stripTelemetry(rendered);
      log("  telemetry/OTEL disabled in this policy.");
    }
  }

  if (hasFlag(args, "--dry-run")) {
    log(`target: ${target}`);
    log(JSON.stringify(rendered, null, 2));
    return log("\n(dry-run) omit --dry-run to apply.");
  }
  if (interactive) {
    log(`Target: ${target}${existsSync(target) ? " (existing file will be backed up to .bak)" : ""}`);
    if (!(await confirm("Write managed policy now?"))) return log("aborted.");
  }
  // Elevation only matters for the real OS-owned location, not a --path override.
  const needsElevation = !overridePath && managedPathNeedsElevation();
  if (needsElevation && !isElevated()) {
    if (process.platform === "win32") die(`run in an Administrator PowerShell to write ${target}`);
    if (interactive && !(await confirm("Elevate with sudo to write the system path?"))) return log("aborted.");
    return reexecWithSudo(); // auto-elevate on macOS/Linux
  }
  mkdirSync(dirname(target), { recursive: true }); // create /etc/claude-code, etc.
  if (existsSync(target)) copyFileSync(target, `${target}.bak`);
  writeJsonAtomic(target, rendered);
  auditLog({ action: "install", status: "applied", version: rendered._cloviPolicyVersion, path: target });
  log(`✓ managed policy deployed -> ${target} (v${rendered._cloviPolicyVersion}). Backup: ${target}.bak`);

  // Optional companion: org-wide CLAUDE.md guidance (separate OS path; Windows differs).
  if (!overridePath && !hasFlag(args, "--no-claude-md")) {
    const src = join(POLICY_DIR, "company-claude.md");
    if (existsSync(src)) {
      const dest = managedClaudeMdPath();
      const ok = !interactive || (await confirm(`Also deploy org CLAUDE.md guidance to ${dest}?`));
      if (ok) {
        mkdirSync(dirname(dest), { recursive: true });
        if (existsSync(dest)) copyFileSync(dest, `${dest}.bak`);
        copyFileSync(src, dest);
        auditLog({ action: "claude-md", status: "applied", path: dest });
        log(`✓ org CLAUDE.md deployed -> ${dest}`);
      }
    }
  }
}

function cmdDoctor(args) {
  const user = readJson(userSettingsPath(), {});
  const project = readJson(projectSettingsPath(process.cwd()), {});
  const managed = readJson(managedSettingsPath());
  const report = {
    user: {
      marketplaceRegistered: Boolean(user.extraKnownMarketplaces?.clovi),
      cloviEnabled: Boolean(user.enabledPlugins?.["clovi@clovi"]),
    },
    project: { enabledPlugins: project.enabledPlugins ?? null },
    managed: {
      present: Boolean(managed),
      policyVersion: managed?._cloviPolicyVersion ?? null,
      hasDeny: Array.isArray(managed?.permissions?.deny),
      hasAuditHook: Boolean(managed?.hooks?.PreToolUse?.length),
    },
  };
  if (hasFlag(args, "--json")) return log(JSON.stringify(report, null, 2));
  log("clovi doctor");
  log(`  user   : marketplace=${report.user.marketplaceRegistered} clovi=${report.user.cloviEnabled}`);
  log(`  project: plugins=${JSON.stringify(report.project.enabledPlugins)}`);
  log(`  managed: present=${report.managed.present} v=${report.managed.policyVersion} deny=${report.managed.hasDeny} audit=${report.managed.hasAuditHook}`);
}

// ---------- dispatch ----------
const [cmd, ...rest] = process.argv.slice(2);
const table = { install: cmdInstall, init: cmdInit, update: cmdUpdate, policy: cmdPolicy, doctor: cmdDoctor };
if (!cmd || cmd === "--help" || cmd === "-h" || !table[cmd]) {
  log("clovi-harness <command>");
  log("  install            bootstrap user scope (marketplace + plugins)");
  log("  init [--with-ecc]  write project-scope .claude/settings.json");
  log("                     --with-ecc also enables ecc@clovi at user scope (if missing) + installs the ECC rules layer");
  log("  update [--check]   pull latest clovi + ecc plugins");
  log("  doctor [--json]    diagnose all three scopes");
  log("  policy <keygen|sign|install|verify|status|uninstall> [opts]   (root/admin for apply)");
  log("    keygen [--out-dir d]                 generate Ed25519 signing keypair (IT)");
  log("    sign [--config c] [--key k] [--out o] render + sign policy into a bundle (IT)");
  log("    install [-i] [--no-telemetry] [--no-claude-md] [--bundle b] [--pubkey p] [--dry-run] [--path p]   deploy policy (+org CLAUDE.md)");
  log("    verify [--reapply]                   drift check + audit (exits 2 on drift)");
  const isHelp = !cmd || cmd === "--help" || cmd === "-h";
  process.exit(isHelp ? 0 : 1);
}
try {
  await table[cmd](rest);
} catch (e) {
  die(e.message);
}
