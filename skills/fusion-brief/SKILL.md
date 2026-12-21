---
name: fusion-brief
description: Use when asked for a 'fusion brief' or '논문 비교 브리프' to compare independent research sources on one question with tagged claims.
compatibility: Instruction-only; works on papers, excerpts, or notes the user supplies, or public URLs when the user allows fetching. No scripts or other skills required.
allowed-tools: Read Grep Glob WebFetch
metadata:
  author: arous
  version: "1.0.0"
  tags: research, papers, synthesis, korean
---

# Fusion Brief · 교차 근거 브리프

## Purpose

Put actual independent sources side by side on one question and show what they jointly support, where they conflict, and what experiment would settle it. A synthesis is a proposal, never a proven result.

## Prerequisites

At least two sources the user supplies or allows you to fetch. Judge independence by the evidence, not by citations: a source is **independent** when it reports its own experiments or data (a different author group strengthens this). Citing or building on another paper does not remove independence; re-reporting its numbers does. A blog, review, or news item that restates a paper is `2차 자료` of that paper, not an independent source. With fewer than two independent sources, write `독립 출처 부족 — 필요한 것: …` and stop.

## Instructions

1. **Tag every statement** with exactly one label:
   - `[논문]` primary paper result with a locator (`Table 3`, `Fig. 2`, `§5`);
   - `[2차 자료]` blog, review, talk, or news;
   - `[제안]` your or the user's synthesis, hypothesis, or combined method;
   - `[미검증]` abstract-only, unlocated, or not replicated.
2. **공통 질문.** Write one question every source actually answers. If they answer different questions, say so and narrow to the overlap or stop.
3. **조건 표.** One row per source: setup (data, model, scale, budget), metric, result, locator. Copy numbers exactly; leave unknown cells `미기재`.
4. **Never blend incompatible metrics.** Compare numbers only when metric, benchmark, and split match. Otherwise mark `비교 불가: 지표/데이터 다름`; do not average, convert, or rank across them.
5. **결론.** State what holds under the shared conditions only. Anything beyond them is `[제안]`.
6. **불확실성·반례.** Explain conflicts by differing conditions when the sources show it; otherwise mark them `미해결`. If no counterexample was found, write `반례 미확인`.
7. **다음 실험.** One falsifiable experiment: setup, measurement, prediction, and the result that would refute the conclusion.
8. **Validate before sending.** Check that every number matches its source, every claim has one tag, and no cross-metric comparison slipped in. If a source file or URL fails to load, report the error and leave that source out of the count.

## Output contract (Korean)

```markdown
# Fusion Brief · <공통 질문 요약>
출처: A <제목> [논문] · B <제목> [논문] (독립성: 근거)
## 공통 질문
## 조건 비교
| 출처 | 설정 | 지표 | 결과 | 위치 |
## 결론
## 불확실성·반례
## 다음 실험 (반증 가능)
```

## Examples

Input (synthetic): Paper A (group X) — a step verifier raises GSM8K accuracy 74.0 → 78.1, 8B model, 16 samples, `Table 3`. Paper B (group Y) — on MATH, the verifier gain goes from +3.2 points at 8B to −0.6 points at 70B (3 seeds), `Fig. 4`. A blog says "verifiers always help".

```markdown
# Fusion Brief · 단계 검증기가 추론 정확도를 높이는가
출처: A [논문] · B [논문] (저자 그룹·실험 독립) · 블로그 [2차 자료]
## 공통 질문
8B 규모에서 단계 검증기가 수학 문제 정확도를 높이는가?
## 조건 비교
| 출처 | 설정 | 지표 | 결과 | 위치 |
|---|---|---|---|---|
| A | GSM8K, 8B, 16샘플 | 정확도 | 74.0 → 78.1 | `Table 3` |
| B | MATH, 8B→70B | 정확도 향상폭 | +3.2 → −0.6 | `Fig. 4` |
## 결론
- [논문] 8B에서는 두 출처 모두 향상을 보고함. 데이터셋이 달라 크기는 비교 불가: 지표/데이터 다름
- [제안] 큰 모델일수록 효과가 줄 가능성 — B 한 출처뿐
## 불확실성·반례
- 블로그의 "항상 도움"은 [2차 자료]이며 B의 70B 결과(−0.6점)와 충돌
- GSM8K에서 70B 결과 반례 미확인
## 다음 실험 (반증 가능)
GSM8K에서 8B·70B에 같은 검증기, 16샘플, 3 seeds. 예측: 70B 향상폭 < 1점. 70B에서 ≥ 3점이면 결론 기각.
```

## Limitations

- Only as good as the supplied sources; it does not search for more papers.
- Independence is judged from stated authors and data; shared undisclosed data cannot be detected.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Sources use pass@1 and accuracy | Incompatible metrics | Separate rows; `비교 불가` |
| Second source cites the first | Citation alone is not dependence | Independent if it runs its own experiments; `2차 자료` only if it re-reports the first's results |
| User asks to "prove" the combined idea | Synthesis request | Keep it `[제안]`; give the experiment instead |

Acceptance cases: [tests/acceptance-cases.md](tests/acceptance-cases.md).
