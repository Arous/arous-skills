# `fusion-brief`

> Version: `1.0.0` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`Arous/arous-skills`](../../README.md)

**서로 독립적인 실제 출처 2개 이상**을 하나의 공통 질문 아래 나란히 놓고, 함께 지지하는 것·충돌하는 것·다음에 확인할 실험을 한국어로 정리하는 Agent Skill입니다.

| 항목 | 내용 |
|---|---|
| **입력** | 사용자가 제공한 논문·발췌·메모, 또는 사용자가 허용한 공개 URL (독립 출처 ≥2) |
| **출력** | 공통 질문, 조건 비교 표, 결론, 불확실성·반례, 반증 가능한 다음 실험 |
| **의존성** | 없음 (지시문 전용, 스크립트·다른 스킬 호출 없음) |
| **트리거** | "fusion brief", "논문 비교 브리프" |

## 핵심 규칙

- 모든 진술에 `[논문]` · `[2차 자료]` · `[제안]` · `[미검증]` 중 하나를 붙입니다.
- 논문을 요약한 블로그·리뷰는 독립 출처가 아니라 `2차 자료`입니다. 독립 출처가 2개 미만이면 멈춥니다.
- 지표·벤치마크·분할이 다르면 `비교 불가`로 두고 평균·환산·순위화를 하지 않습니다.
- 종합·결합 아이디어는 `[제안]`이며 증명된 결과처럼 쓰지 않습니다.
- 반례를 찾지 못하면 `반례 미확인`, 다음 실험은 기각 조건까지 적습니다.

## 설치

이 폴더 하나만 에이전트의 스킬 디렉터리(예: `.claude/skills/fusion-brief/`)에 복사하면 됩니다.

## 검증

- 정적 검증: `uvx --python 3.13 --from skillevaluator skillevaluator validate ./skills/fusion-brief --tiers 1` 및 `harness-check`
- 행동 검증: [`tests/acceptance-cases.md`](tests/acceptance-cases.md)의 합성 출처 묶음으로 스킬을 직접 실행해 결과를 판정 (지표 충돌·단일 출처·제안·초록만 포함)

## 버전 관리 및 변경 이력 (`Version History`)

`SKILL.md`의 `metadata.version`이 단일 진실 원천이며 `node scripts/check-skill-versions.mjs`로 루트 README와 정합성을 검사합니다.

| 버전 | 날짜 | 변경 내용 |
|---|---|---|
| `1.0.0` | 2026-12-21 | 최초 공개: 독립 출처 검사, 4종 출처 태그, 지표 혼합 금지, 반증 가능한 다음 실험, 수용 사례 F1–F7 |
