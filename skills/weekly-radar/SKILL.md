---
name: weekly-radar
description: Use when asked for a 'weekly radar' or '논문 주간 레이더' to triage one scored paper snapshot into a timed Korean reading plan.
compatibility: Instruction-only; works on paper lists the user supplies (pasted table, CSV, JSON, or Markdown). No scripts, network, or other skills required.
allowed-tools: Read Grep Glob
metadata:
  author: arous
  version: "1.0.0"
  tags: research, papers, triage, korean
---

# Weekly Radar · 주간 논문 레이더

## Purpose

Turn exactly one snapshot of scored papers into a reading plan a person can finish in at most 36m15s. The existing score is **reading priority**, not credibility; say so whenever the user treats it as quality or truth.

## Prerequisites

No tools, scripts, or network. Input is one snapshot (a pasted list or a file the user names) with, per item: title, id/URL, version if any, score (may be missing), scoring status (ok/failed/missing), coverage (full text/abstract only), and a gist or abstract. Never fetch extra papers or invent missing fields. If several snapshots or weeks are supplied, ask which one to use; do not merge them.

## Instructions

1. **Keep papers only.** Drop blogs, repos, talks, and news into the excluded count with the reason `논문 아님`.
2. **Deduplicate versions.** Treat arXiv `v1`/`v2`, preprint vs. proceedings, and the same title with the same authors as one paper. Keep the latest version's score and note `(v2 기준, v1 병합)`. If two versions carry different scores, use the latest and mention the other.
3. **Separate scoring status from coverage.**
   - Scoring `failed` → `채점 실패`; no score → `미채점`. List each as its own row under `채점 상태 확인` and never place them in a priority bucket or treat them as low.
   - An explicitly scored item with abstract-only/partial coverage is ranked by its score but tagged `초록만·결론 보류`.
4. **Bucket by score** on a continuous 0–100 scale: `정독` ≥85, `읽기` ≥70 and <85, `관찰` ≥50 and <70, below 50 excluded (`50 미만`). Fractional scores are bucketed as given, never rounded (84.6 → `읽기`, 49.5 → excluded) and shown as given. If scores fall outside 0–100 or mix scales, ask instead of rescaling. Do not move items between buckets or add filler to reach a quota; an empty bucket shows `해당 없음`.
5. **Write rows.** One line per paper: `- [점수] 제목 — 요지`, each line ≤120 characters, gist taken from the supplied text only. Shorten the title before the gist. Show at most 50 rows across all sections. Status items from step 3 are actionable and every ID must appear exactly once:
   - Place status rows first in the budget. With ≤10 status items, use one row per item (`- 채점 실패: ID 제목`). With more, pack full IDs in input order into numbered rows per status (`- 채점 실패 (1/3): ID, ID, ID`), each ≤120 characters; never truncate an ID or write `외 N편`.
   - Fill the remaining rows with scored papers from the highest score down and state the rest as `N편 생략 (점수 a–b)`.
   - If status rows alone would exceed 50, or one ID cannot fit in a row, put the remaining IDs in `## 부록: 채점 상태 ID (시간 미포함)` with a count, and add `부록 N편 (시간 미포함)` to the header. The appendix is outside the timed scan.
6. **Pick at most 5** from the shown `정독`+`읽기` rows in score order (ties keep input order and say so). Each pick gets one line on why to read it and one concrete thing to verify. Never pick `관찰`, unscored, or failed items.
7. **Compute time** = rows shown (bucket rows plus every status row; appendix excluded) × 15s + picks × 4m45s. It can never exceed 36m15s (50 × 15s + 5 × 4m45s).
8. **Explain fewer than five picks.** Count E = eligible papers (scored ≥70) in the snapshot and S = eligible rows actually shown. If S < E, the cause is the display budget: write `이번 주 픽 N편 — 기준 충족 E편 중 E−S편이 50행 예산 밖 (생략·부록 참조)`. Only if S = E < 5 is the week thin: write `이번 주 픽 N편 — 기준 충족 논문 E편뿐`.

## Output contract (Korean)

```markdown
# 주간 레이더 · <스냅샷 이름/날짜>
논문 N편(중복 병합 M) · 정독 a · 읽기 b · 관찰 c · 제외 d · 채점 상태 확인 e
예상 시간: 행 R × 15초 + 픽 P × 4분 45초 = X분 Y초 (상한 36분 15초)
※ 점수는 읽기 우선순위이며 신뢰도·품질 평가가 아님

## 정독 (85+)
## 읽기 (70–85 미만)
## 관찰 (50–70 미만)
## 채점 상태 확인
## 이번 주 픽 (우선순위 순)
1. 제목 [점수] — 읽는 이유 / 확인할 것
## 제외
50 미만 n · 논문 아님 n
## 부록: 채점 상태 ID (시간 미포함)   ← only when status overflows
```

## Examples

Input (synthetic): `A v1 (88)`, `A v2 (91, 초록만)`, `B (86)`, `C (74)`, `D (scoring failed)`, `E (no score)`, `F (61)`, `G (41)`, `H (blog)`.

```markdown
# 주간 레이더 · 2026-W51 스냅샷
논문 7편(중복 병합 1) · 정독 2 · 읽기 1 · 관찰 1 · 제외 2 · 채점 상태 확인 2
예상 시간: 행 6 × 15초 + 픽 3 × 4분 45초 = 15분 45초 (상한 36분 15초)
※ 점수는 읽기 우선순위이며 신뢰도·품질 평가가 아님

## 정독 (85+)
- [91] A: 희소 MoE 라우팅 안정화 — 보조 손실 없이 부하 균형 주장 (v2 기준, v1 병합 · 초록만·결론 보류)
- [86] B: 장문맥 KV 캐시 압축 — 128K에서 메모리 절감 주장
## 읽기 (70–85 미만)
- [74] C: 코드 생성 자기검증 루프 — 단위 테스트 재시도 효과 분석
## 관찰 (50–70 미만)
- [61] F: 소형 모델 증류 레시피 비교
## 채점 상태 확인
- 채점 실패: D: 에이전트 메모리 벤치마크 — 재채점 필요 (순위 제외)
- 미채점: E: 멀티모달 표 이해 — 점수 없음 (순위 제외)
## 이번 주 픽 (우선순위 순)
1. A [91] — 라우팅 비용 절감 / 확인: 본문 공개 후 부하 균형 지표 정의
2. B [86] — 장문맥 추론비 / 확인: 압축률별 정확도 하락 표
3. C [74] — 재시도 횟수 효과 / 확인: 기준선이 동일 샘플 수인지
이번 주 픽 3편 — 기준 충족 논문 3편뿐
## 제외
50 미만 1 (G) · 논문 아님 1 (H 블로그)
```

## Limitations

- Ranks by the supplied score only; it does not re-score, read full text, or judge credibility.
- Gists come from the snapshot; an empty gist stays `요지 없음` rather than being written from the title.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Score field mixes 0–1 and 0–100 | Different scorers | Ask which scale applies; do not rescale silently |
| Same paper under two IDs | Preprint and proceedings | Merge when title and authors match; otherwise list both and flag `중복 의심` |
| Time over 36m15s | Rows or picks over limit | Trim lowest-score rows first, then picks beyond 5 |

Acceptance cases for sparse, conflicting, and failed inputs: [tests/acceptance-cases.md](tests/acceptance-cases.md).
