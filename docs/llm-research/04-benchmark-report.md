# Phase 4: Model Setup and Baseline Benchmarking

## Status

Setup and test plan are ready. Benchmark runs and scores are being added as they are completed. Empty cells mean not yet measured.

## Setup

- Laptop: Dell, Windows 11, 32 GB RAM
- GPU: [fill in]
- Serving tool: Ollama, version [fill in]
- Models: qwen3:8b, llama3.1:8b (Ollama default quantization, Q4)
- Settings: temperature 0.2, max 1200 tokens, thinking off
- Dataset: experiments/llm/datasets/eval_set.jsonl (6 items)
- Script: run_eval.py, which sends each prompt to the local Ollama API and records seconds and tokens per second

## Method

1. Pull each model with Ollama.
2. Run all dataset items with identical settings.
3. Record latency and tokens per second automatically.
4. Score each output by hand (1-5) using the rubric in 03-evaluation-dataset.md.
5. For JSON workflows, record whether the output parses.

## Results

| Item       | Model       | Seconds | Tokens/sec | JSON valid | Score (1-5) | Notes |
| ---------- | ----------- | ------- | ---------- | ---------- | ----------- | ----- |
| quiz-001   | qwen3:8b    |         |            |            |             |       |
| quiz-001   | llama3.1:8b |         |            |            |             |       |
| flash-001  | qwen3:8b    |         |            |            |             |       |
| flash-001  | llama3.1:8b |         |            |            |             |       |
| sum-001    | qwen3:8b    |         |            | n/a        |             |       |
| sum-001    | llama3.1:8b |         |            | n/a        |             |       |
| syl-001    | qwen3:8b    |         |            | n/a        |             |       |
| syl-001    | llama3.1:8b |         |            | n/a        |             |       |
| code-001   | qwen3:8b    |         |            | n/a        |             |       |
| code-001   | llama3.1:8b |         |            | n/a        |             |       |
| lesson-001 | qwen3:8b    |         |            | n/a        |             |       |
| lesson-001 | llama3.1:8b |         |            | n/a        |             |       |

## Gemini/Groq baseline

Not yet measured. The same six items still need to be run through the current providers for a fair comparison.

## Findings

To be written after the runs, based only on the table above.

## Limitations

- Only 6 items and 2 models, so results show trends, not proof.
- Hand-scored by one person.
- Speed depends on this laptop only.
- sum-001 needs a real public source text before it is meaningful.

## Next step

Phase 5: optimization and quantization (compare model size and speed across quantization levels).
