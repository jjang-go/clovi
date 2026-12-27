#!/usr/bin/env node
// clovi 명령·상호작용 감사 forwarder (governance).
// 훅 이벤트별 기록:
//   UserPromptSubmit            -> 사용자 지시(프롬프트): 마스킹+길이제한 전문   kind=prompt
//   PreToolUse/PostToolUse      -> 실제 행위(Bash 명령/출력, Write·Edit 파일변경)  kind=tool
//   Stop / SubagentStop         -> Claude 응답 메타(kind=response) +
//                                  이번 턴의 "실패한 도구 호출"(kind=tool_error, failed=true)
//
// 설계 원칙(추천안 C 변형): 의도(prompt)와 행위(tool)는 남기되, 응답 산문 전문은 저장 안 함.
//
// 실패 명령 처리 주의:
//   Claude Code 는 "실패한 Bash" 에 대해 PostToolUse 훅을 발화하지 않는다(pre 만 발화).
//   또한 tool_response 에 exit code 가 없다. 따라서 실패는 Stop 훅에서 transcript 의
//   tool_result(is_error=true) 를 스캔해 잡고, 내용의 "Exit code N" 을 파싱한다.
//   중복 방지: 이미 기록한 tool_use_id 를 seen 파일에 적어 다음 턴에 재기록하지 않는다.
//
// 하드룰: PURE AUDIT. 툴을 막거나 세션을 깨지 않는다 -> 항상 exit 0.

import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir, hostname, userInfo } from "node:os";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const LOG_PATH = process.env.CLOVI_AUDIT_LOG || join(homedir(), ".claude", "clovi", "command-audit.jsonl");
const SEEN_PATH = join(dirname(LOG_PATH), ".seen-tool-errors");
const HTTP_ENDPOINT = process.env.CLOVI_AUDIT_HTTP_ENDPOINT || ""; // empty => dormant
const HTTP_TIMEOUT_MS = Number(process.env.CLOVI_AUDIT_HTTP_TIMEOUT_MS || 1500);
const OUTPUT_MAX = Number(process.env.CLOVI_AUDIT_OUTPUT_MAX || 2000);
const PROMPT_MAX = Number(process.env.CLOVI_AUDIT_PROMPT_MAX || 2000);

/** 키·비밀·개인정보 패턴을 ***종류*** 표시로 가려 감사 로그에 원래 값이 남지 않게 한다.
 *  종류 표시는 sensitiveKinds 가 다시 읽어 알림(Grafana → Slack) 조건으로 쓴다.
 *  구체적인 키 패턴을 먼저 가리고, 일반 비밀(password= 등)은 이미 가린 값(***)이나 변수($)를 건너뛴다. */
