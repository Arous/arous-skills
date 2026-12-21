# `recall`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`Arous/arous-skills`](../../README.md)

사용자가 읽은 **논문 메모에 근거한 질문 하나**를 던지고, 사람이 답한 뒤에만 채점하는 한국어 능동 회상(active recall) Agent Skill입니다. 회의·대화·일반 알림용이 아닙니다.

| 항목 | 내용 |
|---|---|
| **입력** | 출처·위치가 있는 논문 메모 또는 발췌, 선택적 복습 목록(항목·직전 결과·기한) |
| **출력** | 1턴: 질문 1개 · 2턴: 참고 답, 2–3점 루브릭, 판정, 재시도 제안, 기록 제안 줄 |
| **의존성** | 없음 (지시문 전용, 파일·DB·캘린더 쓰기 및 자동 예약 없음) |
| **트리거** | "paper recall quiz", "논문 복습 퀴즈" |

## 핵심 규칙

- 기한이 지난 오답·부분 항목 → 기한 도래 항목 → 미출제 항목 순으로 고릅니다.
- 질문 뒤에는 멈추고, 사람의 답 전에는 루브릭·힌트·정답을 보이지 않습니다.
- 답하지 않은 내용은 인정하지 않으며, 한 번 맞혔다고 숙달로 판정하지 않습니다.
- 틀리면 약 1주 뒤(오늘 + 7일) **다른 예시**로 재시도를 제안만 하고 예약하지 않습니다.
- 출처 없는 메모로는 질문을 만들지 않습니다.

## 설치

이 폴더 하나만 에이전트의 스킬 디렉터리(예: `.claude/skills/recall/`)에 복사하면 됩니다.

## 검증

- 정적 검증: `uvx --python 3.13 --from skillevaluator skillevaluator validate ./skills/recall --tiers 1` 및 `harness-check`
- 행동 검증: [`tests/acceptance-cases.md`](tests/acceptance-cases.md)의 합성 메모로 스킬을 직접 실행해 두 턴을 판정 (부분 정답·미응답·근거 없음·범위 밖 요청 포함)

## 버전 관리 및 변경 이력 (`Version History`)

`SKILL.md`의 `metadata.version`이 단일 진실 원천이며 `node scripts/check-skill-versions.mjs`로 루트 README와 정합성을 검사합니다.

| 버전 | 날짜 | 변경 내용 |
|---|---|---|
| `1.0.0` | 2026-12-21 | 최초 공개: 근거 기반 단일 질문, 답변 전 정답 비공개, 기한 우선순위, 1주 뒤 재시도 제안, 수용 사례 R1–R7 |
