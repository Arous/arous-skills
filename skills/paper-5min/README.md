# `paper-5min`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`Arous/arous-skills`](../../README.md)

논문 한 편을 **15초 → 1분 → 2분 → 5분** 층으로 나눠, 어느 지점에서 멈춰도 쓸모 있는 한국어 브리프로 정리하는 Agent Skill입니다.

| 항목 | 내용 |
|---|---|
| **입력** | 사용자가 제공한 논문 전문·PDF·메모, 또는 사용자가 허용한 공개 URL |
| **출력** | 15초 한 줄 / 주장 / 원리 / 근거 / 한계·반례 / 오독 주의 / 판단 / 다음 확인 |
| **의존성** | 없음 (지시문 전용, 스크립트·다른 스킬 호출 없음) |
| **트리거** | "paper in 5 minutes", "논문 5분 요약" |

## 핵심 규칙

- 첫 줄에 범위를 표시합니다: `전문` · `초록만` · `2차 자료`. 초록만·2차 자료의 결과는 `미검증`입니다.
- 근거는 **주요 결과 · 기준선 · 조건 · 위치(Table/Fig/§)** 네 요소를 모두 갖춥니다.
- 수치 주장에 기준선이나 조건이 없으면 **2분 지점에서 중단**하고 빠진 맥락을 밝힙니다.
- 반례를 찾지 못하면 `반례 미확인`이라고 쓰고 만들어 내지 않습니다.
- 1분·5분 층은 쉬운 말로 쓰고, 전체는 5분(약 30줄)에서 멈춥니다.

## 설치

이 폴더 하나만 에이전트의 스킬 디렉터리(예: `.claude/skills/paper-5min/`)에 복사하면 됩니다.

## 검증

- 정적 검증: `uvx --python 3.13 --from skillevaluator skillevaluator validate ./skills/paper-5min --tiers 1` 및 `harness-check`
- 행동 검증: [`tests/acceptance-cases.md`](tests/acceptance-cases.md)의 합성 논문으로 스킬을 직접 실행해 결과를 판정 (초록만·맥락 없는 수치·반례 없음·2차 자료 포함)

## 버전 관리 및 변경 이력 (`Version History`)

`SKILL.md`의 `metadata.version`이 단일 진실 원천이며 `node scripts/check-skill-versions.mjs`로 루트 README와 정합성을 검사합니다.

| 버전 | 날짜 | 변경 내용 |
|---|---|---|
| `1.0.0` | 2026-12-21 | 최초 공개: 4층 브리프, 근거 4요소, 2분 중단 규칙, 5분 하드 스톱, 수용 사례 P1–P7 |
