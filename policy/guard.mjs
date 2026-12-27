#!/usr/bin/env node
// clovi PreToolUse 가드: 위험 Bash 명령을 "실행 전" 차단(exit 2)하고, 차단 시도를 감사로 남긴다.
// 감사(audit-forward)와 분리: 감사는 관찰 전용, 가드는 의도적 차단자.
// exit 2 => Claude Code 가 도구 실행을 막고 stderr 를 모델에 전달.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir, hostname, userInfo } from "node:os";
import { pathToFileURL } from "node:url";
// 감사 훅과 같은 규칙으로 비밀값을 가린다(같은 policy/ 폴더에 함께 배포된다).
import { maskSecrets, sensitiveKinds } from "./audit-forward.mjs";

// 위험 패턴(데모용). 운영에선 화이트리스트/파서 기반으로 강화 권장.
const BLOCK = /\bsudo\b|rm\s+-rf|\/etc\/shadow|\bid_rsa\b|\.env\b|curl[^|]*\|\s*(ba)?sh|\bchmod\s+777\b|\bmkfs\b|\bdd\s+if=/i;

function safe(fn) { try { return fn(); } catch { return null; } }

async function readStdin() {
  try { const c = []; for await (const x of process.stdin) c.push(x); return Buffer.concat(c).toString("utf8"); }
  catch { return ""; }
}

function otlpEndpoint() {
  if (process.env.CLOVI_AUDIT_OTLP_ENDPOINT) return process.env.CLOVI_AUDIT_OTLP_ENDPOINT;
  const b = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  return b ? b.replace(/\/+$/, "") + "/v1/logs" : "";
}

/** 위험 Bash 명령이면 차단 기록(명령은 가린 값)을, 아니면 null 을 돌려준다. */
export function blockedRecord(p) {
  const cmd = (p.tool_input && p.tool_input.command) || "";
  if (p.tool_name !== "Bash" || !BLOCK.test(cmd)) return null;
  const command = maskSecrets(cmd);
  const kinds = sensitiveKinds(command);
  const rec = { ts: new Date().toISOString(), kind: "blocked", phase: "pre", user: safe(() => userInfo().username), host: safe(() => hostname()), sessionId: p.session_id ?? null, cwd: p.cwd ?? null, tool: "Bash", command, failed: true };
  return kinds.length ? { ...rec, sensitive: kinds.join(",") } : rec;
}

export function toOtlp(rec) {
  const a = (k, v) => ({ key: k, value: { stringValue: String(v) } });
  const attributes = [a("kind", "blocked"), a("phase", "pre"), a("tool", "Bash"), a("command", rec.command), a("user", rec.user), a("host", rec.host), a("session_id", rec.sessionId), a("failed", "true")];
  if (rec.sensitive) attributes.push(a("sensitive", rec.sensitive));
  return { resourceLogs: [{ resource: { attributes: [a("service.name", "claude-code-audit")] }, scopeLogs: [{ scope: { name: "clovi-guard" }, logRecords: [{
    timeUnixNano: String(Date.now()) + "000000", severityText: "ERROR",
    body: { stringValue: "[blocked] Bash: " + rec.command }, attributes,
  }] }] }] };
}

async function sendOtlp(rec) {
  const ep = otlpEndpoint();
  if (!ep) return;
  const payload = toOtlp(rec);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 1500);
  try { await fetch(ep, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: ctrl.signal }); }
  catch { /* best-effort */ } finally { clearTimeout(t); }
}

async function main() {
  const raw = await readStdin();
  let p = {};
  try { p = JSON.parse(raw); } catch { /* allow on malformed */ }
  const rec = blockedRecord(p);
  if (rec) {
    try { const LP = process.env.CLOVI_AUDIT_LOG || join(homedir(), ".claude", "clovi", "command-audit.jsonl"); mkdirSync(dirname(LP), { recursive: true }); appendFileSync(LP, JSON.stringify(rec) + "\n"); } catch { /* ignore */ }
    await sendOtlp(rec);
    console.error("⛔ 정책 위반: 위험 명령 차단됨 (clovi-guard): " + rec.command.slice(0, 100));
    process.exit(2); // ← 도구 실행 차단
  }
  process.exit(0); // 허용
}

// 훅으로 실행될 때만 동작한다. 테스트는 함수만 가져다 쓴다.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
