#!/usr/bin/env node
// Idempotently inject the shared team CLAUDE_CODE_OAUTH_TOKEN into a system zsh
// env file (default /etc/zsh/zshenv), co-located with the telemetry env block
// (see docs/08). One shared token then serves every current + future user with
// no interactive login. The token is read from STDIN (never argv) so it is not
// exposed via `ps` or shell history. Re-running replaces the managed block, so
// rotation is just a re-run. Writing /etc/zsh/zshenv requires root.

import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

export const BLOCK_START = "# >>> clovi claude-auth (managed; do not edit) >>>";
export const BLOCK_END = "# <<< clovi claude-auth <<<";

// Remove any prior managed block (delimited by the markers), leaving every other
// line — e.g. the telemetry block — untouched.
export function stripBlock(content) {
  const out = [];
  let inBlock = false;
  for (const line of content.split("\n")) {
    if (line.trim() === BLOCK_START) {
      inBlock = true;
      continue;
    }
    if (line.trim() === BLOCK_END) {
      inBlock = false;
      continue;
    }
    if (!inBlock) out.push(line);
  }
  return out.join("\n");
}

// Trim and validate the token. Restrict to the setup-token charset so the value
// is safe to embed verbatim in a single-quoted shell assignment (no injection).
export function validateToken(raw) {
  const token = (raw ?? "").trim();
  if (!token) throw new Error("empty token on stdin (pipe the `claude setup-token` value in)");
  if (!/^[A-Za-z0-9._-]+$/.test(token)) {
    throw new Error("token has unexpected characters; expected setup-token output ([A-Za-z0-9._-])");
  }
  return token;
}

// Pure content transform: existing file text + token -> file text with a fresh
// managed block appended. Idempotent: any existing block is stripped first.
export function upsertTokenBlock(currentContent, token) {
  const cleaned = stripBlock(currentContent).replace(/\n+$/, "");
  const head = cleaned ? cleaned + "\n\n" : "";
  return (
    head +
    [
      BLOCK_START,
      `export CLAUDE_CODE_OAUTH_TOKEN='${token}'`,
      "typeset -r CLAUDE_CODE_OAUTH_TOKEN",
      BLOCK_END,
      "",
    ].join("\n")
  );
}

function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--file");
  const file = i >= 0 ? args[i + 1] : "/etc/zsh/zshenv";
  const dryRun = args.includes("--dry-run");

  let token;
  try {
    token = validateToken(readFileSync(0, "utf8")); // fd 0 = stdin
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }

  let current = "";
  try {
    current = readFileSync(file, "utf8");
  } catch {
    /* file may not exist yet */
  }
  const next = upsertTokenBlock(current, token);
  const masked = `…${token.slice(-4)}`;

  if (dryRun) {
    const action = current.includes(BLOCK_START) ? "replaced" : "added";
    console.log(`(dry-run) would write ${file}; managed block ${action}; token ${masked}.`);
    return;
  }

  try {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, next, { mode: 0o644 });
    renameSync(tmp, file);
  } catch (e) {
    console.error(`error: cannot write ${file}: ${e.message}\n  (writing /etc/zsh/zshenv requires root)`);
    process.exit(1);
  }
  console.log(`✓ ${file} updated — CLAUDE_CODE_OAUTH_TOKEN ${masked} (read-only). New shells inherit it; no per-user login.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
