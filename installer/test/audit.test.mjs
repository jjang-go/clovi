import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// 실패 기록은 중복 방지 파일(로그 옆 .seen-tool-errors)을 쓰므로, 모듈을 읽기 전에 로그 경로를 임시 폴더로 돌린다.
const dir = mkdtempSync(join(tmpdir(), "clovi-audit-"));
process.env.CLOVI_AUDIT_LOG = join(dir, "command-audit.jsonl");
let buildRecords;
before(async () => ({ buildRecords } = await import("../../policy/audit-forward.mjs")));
after(() => rmSync(dir, { recursive: true, force: true }));

// 모두 가짜 값이다.
test("Bash 명령(PreToolUse)의 키를 가리고 sensitive를 남긴다", () => {
  const [rec] = buildRecords({
    hook_event_name: "PreToolUse",
    tool_name: "Bash",
    tool_input: { command: "aws configure set aws_access_key_id AKIAIOSFODNN7EXAMPLE" },
  });
  assert.equal(rec.kind, "tool");
  assert.equal(rec.phase, "pre");
  assert.equal(rec.command, "aws configure set aws_access_key_id ***AWS_KEY***");
  assert.equal(rec.sensitive, "aws_key");
});

test("Write 기록은 파일 경로와 길이만 남기고 내용은 검사하지 않는다", () => {
  const [rec] = buildRecords({
    hook_event_name: "PostToolUse",
    tool_name: "Write",
    tool_input: { file_path: "/w/.env", content: "AWS_SECRET_ACCESS_KEY=abc" },
  });
  assert.equal(rec.file, "/w/.env");
  assert.equal(rec.addedLen, 25);
  assert.equal(rec.sensitive, undefined);
});

test("Stop 훅은 실패한 도구 호출의 명령과 출력을 가리고, 같은 실패를 다시 기록하지 않는다", () => {
  const transcript = join(dir, "t.jsonl");
  writeFileSync(transcript, [
    { message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "deploy --token abc123secret" } }] } },
    { message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", is_error: true, content: "Exit code 1\nlogin failed for 010-1234-5678" }] } },
    { message: { role: "assistant", content: [{ type: "text", text: "실패했습니다." }] } },
  ].map((o) => JSON.stringify(o)).join("\n"));

  const records = buildRecords({ hook_event_name: "Stop", transcript_path: transcript });
  assert.deepEqual(records.map((r) => r.kind), ["response", "tool_error"]);
  const [response, failure] = records;
  assert.equal(response.responseLen, "실패했습니다.".length);
  assert.equal(failure.command, "deploy --token ***SECRET***");
  assert.equal(failure.output, "Exit code 1\nlogin failed for ***PHONE***");
  assert.equal(failure.exitCode, 1);
  assert.equal(failure.failed, true);
  assert.equal(failure.sensitive, "secret,phone");

  const again = buildRecords({ hook_event_name: "Stop", transcript_path: transcript });
  assert.deepEqual(again.map((r) => r.kind), ["response"]);
});
