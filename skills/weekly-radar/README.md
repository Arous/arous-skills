# `weekly-radar`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`Arous/arous-skills`](../../README.md)

이미 점수가 매겨진 **한 주치 논문 스냅샷 하나**를 36분 15초 안에 끝낼 수 있는 한국어 읽기 레이더로 정리하는 Agent Skill입니다.

| 항목 | 내용 |
|---|---|
| **입력** | 사용자가 붙여 넣거나 지정한 목록 1개 (표, CSV, JSON, Markdown) |
| **출력** | 정독(85+) · 읽기(70–84) · 관찰(50–69) 그룹, 채점 상태 확인, 우선순위 픽 ≤5편, 예상 시간 |
| **의존성** | 없음 (지시문 전용, 스크립트·네트워크·다른 스킬 호출 없음) |
| **트리거** | "weekly radar", "논문 주간 레이더" |

## 핵심 규칙

- 점수는 **읽기 우선순위**일 뿐 신뢰도가 아닙니다.
- 논문만 다루고, 버전(`v1`/`v2`, 프리프린트/학회본)은 한 행으로 병합합니다.
- `채점 실패`·`미채점`은 낮은 점수로 취급하지 않고 별도 행으로 둡니다. 점수가 있는 초록 전용 논문은 순위에 넣되 `초록만·결론 보류`를 붙입니다.
- 할당량을 채우려고 기준 미달 논문을 끌어올리지 않습니다.
- 행 ≤50개(각 ≤120자), 픽 ≤5편, 시간 = 행 × 15초 + 픽 × 4분 45초 (최대 36분 15초).

## 설치

이 폴더 하나만 에이전트의 스킬 디렉터리(예: `.claude/skills/weekly-radar/`)에 복사하면 됩니다. 다른 스킬이 필요 없습니다.

## 검증

- 정적 검증: `uvx --python 3.13 --from skillevaluator skillevaluator validate ./skills/weekly-radar --tiers 1` 및 `harness-check`
- 행동 검증: [`tests/acceptance-cases.md`](tests/acceptance-cases.md)의 합성 입력으로 스킬을 직접 실행해 결과를 판정 (희소·버전 충돌·채점 실패·비논문 혼입·스냅샷 중복 포함)

## 버전 관리 및 변경 이력 (`Version History`)

`SKILL.md`의 `metadata.version`이 단일 진실 원천이며 `node scripts/check-skill-versions.mjs`로 루트 README와 정합성을 검사합니다.

| 버전 | 날짜 | 변경 내용 |
|---|---|---|
| `1.0.0` | 2026-12-21 | 최초 공개: 단일 스냅샷 트리아지, 버전 병합, 채점 상태 분리, 시간 예산, 수용 사례 W1–W7 |
