// Pure helpers for the `init --with-ecc` ECC step.
// Kept out of cli.mjs so they unit-test without the CLI's load-time dispatch.

export const ECC_INSTALL_PKG = "ecc-universal";
export const ECC_INSTALL_BIN = "ecc-install";

// npx argv that installs ONLY the ECC rules layer (~/.claude/rules/ecc) for the
// claude target. We scope to `--modules rules-core` on purpose: the ecc@clovi
// plugin already delivers ECC agents/skills/commands, so a full install would
// duplicate them as loose user-scope files. The rules layer is the one piece a
// plugin cannot provide.
export function eccInstallNpxArgs() {
  return [
    "--yes",
    `--package=${ECC_INSTALL_PKG}`,
    ECC_INSTALL_BIN,
    "--target",
    "claude",
    "--modules",
    "rules-core",
  ];
}

// True when user-scope settings already enable the ecc plugin.
export function userScopeHasEcc(userSettings) {
  return Boolean(userSettings?.enabledPlugins?.["ecc@clovi"]);
}
