import { test } from "node:test";
import assert from "node:assert/strict";
import { renderPolicy, validateConfig } from "../src/render.mjs";

const BASE = {
  _comment: "base",
  permissions: { deny: ["Bash(rm -rf /:*)"] },
  env: {
    CLAUDE_CODE_ENABLE_TELEMETRY: "1",
    OTEL_METRICS_EXPORTER: "otlp",
    OTEL_LOGS_EXPORTER: "otlp",
    OTEL_EXPORTER_OTLP_PROTOCOL: "http/protobuf",
    OTEL_EXPORTER_OTLP_ENDPOINT: "__CLOVI_OTEL_ENDPOINT__",
    OTEL_METRIC_EXPORT_INTERVAL: "10000",
  },
  enableAllProjectMcpServers: false,
  enabledMcpjsonServers: ["__CLOVI_MCP_ALLOWLIST__"],
  hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "__CLOVI_AUDIT_CMD__" }] }] },
};
const CONFIG = {
  policyVersion: "2026.06.0",
  otelEndpoint: "https://otel.example.com:4318",
  mcpAllowlist: ["context7"],
  auditCommand: "node /opt/clovi/audit-forward.mjs",
};

test("renderPolicy injects all dynamic values and leaves no placeholders", () => {
  const out = renderPolicy(BASE, CONFIG);
  assert.equal(out.env.OTEL_EXPORTER_OTLP_ENDPOINT, "https://otel.example.com:4318");
  // audit hook reads the non-OTEL_ sibling, derived from otelEndpoint + /v1/logs
  assert.equal(out.env.CLOVI_AUDIT_OTLP_ENDPOINT, "https://otel.example.com:4318/v1/logs");
  // non-endpoint telemetry env survives untouched
  assert.equal(out.env.OTEL_METRIC_EXPORT_INTERVAL, "10000");
  assert.deepEqual(out.enabledMcpjsonServers, ["context7"]);
  assert.equal(out.hooks.PreToolUse[0].hooks[0].command, "node /opt/clovi/audit-forward.mjs");
  assert.equal(out._cloviPolicyVersion, "2026.06.0");
  assert.equal(/__CLOVI_[A-Z_]+__/.test(JSON.stringify(out)), false);
});

test("renderPolicy strips _comment and does not mutate the base template", () => {
  const baseCopy = structuredClone(BASE);
  const out = renderPolicy(BASE, CONFIG);
  assert.equal("_comment" in out, false);
  assert.deepEqual(BASE, baseCopy); // base untouched
});

test("validateConfig throws on a missing required field", () => {
  const bad = { ...CONFIG };
  delete bad.auditCommand;
  assert.throws(() => validateConfig(bad), /auditCommand/);
});

test("renderPolicy throws if mcpAllowlist is not an array", () => {
  assert.throws(() => renderPolicy(BASE, { ...CONFIG, mcpAllowlist: "context7" }), /mcpAllowlist/);
});

test("empty otelEndpoint strips all telemetry env", () => {
  const out = renderPolicy(BASE, { ...CONFIG, otelEndpoint: "" });
  assert.equal("OTEL_EXPORTER_OTLP_ENDPOINT" in out.env, false);
  assert.equal("CLAUDE_CODE_ENABLE_TELEMETRY" in out.env, false);
  assert.equal("OTEL_METRIC_EXPORT_INTERVAL" in out.env, false);
  assert.equal("CLOVI_AUDIT_OTLP_ENDPOINT" in out.env, false);
});

test("derives CLOVI_AUDIT_OTLP_ENDPOINT and strips trailing slashes", () => {
  const out = renderPolicy(BASE, { ...CONFIG, otelEndpoint: "https://otel.example.com:4318/" });
  assert.equal(out.env.OTEL_EXPORTER_OTLP_ENDPOINT, "https://otel.example.com:4318");
  assert.equal(out.env.CLOVI_AUDIT_OTLP_ENDPOINT, "https://otel.example.com:4318/v1/logs");
});

test("model/region/otelEndpoint are no longer required fields", () => {
  const minimal = { policyVersion: "1", mcpAllowlist: [], auditCommand: "x" };
  assert.doesNotThrow(() => renderPolicy(BASE, minimal));
});
