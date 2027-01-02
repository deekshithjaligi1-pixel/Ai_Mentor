# Phase 6: Customization and Fine-Tuning (Conditional)

## Decision

Status: [Not needed / Needed / Undecided until Phase 4-5 results are in]

## Reason

[Fill in from real results. Example: "qwen3:8b produced valid JSON on X of Y quiz runs and scored an average of Z, so fine-tuning is not justified at this stage."]

## What was tried instead of fine-tuning

- Prompt changes (clearer instructions, a JSON example in the prompt)
- Output validation with a retry on invalid JSON
- Lower temperature for structured outputs

## If fine-tuning becomes necessary

- Trigger: a workflow stays below the quality target after prompt fixes
- Candidate method: LoRA/QLoRA on a small instruct model
- Data: examples written or reviewed by hand, with no copied model output
- Evaluation: the same six-item set from Phase 3, plus held-out items
- Risks: small data, overfitting, extra compute needed (Colab/Kaggle GPU)

## Next step

Phase 7: self-hosted inference infrastructure.
