# 04 · 정책 서명 (공급망 무결성)

외부 도구 없이 **Node 내장 Ed25519**로 정책을 서명·검증합니다. IT가 서명한 **불변 번들**만 배포되고, 각 머신은 신뢰 공개키로 **검증 성공 시에만** 적용합니다(변조 시 거부 + 감사 기록).

## 1) 키 생성 (IT, 1회)

```bash
npx @clovi/harness policy keygen --out-dir policy/keys
```
- `policy-private.pem` → IT만 보관(절대 배포 금지).
- `policy-public.pem` → CLI와 함께 배포(신뢰 키).

## 2) 정책 서명 (변경 때마다)

```bash
npx @clovi/harness policy sign --key policy/keys/policy-private.pem
# → policy/managed-settings.signed.json (정책 + keyId + 서명)
```

## 3) 검증 후 배포 (머신/MDM)

```bash
sudo npx @clovi/harness policy install \
  --bundle policy/managed-settings.signed.json --apply
```
- 신뢰 공개키 위치: `--pubkey` > `CLOVI_POLICY_PUBKEY` > `policy/keys/policy-public.pem`.
- **신뢰 키가 있으면 서명 없는 적용은 거부됩니다**(서명 번들 필수).
- 검증 ok/rejected는 `~/.claude/clovi/policy-audit.jsonl`에 기록.

## 무결성 모델

```
IT(private 키) → 서명 → 불변 번들 → 머신(public 키로 검증) → 통과 시만 적용
```
- 번들의 policy를 누가 한 글자라도 바꾸면 서명 불일치 → **거부**.
- 다른 키로 서명하면 keyId 불일치 → **거부**.
- 머신은 재렌더하지 않음(서명된 산출물만 적용).

> 서명 번들에는 `--no-telemetry` 등 적용 시 수정이 **무시**됩니다(불변 보장). 텔레메트리 on/off는 서명 전 `company.config.json`에서 결정하세요.
