---
description: Pull the latest clovi + ecc plugin content (staged, not silent-forced) and verify scopes afterward.
argument-hint: "[--check | --pin <version>]"
---

# /clovi:update

Updates the clovi harness and the upstream ecc plugin from the internal marketplace.

**Principle:** plugin *code* is updated explicitly and in stages — never silently force-applied. Managed *policy* (config) is a separate concern handled by MDM (see `/clovi:doctor`).

## Steps

1. **Refresh the marketplace catalog.** Run the marketplace update so the latest `clovi` and `ecc` entries are known:
   ```bash
   claude plugin marketplace update clovi
   ```
2. **Update the plugins.** Update both plugins from the clovi marketplace:
   ```bash
   claude plugin update clovi@clovi
   claude plugin update ecc@clovi
   ```
   - If `--pin <version>` was passed, install that exact version instead of latest and record it as the team-pinned version.
   - If `--check` was passed, only report available updates; do not apply.
3. **Verify.** Immediately run `/clovi:doctor` to confirm all three scopes are healthy after the update and that nothing regressed.
4. **Report.** Summarize: previous vs new version for `clovi` and `ecc`, and any doctor warnings.

## Notes

- This command does NOT touch the managed-policy scope (`managed-settings.json`). That is delivered by MDM and reported on by `/clovi:doctor`.
- For fleet-wide rollout, update a pilot group first, confirm `/clovi:doctor` is clean, then widen.
