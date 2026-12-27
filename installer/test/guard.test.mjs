import { test } from "node:test";
import assert from "node:assert/strict";
import { blockedRecord, toOtlp } from "../../policy/guard.mjs";

// 모두 가짜 값이다.
const bash = (command) => ({ tool_name: "Bash", tool_input: { command }, session_id: "s1", cwd: "/w" });

test("위험하지 않은 명령이나 Bash가 아닌 도구는 막지 않는다", () => {
  assert.equal(blockedRecord(bash("ls -al")), null);
  assert.equal(blockedRecord({ tool_name: "Write", tool_input: { command: "sudo ls" } }), null);
  assert.equal(blockedRecord({}), null);
});

test("막은 명령의 비밀값은 가려 기록하고 sensitive를 남긴다", () => {
  const rec = blockedRecord(bash("sudo mysql --password hunter2 -e 'select 1'"));
  assert.equal(rec.kind, "blocked");
  assert.equal(rec.failed, true);
  assert.equal(rec.command, "sudo mysql --password ***SECRET*** -e 'select 1'");
  assert.equal(rec.sensitive, "secret");
  assert.equal(rec.sessionId, "s1");
});

test("비밀값이 없는 차단 기록에는 sensitive가 없다", () => {
  const rec = blockedRecord(bash("sudo apt-get update"));
  assert.equal(rec.command, "sudo apt-get update");
  assert.equal(rec.sensitive, undefined);
});

test("OTLP 로그에 가린 명령과 sensitive 속성을 담는다", () => {
  const rec = blockedRecord(bash("sudo aws configure set aws_access_key_id AKIAIOSFODNN7EXAMPLE"));
  const log = toOtlp(rec).resourceLogs[0].scopeLogs[0].logRecords[0];
  const attrs = Object.fromEntries(log.attributes.map((a) => [a.key, a.value.stringValue]));
  assert.equal(log.body.stringValue, "[blocked] Bash: sudo aws configure set aws_access_key_id ***AWS_KEY***");
  assert.equal(attrs.command, "sudo aws configure set aws_access_key_id ***AWS_KEY***");
  assert.equal(attrs.sensitive, "aws_key");
  assert.ok(!JSON.stringify(log).includes("AKIAIOSFODNN7EXAMPLE"));

  const plain = toOtlp(blockedRecord(bash("sudo ls"))).resourceLogs[0].scopeLogs[0].logRecords[0];
  assert.ok(!plain.attributes.some((a) => a.key === "sensitive"));
});
