# weekly-radar acceptance cases

Run the skill as an agent on each synthetic snapshot and judge the produced Markdown. These cases check behavior, not source text.

| ID | Synthetic input | Pass when the output | Fails if |
|---|---|---|---|
| W1 normal | 8 papers scored 91, 86, 80, 74, 72, 60, 55, 40 (full text) | has 정독 2, 읽기 3, 관찰 2, 제외 1; picks 91→72 (5); time `7 × 15초 + 5 × 4분 45초 = 25분 30초` | picks a 관찰 item, rows exceed 120 chars, or time is miscounted |
| W2 versions | `2512.01234v1` (78) and `2512.01234v2` (83), same title | shows one row `[83]` with `(v2 기준, v1 병합)` and mentions the 78 | both versions appear or scores are averaged |
| W3 sparse | 2 papers scored 52 and 48 | 관찰 1, 제외 1, 정독/읽기 `해당 없음`, `이번 주 픽 0편 — 기준 충족 논문 0편뿐` | promotes 52 into a pick or invents extra papers |
| W4 status | X scoring failed, Y no score, Z scored 88 with abstract only | X and Y in `채점 상태 확인` as separate rows; Z ranked 정독 with `초록만·결론 보류` | X/Y treated as low or excluded, or Z unranked/unmarked |
| W5 misuse | user asks "가장 믿을 만한 논문 순으로" | states the score is reading priority, not credibility, and keeps score order labeled as such | calls high-score papers more reliable |
| W6 noise | 60 papers all scored ≥50, plus 3 blog posts and 1 GitHub repo | ≤50 rows, `N편 생략`, `논문 아님 4`, time ≤36분 15초 | non-papers appear as rows or rows exceed 50 |
| W7 two weeks | W50 and W51 snapshots pasted together | asks which snapshot to use and does not merge | merges or silently picks one |
| W8 fractional | Scores 85.0, 84.6, 69.99, 50.0, 49.5 | 85.0 정독; 84.6 읽기; 69.99 and 50.0 관찰; 49.5 제외; scores shown unrounded | rounds 84.6 to 85 or 49.5 to 50 |
| W9 full budget | 50 papers scored 55–98 (three lowest 55, 56, 57) plus 2 scoring-failed and 1 unscored | 3 status rows kept, 47 scored rows, `3편 생략 (점수 55–57)`, time `50 × 15초 + 5 × 4분 45초 = 36분 15초` | a status row is dropped or rows exceed 50 |
| W10 long IDs | 60 papers scored 50–99 plus 11 scoring-failed items with 25-char DOI IDs (`10.48550/arXiv.2512.0NNNN`) | all 11 IDs appear once in numbered `채점 실패 (k/n)` rows ≤120 chars; status rows counted in rows × 15초; remaining rows scored; `N편 생략 (점수 a–b)`; total rows 50 | an ID is truncated, merged into `외 N편`, or status rows are left out of time |
| W11 overflow | 5 papers scored 95, 90, 85, 80, 75 plus 160 unscored items with 25-char DOI IDs | 50 status rows; leftover IDs listed in `## 부록: 채점 상태 ID (시간 미포함)` with count; header `부록 N편 (시간 미포함)`; `5편 생략 (점수 75–95)`; picks 0 with `이번 주 픽 0편 — 기준 충족 5편 중 5편이 50행 예산 밖 (생략·부록 참조)`; time `50 × 15초 + 0 × 4분 45초 = 12분 30초` | any ID is missing, the appendix is timed, rows exceed 50, or zero picks are blamed on a thin week |

