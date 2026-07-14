---
description: Scaffold clovi project-scope settings (.claude/settings.json) into the current repo from the team template.
argument-hint: "[--with-ecc]"
---

# /clovi:init-project

Writes the recommended **project-scope** configuration into the current repository so the whole team shares it via git.

## Steps

1. Detect repo root. Ensure `.claude/` exists.
2. Merge the template `templates/project-settings.json` into `<repo>/.claude/settings.json` (do not clobber existing keys; deep-merge and report conflicts).
   - Ensures `enabledPlugins` includes `clovi@clovi` (and `ecc@clovi` when `--with-ecc`).
3. Leave personal/local overrides to `.claude/settings.local.json` (gitignored) — never write secrets into the shared file.
4. Print the resulting file and remind the user to commit it.

## `--with-ecc`

For fresh servers / newly-added accounts that start with nothing, `--with-ecc` also makes ECC usable for the current user without a separate `install` run:

- Enables `ecc@clovi` at **user scope** when it is missing (registers the `clovi` marketplace + flips the plugin on; idempotent — skipped if already enabled).
- Installs the **ECC rules layer** into `~/.claude/rules/ecc` via `npx ecc-universal ecc-install --target claude --modules rules-core`.
  - Scoped to `rules-core` on purpose: the `ecc@clovi` plugin already delivers ECC agents/skills/commands, so a full install would duplicate them as loose files. The rules layer is the one piece a plugin cannot provide.
  - Best-effort: if `npx`/network is unavailable it warns and prints the command to re-run, rather than aborting.

## Notes

- Project scope is for **shared, committable** defaults only. Enforcement lives in the managed-policy scope (MDM), not here.
- Equivalent non-interactive form: `npx clovi-harness init` (add `--with-ecc` for the ECC steps above).
