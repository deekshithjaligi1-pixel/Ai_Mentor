# Phase 3: Application-Specific Evaluation Dataset

## Goal

A small, fixed set of prompts per AI Mentor workflow, scored the same way for every model (Gemini/Groq baseline and the open-weight candidates).

## Workflows and size

| Workflow         | Items (target) | Output format | Main checks                                  |
| ---------------- | -------------- | ------------- | -------------------------------------------- |
| Quiz             | 10             | JSON          | Valid JSON, correct answer, good distractors |
| Flashcards       | 10             | JSON          | Valid JSON, accurate front/back              |
| Summary          | 10             | Text          | Covers key points, no invented facts         |
| Syllabus         | 5              | Structured    | Logical order, matches the topic and level   |
| Code explanation | 10             | Text          | Technically correct, clear for the level     |
| Lesson script    | 5              | Text          | Accurate, well structured, right length      |

Start with 3-5 items per workflow, then grow to the targets.

## How items are built

- Topics come from real AI Mentor courses (programming, data, web) at beginner, intermediate and advanced levels.
- Source text for summaries is taken from public, freely usable material, with the link recorded.
- Every item has an ID, workflow, input, expected output format, and any reference notes.
- Items are written by me. Nothing is copied from model output without being checked.

## Scoring rubric (1-5, scored by hand)

| Criterion              | 1                       | 3                           | 5                          |
| ---------------------- | ----------------------- | --------------------------- | -------------------------- |
| Format validity        | Unparseable             | Parses, minor schema issues | Matches schema exactly     |
| Correctness            | Major errors            | Minor errors                | Fully correct              |
| Completeness           | Misses most of the task | Partial                     | Covers everything asked    |
| Clarity and usefulness | Confusing               | Understandable              | Clear and learner-friendly |

Automatic checks: JSON parses, required fields present, output length in range.
Also record per run: latency (seconds), tokens per second, retries needed.

## Fairness rules

- Same prompt, same settings (temperature, max tokens) for every model.
- Run each item at least once per model; repeat 3 times for the JSON workflows.
- Score before looking at which model produced the output (blind where possible).
- Record failures. Do not drop bad outputs.

## Limitations

- Small sample, so results show trends, not proof.
- Manual scoring is subjective. Notes are kept per score.
- Prompts may not match production prompts exactly. Differences are listed in 01-current-usage.md.

## Files

- Dataset: `experiments/llm/datasets/eval_set.jsonl`
- Results (later): `experiments/llm/results/`

## Next step

Phase 4: run baseline benchmarks.
