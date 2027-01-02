# Phase 5: Optimization and Quantization

## Status

Plan and tables are ready. Measurements are added as runs are completed. Empty cells mean not yet measured.

## Goal

Find the smallest and fastest configuration of the best Phase 4 model that keeps output quality close to the baseline.

## Model tested

[fill in: best model from Phase 4, e.g. qwen3:8b]

## Quantization comparison

| Variant                 | Ollama tag | File size (GB) | RAM used (GB) | Tokens/sec | Avg seconds per item | JSON valid (x/N) | Avg score (1-5) |
| ----------------------- | ---------- | -------------- | ------------- | ---------- | -------------------- | ---------------- | --------------- |
| Q4_K_M (default)        |            |                |               |            |                      |                  |                 |
| Q8_0                    |            |                |               |            |                      |                  |                 |
| Smaller model (e.g. 4B) |            |                |               |            |                      |                  |                 |

## Runtime settings tested

| Setting                         | Values tried | Effect on speed | Effect on quality |
| ------------------------------- | ------------ | --------------- | ----------------- |
| Context size (num_ctx)          |              |                 |                   |
| Max output tokens (num_predict) |              |                 |                   |
| Temperature                     | 0.2 vs 0.7   |                 |                   |
| Thinking on/off (Qwen3)         |              |                 |                   |
| keep_alive (model stays loaded) |              |                 |                   |

## Method

- Same six items from eval_set.jsonl, same prompts, same settings except the one being tested.
- Record file size from `ollama list` and RAM from Task Manager during a run.
- Score quality by hand with the Phase 3 rubric.
- Change one setting at a time.

## Findings

To be written after the runs, based only on the tables above.

## Recommendation for AI Mentor

To be written after the runs. Should state the chosen quantization level, the expected speed, and the quality trade-off.

## Limitations

- Small dataset, one laptop, hand scoring.
- Speed on a server GPU will differ from this laptop.

## Next step

Phase 6: customization and fine-tuning (optional).
