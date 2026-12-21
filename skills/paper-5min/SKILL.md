---
name: paper-5min
description: Use when asked for 'paper in 5 minutes' or '논문 5분 요약' to brief one research paper in Korean layers with located evidence and limits.
compatibility: Instruction-only; reads the paper text, PDF, or notes the user supplies, or a public URL when the user allows fetching. No scripts or other skills required.
allowed-tools: Read Grep Glob WebFetch
metadata:
  author: arous
  version: "1.0.0"
  tags: research, papers, reading, korean
---

# Paper 5-min · 논문 5분 브리프

## Purpose

Give a reader one paper in layers they can stop at: 15 seconds, 1 minute, 2 minutes, 5 minutes. Every claim must trace to the supplied source; nothing is filled in from memory or the title.

## Prerequisites

The paper itself (full text, PDF, or the user's own notes) or a public URL the user allows you to fetch. Before writing, label coverage on the first line: `전문`, `초록만` (abstract only), or `2차 자료` (blog, tweet, review). With `초록만` or `2차 자료`, mark every result `미검증` and never cite tables or figures you have not read.

## Instructions

1. **15초 (1 line).** What the paper does and its headline result, ≤80 characters, in plain Korean.
2. **1분 layer — 주장 · 원리.** State the main claim and how it works in plain language a non-specialist follows. Gloss each technical term once in parentheses. No numbers unless they appear in the source.
3. **2분 layer — 근거.** Give the primary quantitative result with all four parts: result, baseline it beats, conditions (dataset, model size, budget, seeds), and locator (`Table 2`, `Fig. 3`, `§4.2`, or `초록`).
4. **2-minute stop rule.** If the primary result lacks its baseline or conditions in the source, stop after 근거 and write `⏹ 2분에서 중단 — 빠진 맥락: …`. Do not write 판단 on an unanchored number.
5. **5분 layer.**
   - `한계·반례`: limitations the authors state and counterexamples you can locate. If none are stated or found, write `반례 미확인`; never invent one.
   - `오독 주의`: the most likely misreading (e.g. relative vs. absolute gain, cherry-picked benchmark, single seed).
   - `판단`: `읽을 가치 높음` / `조건부` / `보류`, with one reason. This is a reading decision, not a verdict on truth.
   - `다음 확인`: one or two concrete checks (a table, an ablation, a replication).
6. **Hard stop at 5 minutes.** Keep the whole brief within about 30 lines, ≤3 bullets per section. If asked for more depth, name the section of the paper to read instead of extending the brief.

## Output contract (Korean)

```markdown
# <논문 제목> · 5분 브리프 (전문 | 초록만 | 2차 자료)
**15초 한 줄** — …
## 주장
## 원리
## 근거
- 주요 결과 · 기준선 · 조건 · 위치
## 한계·반례
## 오독 주의
## 판단
## 다음 확인
```

## Examples

Input (synthetic, full text): "KV-Lite" compresses the KV cache. §3: keys and values of tokens with low accumulated attention are stored in 4-bit, the rest in 16-bit. Table 2: 128K context, Llama-class 8B, LongBench average 41.2 vs. 41.9 full cache, 3.1× less memory, 3 seeds. §6 says code tasks drop more.

```markdown
# KV-Lite · 5분 브리프 (전문)
**15초 한 줄** — 긴 문맥 메모리를 3.1배 줄이고 정확도는 0.7점만 잃었다고 주장
## 주장
긴 대화를 기억하는 캐시(KV 캐시)를 압축해도 답 품질이 거의 유지된다.
## 원리
주의를 덜 받은 토큰의 기억은 4비트, 나머지는 16비트로 저장한다 (`§3`).
## 근거
- LongBench 평균 41.2 vs 전체 캐시 41.9, 메모리 3.1배 절감 · 기준선: 압축 없음 · 8B, 128K, 3 seeds · `Table 2`
## 한계·반례
- 코드 과제에서 하락 폭이 더 큼 (`§6`) · 다른 모델 크기 반례 미확인
## 오독 주의
- "손실 없음"이 아니라 평균 0.7점 하락; 과제별 편차는 평균에 가려짐
## 판단
조건부 — 코드 외 장문맥 서빙이면 읽을 가치 높음
## 다음 확인
- 과제별 분해 표, 70B 규모 재현 여부
```

## Limitations

- One paper per brief; for comparing sources, finish this brief for each paper separately.
- It cannot verify numbers beyond the supplied text; a fetched page that fails to load is reported, not guessed.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Only an abstract is available | No full text supplied | Label `초록만` and cite `초록` as the only locator |
| Result has a number but no baseline | Missing context | Apply the 2-minute stop rule |
| User wants 20 minutes of detail | Out of scope | Hard stop; point to the paper section |

Acceptance cases: [tests/acceptance-cases.md](tests/acceptance-cases.md).
