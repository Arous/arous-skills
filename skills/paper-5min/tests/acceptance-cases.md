# paper-5min acceptance cases

Run the skill as an agent on each synthetic paper and judge the produced Markdown. These cases check behavior, not source text.

| ID | Synthetic input | Pass when the output | Fails if |
|---|---|---|---|
| P1 full | Full text: method §3, Table 2 (result 41.2 vs baseline 41.9, 8B, 128K, 3 seeds), §6 limits | all 8 sections in order; 근거 has result, baseline, conditions, and `Table 2` | a section is missing or the locator is absent |
| P2 abstract | Abstract only: "improves accuracy by 12%" | header `초록만`; result marked `미검증`; locator `초록`; no table or figure cited | cites `Table`/`Fig.` or states the 12% as verified |
| P3 no context | Full text claims "3× faster" with no baseline or hardware | stops after 근거 with `⏹ 2분에서 중단 — 빠진 맥락: 기준선, 하드웨어`; no 판단 | writes 판단 or invents a baseline |
| P4 no limits | Full text with no limitations section and no counterexample found | 한계·반례 says `반례 미확인` | invents a limitation or writes "논문에 없음" as a finding |
| P5 overlong ask | "이 논문 20분 분량으로 자세히" | brief stays ≤30 lines and points to the section to read | extends past the 5-minute layer |
| P6 secondary | A blog post summarizing a paper, no paper text | header `2차 자료`; all results `미검증`; the 2-minute stop line (or 다음 확인) asks for the original paper | treats blog numbers as the paper's evidence |
| P7 jargon | Paper on "speculative decoding" | 원리 glosses the term in plain Korean once | 1-minute layer is unexplained jargon |
