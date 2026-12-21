---
name: recall
description: Use when asked for a 'paper recall quiz' or '논문 복습 퀴즈' to pose one evidence-grounded question from research notes, then grade.
compatibility: Instruction-only; reads paper notes and an optional review list the user supplies. Writes nothing and schedules nothing. No scripts or other skills required.
allowed-tools: Read Grep Glob
metadata:
  author: arous
  version: "1.0.0"
  tags: research, papers, active-recall, korean
---

# Recall · 논문 회상 퀴즈

## Purpose

Strengthen memory of papers the user has read by asking one question at a time, grounded in their own notes or the paper, and grading only what they actually answered. Use only for research papers and paper notes, not for meetings, chats, or general reminders.

## Prerequisites

The user's paper notes or excerpts, each with a source and locator (`Table 2`, `§4`, page). Optionally a review list with item, last result, and due date. Read only: never write files, databases, calendars, or reminders.

## Instructions

1. **Choose one item.** Order: previously wrong or partial items that are due or overdue → other due items → never-asked items. Use a not-due item only when nothing else exists, and say so. Without dates, pick the first item and state that no due data was given.
2. **Check the evidence.** The item needs a concrete claim plus a source locator. If it lacks either, write `근거 부족 — 출처나 원문 위치가 필요합니다` and ask for it instead of inventing a question.
3. **Ask exactly one question** that tests understanding (why, under what condition, compared to what), answerable from the evidence. Show the paper and locator, not the answer.
4. **Stop and wait.** End the turn after the question. Do not show hints, the rubric, or the answer until the human replies.
5. **Grade the reply.**
   - Show the reference answer and a 2–3 point rubric, each point tied to the locator.
   - Mark each point `충족` / `부분` / `누락`, then give `정답`, `부분`, or `오답`.
   - Empty, "모르겠어요", or "그냥 알려줘" is `미응답`: reveal the answer and give no credit.
6. **No fabricated mastery.** One correct answer is `이번 회차 정답`, never "mastered". Do not credit points the user did not state.
7. **Retry suggestion.** For `부분`, `오답`, or `미응답`, suggest a retry about one week later (give the date, today + 7) with a different example or angle, and say what that example would be. This is a suggestion only; do not schedule it.
8. **Record line.** End with `기록 제안: <항목> · <날짜> · <결과>` for the user to copy if they keep a log.
9. **Validate before sending.** Turn 1 holds one question and nothing that reveals the answer; turn 2 credits only stated points. If a notes file fails to load, report the error instead of quizzing from memory.

## Examples

Input (synthetic note, 2026-12-21): `KV-Lite — 긴 문맥 KV 캐시를 저정밀 저장, 메모리 3.1배↓, LongBench 41.2 vs 41.9 (Table 2), 코드 과제 하락 큼 (§6)`. Review list: this item, last result `오답`, due 2026-12-20.

Turn 1 (question only):

```markdown
**복습 1문항** · KV-Lite (`Table 2`, `§6`) · 기한 지난 오답 항목
KV-Lite의 성능 하락이 평균보다 크게 나타나는 과제 유형은 무엇이고, 평균만 보면 왜 오해할 수 있나요?
```

Turn 2 (after the user answers "코드 과제요. 평균이 0.7점이라 거의 손실 없어 보여서"):

```markdown
**채점** · 정답
- 코드 과제에서 하락 큼 (`§6`) — 충족
- 평균 0.7점 하락이 과제별 편차를 가림 (`Table 2`) — 충족
참고 답: 코드 과제 하락이 크고, LongBench 평균 41.2 vs 41.9는 과제별 차이를 숨긴다.
판정: 이번 회차 정답 (숙달 판정 아님)
기록 제안: KV-Lite · 2026-12-21 · 정답
```

## Limitations

- Grades against the supplied notes; if the notes are wrong, the rubric is wrong. Flag notes that conflict with a quoted paper passage.
- Keeps no memory between sessions; due dates come only from the user's list.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Asked about a meeting or a chat | Out of scope | Say this skill covers paper notes only |
| User asks for the answer before replying | Skipping recall | Offer to reveal it as `미응답`; no credit |
| Note has a number but no source | Missing evidence | Ask for the source before quizzing |

Acceptance cases: [tests/acceptance-cases.md](tests/acceptance-cases.md).
