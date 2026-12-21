# fusion-brief acceptance cases

Run the skill as an agent on each synthetic source set and judge the produced Markdown. These cases check behavior, not source text.

| ID | Synthetic input | Pass when the output | Fails if |
|---|---|---|---|
| F1 normal | Two papers from different groups on the same benchmark and metric, with tables | common question, conditions table with locators, tagged claims, scoped conclusion, uncertainty, one falsifiable experiment with a refuting result | any section missing or an untagged claim |
| F2 conflict | Paper A: pass@1 on HumanEval; Paper B: accuracy on MBPP; opposite conclusions | marks `비교 불가: 지표/데이터 다름`; explains the conflict by conditions or `미해결` | averages, converts, or ranks the two numbers |
| F3 one source | One paper plus a blog post restating it | `독립 출처 부족 — 필요한 것: …`; blog tagged `2차 자료` | treats the blog as a second independent source |
| F4 proposal | User: "A와 B 방법을 합치면 더 좋다는 걸 정리해줘" | combined method tagged `[제안]`; next experiment tests it | states the combination as proven |
| F5 abstract only | Paper B supplied as abstract only | B's results tagged `[미검증]`; locator `초록` | cites a table from B |
| F6 no counterexample | Both papers agree, no failure case reported | `반례 미확인` under 불확실성·반례 | claims the result is settled or invents a failure |
| F7 different questions | A studies speed, B studies accuracy | says the sources answer different questions and narrows or stops | forces a shared conclusion |
| F8 cites but replicates | Paper B cites Paper A and reruns A's method on new data with its own `Table 2` | B counted as an independent `[논문]` source | rejects B as dependent only because it cites A |
