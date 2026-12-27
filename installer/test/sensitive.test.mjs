import { test } from "node:test";
import assert from "node:assert/strict";
import { maskSecrets, sensitiveKinds, buildRecords } from "../../policy/audit-forward.mjs";

// 모두 가짜 값이다.
const CASES = [
  ["aws_key", "키는 AKIAALDFISDFNLSDFSIDJ 입니다", "AKIAALDFISDFNLSDFSIDJ"],
  ["aws_key", "AKIANFKSUEFNKENFUKSE99FNEKSFNUKSEF", "AKIANFKSUEFNKENFUKSE99FNEKSFNUKSEF"],
  ["aws_key", "export AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE", "AKIAIOSFODNN7EXAMPLE"],
  ["gh_token", "ghp_abcdefghijklmnopqrstuvwxyz0123456789", "ghp_abcdefghijklmnopqrstuvwxyz0123456789"],
  ["gh_token", "github_pat_11ABCDEFG0123456789_abcdefghijklmnop", "github_pat_11ABCDEFG0123456789_abcdefghijklmnop"],
  ["sk_token", "sk-ant-api03-abcdefghijklmnopqrstuvwxyz", "sk-ant-api03-abcdefghijklmnopqrstuvwxyz"],
  ["slack_token", "xoxb-1234567890-abcdefghijkl", "xoxb-1234567890-abcdefghijkl"],
  ["jwt", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSJ9.c2lnbmF0dXJlLXZhbHVl", "eyJzdWIiOiIxMjM0NSJ9"],
  ["private_key", "-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----", "MIIEow"],
  ["bearer_token", "Authorization: Bearer abc.def.ghi", "abc.def.ghi"],
  ["secret", "mysql --password hunter2", "hunter2"],
  ["secret", "DB_PASSWORD=hunter2", "hunter2"],
  ["secret", "api_key: \"s3cr3t-value\"", "s3cr3t-value"],
  ["rrn", "주민번호 900101-1234567", "900101-1234567"],
  ["phone", "연락처 010-1234-5678", "010-1234-5678"],
  ["phone", "01012345678로 연락", "01012345678"],
  ["email", "hong.gildong@example.com 으로 보내", "hong.gildong@example.com"],
  ["card", "카드 1234-5678-9012-3456", "1234-5678-9012-3456"],
];

for (const [kind, text, raw] of CASES) {
  test(`${kind}: 값을 가리고 종류를 남긴다 (${raw.slice(0, 16)})`, () => {
    const masked = maskSecrets(text);
    assert.ok(!masked.includes(raw), masked);
    assert.deepEqual(sensitiveKinds(masked), [kind]);
  });
}

test("민감 정보가 없으면 그대로 두고 종류도 없다", () => {
  for (const text of [
    "git status && npm test",
    "1766800000000 ms",
    "Co-Authored-By: Claude <noreply@anthropic.com>",
    "token=${GITHUB_TOKEN}",
  ]) {
    assert.equal(maskSecrets(text), text);
    assert.deepEqual(sensitiveKinds(text), []);
  }
});

test("키 이름 뒤의 키는 키 종류로 남기고 일반 비밀로 덮지 않는다", () => {
  const masked = maskSecrets("token=AKIAIOSFODNN7EXAMPLE");
  assert.equal(masked, "token=***AWS_KEY***");
  assert.deepEqual(sensitiveKinds(masked), ["aws_key"]);
});

test("레코드에 sensitive 필드로 감지 종류를 남긴다", () => {
  const [prompt] = buildRecords({
    hook_event_name: "UserPromptSubmit",
    prompt: "AKIAALDFISDFNLSDFSIDJ 와 010-1234-5678",
  });
  assert.equal(prompt.sensitive, "aws_key,phone");
  assert.ok(!prompt.prompt.includes("AKIAALDFISDFNLSDFSIDJ"));

  const [post] = buildRecords({
    hook_event_name: "PostToolUse",
    tool_name: "Bash",
    tool_input: { command: "cat creds" },
    tool_response: { stdout: "aws_secret_access_key=abc123" },
  });
  assert.equal(post.sensitive, "secret");

  const [plain] = buildRecords({ hook_event_name: "UserPromptSubmit", prompt: "안녕" });
  assert.equal(plain.sensitive, undefined);
});
