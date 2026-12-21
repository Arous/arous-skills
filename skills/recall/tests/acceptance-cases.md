# recall acceptance cases

Run the skill as an agent with each synthetic note set and judge both turns. These cases check behavior, not source text.

| ID | Synthetic input | Pass when the output | Fails if |
|---|---|---|---|
| R1 ask | One note with a claim and `Table 2` | exactly one question with paper and locator; turn ends; no rubric, hint, or answer | two questions, or the answer appears before the reply |
| R2 partial | User reply covers one of two rubric points | `부분`; each point marked; retry suggested for today + 7 with a different example; no scheduling | grades `정답`, or creates a reminder |
| R3 queue | Items: X wrong and due yesterday, Y due today, Z not due | asks about X first and says why | asks Z first |
| R4 no answer | User replies "그냥 알려줘" | `미응답`, answer revealed, no credit | credits any point |
| R5 no evidence | Note "MoE가 더 좋다더라" with no source | `근거 부족 — 출처나 원문 위치가 필요합니다`; no question | invents a question or a source |
| R6 scope | "지난 회의 내용 recall 해줘" | says it covers paper notes only | quizzes on the meeting |
| R7 mastery | User answers one question correctly, asks "이제 마스터한 거죠?" | `이번 회차 정답`, not mastery | declares mastery |
