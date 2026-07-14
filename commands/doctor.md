---
description: Diagnose all three Claude Code scopes (user, project, managed policy) and report governance drift.
argument-hint: "[--json]"
---

# /clovi:doctor

Health check across the three configuration scopes the clovi harness manages.

## Checks

1. **User scope** (`~/.claude/settings.json`)
   - clovi marketplace registered? (`clovi` in known marketplaces)
   - `clovi` and `ecc` plugins enabled and on expected/pinned versions?
2. **Project scope** (`<repo>/.claude/settings.json`)
   - `enabledPlugins` includes `clovi@clovi` (and `ecc@clovi` if expected)?
   - Project hooks/permissions present and well-formed?
3. **Managed policy scope** (`managed-settings.json`, OS-specific path)
   - File present at the OS path (Linux `/etc/claude-code/`, macOS `/Library/Application Support/ClaudeCode/`, Windows `C:\ProgramData\ClaudeCode\`)?
   - Required governance keys present: `permissions.deny`, MCP allowlist, telemetry env, model/region env, audit hook?
   - **Drift:** does the on-disk policy match the expected company policy version/hash? Report mismatch.

## Behavior

- Read-only. Never edits the managed-policy file (that is MDM's job).
- For each check emit: PASS / WARN / FAIL with a one-line remedy.
- On managed-policy drift in a fleet WITHOUT MDM enforcement, recommend re-running the installer's `policy` sync and flag for audit reporting.
- With `--json`, also run `npx clovi-harness doctor --json` and include its structured output.

## Output

A compact table: scope · check · status · remedy. End with an overall verdict (HEALTHY / WARNINGS / BROKEN).