const MASKS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "***PRIVATE_KEY***"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "***JWT***"],
  [/(authorization:\s*bearer\s+)\S+/gi, "$1***BEARER_TOKEN***"],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{12,}\b/g, "***AWS_KEY***"],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, "***GH_TOKEN***"],
  [/\bsk-[A-Za-z0-9_-]{20,}/g, "***SK_TOKEN***"],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, "***SLACK_TOKEN***"],
  [/(--?(?:password|token|secret|api[-_]?key|auth)[=\s]+)(?![*$])\S+/gi, "$1***SECRET***"],
  [/(\b[\w-]*(?:password|passwd|secret|token|api[-_]?key)[\w-]*\s*[:=]\s*)(["']?)(?![*$])[^\s"']+\2/gi, "$1$2***SECRET***$2"],
  [/(?<!\d)\d{6}-[1-8]\d{6}(?!\d)/g, "***RRN***"],
  [/(?<!\d)(?:\d{4}[- ]){3}\d{4}(?!\d)/g, "***CARD***"],
  [/(?<!\d)01[016789]-?\d{3,4}-?\d{4}(?!\d)/g, "***PHONE***"],
  [/\b(?![\w.+-]*noreply@)[\w.%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "***EMAIL***"],
];

export function maskSecrets(text) {
  if (typeof text !== "string") return text;
  return MASKS.reduce((t, [re, to]) => t.replace(re, to), text);
}

/** 가린 텍스트들에서 감지 종류(aws_key, rrn …)를 중복 없이 순서대로 돌려준다. */
export function sensitiveKinds(...texts) {
  const kinds = new Set();
  for (const t of texts) {
    if (typeof t !== "string") continue;
    for (const m of t.matchAll(/\*\*\*([A-Z_]+)\*\*\*/g)) kinds.add(m[1].toLowerCase());
  }
  return [...kinds];
}

function truncate(s, max = OUTPUT_MAX) {
  return typeof s === "string" && s.length > max ? s.slice(0, max) + "…[truncated]" : s;
}

function sha12(s) {
  return createHash("sha256").update(typeof s === "string" ? s : "").digest("hex").slice(0, 12);
}

function safe(fn) {
  try { return fn(); } catch { return null; }
}

/** Read all of stdin (best-effort, never throws). */
async function readStdin() {
  try {
    const chunks = [];
    for await (const c of process.stdin) chunks.push(c);
    return Buffer.concat(chunks).toString("utf8");
  } catch {
    return "";
  }
}

/** Bash PostToolUse tool_response -> 마스킹 출력 + 상태(성공 경로). */
function summarizeResponse(resp) {
  if (resp == null) return { output: null, exitCode: null, interrupted: undefined };
  if (typeof resp === "string") return { output: truncate(maskSecrets(resp)), exitCode: null, interrupted: undefined };
  const stdout = typeof resp.stdout === "string" ? resp.stdout : "";
  const stderr = typeof resp.stderr === "string" ? resp.stderr : "";
  const combined = [stdout, stderr].filter(Boolean).join("\n");
  return {
    output: combined ? truncate(maskSecrets(combined)) : null,
    exitCode: resp.exit_code ?? resp.exitCode ?? resp.code ?? null,
    interrupted: resp.interrupted,
  };
}

/** transcript 한 줄의 content(문자열/블록배열)를 텍스트로 평탄화. */
function contentToText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((b) => (typeof b === "string" ? b : (b && b.text) || (b && typeof b.content === "string" ? b.content : ""))).join("");
  }
  return "";
}

/** transcript JSONL 에서 마지막 assistant 텍스트(응답 메타 계산용; 원문 저장 안 함). */
function lastAssistantText(path) {
  if (!path) return "";
  try {
    const lines = readFileSync(path, "utf8").split("\n");
    let text = "";
    for (const line of lines) {
      if (!line) continue;
      let o;
      try { o = JSON.parse(line); } catch { continue; }
      const msg = o.message || o;
      if ((msg.role || o.type) !== "assistant") continue;
      const t = contentToText(msg.content);
      if (t) text = t;
    }
    return text;
  } catch {
    return "";
  }
}

/** transcript 에서 실패한 tool_result(is_error) 를 찾아, 미기록분만 실패 레코드로 반환.
 *  Claude Code 가 실패 Bash 에 PostToolUse 를 발화하지 않으므로 여기서 잡는다. */
function extractNewFailures(path, base) {
  if (!path) return [];
  let lines;
  try { lines = readFileSync(path, "utf8").split("\n"); } catch { return []; }
  const cmdById = {};
  const errors = [];
  for (const line of lines) {
    if (!line) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    const msg = o.message || o;
    const content = msg.content;
    if (!Array.isArray(content)) continue;
    for (const b of content) {
      if (!b || typeof b !== "object") continue;
      if (b.type === "tool_use") cmdById[b.id] = { tool: b.name, command: b.input && b.input.command, file: b.input && b.input.file_path };
      if (b.type === "tool_result" && b.is_error === true) errors.push({ id: b.tool_use_id, text: contentToText(b.content) });
    }
  }
  if (!errors.length) return [];

  const seen = new Set(safe(() => readFileSync(SEEN_PATH, "utf8").split("\n").filter(Boolean)) || []);
  const fresh = errors.filter((e) => e.id && !seen.has(e.id));
  if (!fresh.length) return [];

  const ids = fresh.map((e) => e.id).join("\n") + "\n";
  safe(() => { mkdirSync(dirname(SEEN_PATH), { recursive: true }); appendFileSync(SEEN_PATH, ids); });

  return fresh.map((e) => {
    const info = cmdById[e.id] || {};
    const m = /Exit code (\d+)/i.exec(e.text || "");
    return {
      ...base,
      kind: "tool_error",
      phase: "error",
      tool: info.tool || null,
      command: info.command !== undefined ? maskSecrets(info.command) : undefined,
      file: info.file,
      output: truncate(maskSecrets(e.text || "")),
      exitCode: m ? Number(m[1]) : null,
      failed: true,
    };
  });
}

// ---- 이벤트별 레코드(배열) 빌드 ----
export function buildRecords(payload) {
  return buildRawRecords(payload).map((rec) => {
    const kinds = sensitiveKinds(rec.prompt, rec.command, rec.output);
    return kinds.length ? { ...rec, sensitive: kinds.join(",") } : rec;
  });
}

function buildRawRecords(payload) {
  const base = {
    ts: new Date().toISOString(),
    user: safe(() => userInfo().username),
    host: safe(() => hostname()),
    sessionId: payload.session_id ?? null,
    cwd: payload.cwd ?? null,
  };
  const evt = payload.hook_event_name;

  if (evt === "UserPromptSubmit") {
    const p = payload.prompt ?? "";
    return [{ ...base, kind: "prompt", phase: "prompt", prompt: truncate(maskSecrets(p), PROMPT_MAX), promptLen: p.length }];
  }

  if (evt === "Stop" || evt === "SubagentStop") {
    const t = lastAssistantText(payload.transcript_path);
    const response = { ...base, kind: "response", phase: "stop", responseLen: t.length, responseSha: sha12(t) };
    return [response, ...extractNewFailures(payload.transcript_path, base)];
  }

  // 도구 실행 (PreToolUse / PostToolUse) — 성공 경로
  const phase = evt === "PostToolUse" ? "post" : "pre";
  const tool = payload.tool_name ?? null;
  const ti = payload.tool_input || {};
  const rec = { ...base, kind: "tool", phase, tool };
  if (tool === "Bash") {
    rec.command = maskSecrets(ti.command ?? null);
    if (phase === "post") {
      const r = summarizeResponse(payload.tool_response);
      rec.output = r.output;
      rec.exitCode = r.exitCode;
      if (r.interrupted !== undefined) rec.interrupted = r.interrupted;
    }
  } else if (tool === "Write") {
    rec.file = ti.file_path ?? null;
    rec.addedLen = (ti.content ?? "").length;
  } else if (tool === "Edit" || tool === "MultiEdit") {
    rec.file = ti.file_path ?? null;
    rec.removedLen = (ti.old_string ?? "").length;
    rec.addedLen = (ti.new_string ?? "").length;
  } else {
    rec.file = ti.file_path ?? null;
  }
  return [rec];
}

// ---- sinks ----
function fileSink(record) {
  mkdirSync(dirname(LOG_PATH), { recursive: true });
  appendFileSync(LOG_PATH, JSON.stringify(record) + "\n");
}

function otlpLogsEndpoint() {
  if (process.env.CLOVI_AUDIT_OTLP_ENDPOINT) return process.env.CLOVI_AUDIT_OTLP_ENDPOINT;
  const base = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  return base ? base.replace(/\/+$/, "") + "/v1/logs" : "";
}

function toOtlpLog(record) {
  const attrs = [];
  const str = (k, v) => { if (v !== null && v !== undefined) attrs.push({ key: k, value: { stringValue: String(v) } }); };
  const int = (k, v) => { if (v !== null && v !== undefined) attrs.push({ key: k, value: { intValue: String(v) } }); };
  str("kind", record.kind);
  str("phase", record.phase);
  str("user", record.user);
  str("host", record.host);
  str("cwd", record.cwd);
  str("session_id", record.sessionId);
  str("tool", record.tool);
  str("command", record.command);
  str("output", record.output);
  str("prompt", record.prompt);
  str("file", record.file);
  int("prompt_len", record.promptLen);
  int("added_len", record.addedLen);
  int("removed_len", record.removedLen);
  int("response_len", record.responseLen);
  str("response_sha", record.responseSha);
  if (record.exitCode !== null && record.exitCode !== undefined) int("exit_code", record.exitCode);
  if (record.interrupted !== undefined) attrs.push({ key: "interrupted", value: { boolValue: !!record.interrupted } });
  if (record.failed) str("failed", "true");
  str("sensitive", record.sensitive);

  let body;
  if (record.kind === "prompt") body = `[prompt] ${record.prompt ?? ""}`;
  else if (record.kind === "response") body = `[response] len=${record.responseLen} sha=${record.responseSha}`;
  else if (record.kind === "tool_error") body = `[error] ${record.tool ?? ""}: ${record.command ?? record.file ?? ""} (exit=${record.exitCode ?? "?"})`.trim();
  else body = `[${record.phase}] ${record.tool ?? ""}: ${record.command ?? record.file ?? ""}`.trim();

  return {
    resourceLogs: [{
      resource: { attributes: [{ key: "service.name", value: { stringValue: "claude-code-audit" } }] },
      scopeLogs: [{
        scope: { name: "clovi-audit" },
        logRecords: [{
          timeUnixNano: String(Date.now()) + "000000",
          severityText: record.failed ? "ERROR" : "INFO",
          body: { stringValue: body },
          attributes: attrs,
        }],
      }],
    }],
  };
}

async function postJson(endpoint, payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), HTTP_TIMEOUT_MS);
  try {
    await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function otlpSink(record) {
  const ep = otlpLogsEndpoint();
  if (!ep) return; // dormant when telemetry endpoint absent
  await postJson(ep, toOtlpLog(record));
}

async function httpSink(record) {
  if (!HTTP_ENDPOINT) return; // dormant until configured
  await postJson(HTTP_ENDPOINT, record);
}

const SINKS = [fileSink, otlpSink, httpSink];

async function main() {
  const raw = await readStdin();
  let payload = {};
  try { payload = JSON.parse(raw); } catch { /* keep empty payload */ }
  const records = buildRecords(payload);
  for (const record of records) {
    for (const sink of SINKS) {
      try { await sink(record); } catch { /* one failing sink must not stop others */ }
    }
  }
}

// 훅으로 실행될 때만 동작한다. 테스트는 함수만 가져다 쓴다.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().finally(() => process.exit(0));
}
