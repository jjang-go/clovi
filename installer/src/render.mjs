// Render a deployable managed-settings.json from the base template + company config.
// Pure function: callers pass already-parsed JSON. Immutable (returns a new object).

// otelEndpoint is OPTIONAL (drives telemetry; empty => all OTEL env dropped).
const REQUIRED = ["policyVersion", "mcpAllowlist", "auditCommand"];
const TELEMETRY_KEYS = [
  "CLAUDE_CODE_ENABLE_TELEMETRY",
  "OTEL_METRICS_EXPORTER",
  "OTEL_LOGS_EXPORTER",
  "OTEL_EXPORTER_OTLP_PROTOCOL",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_METRIC_EXPORT_INTERVAL",
  // Non-OTEL_ var: Claude strips OTEL_* from subprocess (hook) env, so the audit
  // hook cannot read OTEL_EXPORTER_OTLP_ENDPOINT. This sibling var survives and
  // tells audit-forward.mjs where to POST. Derived from otelEndpoint below.
  "CLOVI_AUDIT_OTLP_ENDPOINT",
];

/** Validate the company config, throwing with a clear message on the first problem. */
export function validateConfig(config) {
  for (const key of REQUIRED) {
    if (config[key] === undefined || config[key] === null) {
      throw new Error(`company.config is missing required field: "${key}"`);
    }
  }
  if (!Array.isArray(config.mcpAllowlist)) {
    throw new Error(`company.config.mcpAllowlist must be an array of server names`);
  }
  return config;
}

/**
 * Produce the final managed-settings object.
 * @param {object} base   parsed managed-settings.base.json
 * @param {object} config parsed company.config.json
 * @returns {object} new, deployable policy object
 */
export function renderPolicy(base, config) {
  validateConfig(config);

  // Deep clone so we never mutate the caller's base template.
  const out = structuredClone(base);
  delete out._comment;

  out.env = { ...out.env };

  // Telemetry is driven by otelEndpoint presence: no endpoint => strip all OTEL env.
  if (config.otelEndpoint) {
    const base = config.otelEndpoint.replace(/\/+$/, "");
    out.env.OTEL_EXPORTER_OTLP_ENDPOINT = base;
    // Audit hook sink endpoint (sibling, non-OTEL_ so it survives subprocess
    // env stripping). Points at the OTLP logs path on the same collector.
    out.env.CLOVI_AUDIT_OTLP_ENDPOINT = base + "/v1/logs";
  } else {
    for (const k of TELEMETRY_KEYS) delete out.env[k];
  }

  out.enabledMcpjsonServers = [...config.mcpAllowlist];

  // Audit hook fires on both Pre and PostToolUse(Bash): command + result.
  for (const phase of ["PreToolUse", "PostToolUse"]) {
    const hook = out.hooks?.[phase]?.[0]?.hooks?.[0];
    if (hook) hook.command = config.auditCommand;
  }

  // Stamp for drift detection by /clovi:doctor.
  out._cloviPolicyVersion = config.policyVersion;

  // Fail loudly if any placeholder survived (means base/config drifted apart).
  const leftover = JSON.stringify(out).match(/__CLOVI_[A-Z_]+__/g);
  if (leftover) {
    throw new Error(`Unresolved policy placeholders: ${[...new Set(leftover)].join(", ")}`);
  }

  return out;
}
