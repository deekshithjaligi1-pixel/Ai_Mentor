# Phase 2: Model Discovery and Selection

## Hardware used

- Laptop: Dell, Windows 11
- RAM: 32 GB
- GPU: [fill in from Task Manager, or "none (CPU only)"]
- Serving tool: Ollama (local); Colab/Kaggle free GPU for larger tests

## Selection criteria

- Open weights, license allows this use
- Fits in 32 GB RAM when quantized
- Instruct-tuned, reliable JSON output
- Enough context for summaries and lesson scripts
- Quantized (GGUF) build available

## Candidate models

| Model                     | Params   | License                                          | Context                                                        | Quantized build                                          | Target workflows                 | Source                                                                       |
| ------------------------- | -------- | ------------------------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------- |
| Qwen3 8B                  | 8.2B     | Apache 2.0                                       | 32,768 native, 131,072 with YaRN (Ollama default shows 40,960) | Q4_K_M, about 5.2 GB in Ollama                           | Summary, syllabus, lesson script | huggingface.co/openwalrus/Qwen3-8B, clickhouse.com/docs (ollama show output) |
| Llama 3.1 8B Instruct     | 8B       | Llama 3.1 Community License (custom, not Apache) | 128k                                                           | GGUF builds exist on Hugging Face; Ollama tag to confirm | Summary, syllabus                | docs.api.nvidia.com/nim/reference/meta-llama-3_1-8b.md                       |
| Qwen2.5-Coder 7B Instruct | 7.61B    | Apache 2.0                                       | 32,768 default config, 131,072 with YaRN                       | GGUF exists (QuantFactory)                               | Code explanation                 | huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct                                |
| Qwen3 4B (small option)   | about 4B | Not yet checked                                  | Not yet checked                                                | about 2.5 GB in Ollama (third-party note)                | Quiz, flashcards                 | To check on ollama.com/library/qwen3                                         |

## Shortlist for benchmarking

1. Qwen3 8B: general model, tested on summary, syllabus, lesson script
2. Llama 3.1 8B Instruct: comparison model for summary and syllabus
3. Qwen2.5-Coder 7B Instruct: code explanation
4. Qwen3 4B (if its license and context check out): quiz and flashcards, to test whether a small model is enough

## Notes

- Qwen3 8B is a reasoning-style model, so thinking output may need to be disabled for strict JSON.
- Llama 3.1's license has extra terms. Review them before any production use.
- Newer model releases may exist. The versions above are the ones verified on 2026-12-21.

## Verification log

- [x] Qwen3 8B: license, size, context, quantization checked
- [x] Llama 3.1 8B: size, context, license name checked
- [x] Qwen2.5-Coder 7B: size, license, context checked
- [ ] Qwen3 4B: license and context length
- [ ] Ollama tags for Llama 3.1 8B and Qwen2.5-Coder 7B
- [ ] Each model run once locally with Ollama

## Risks

- Small models may return invalid JSON, so validation and retries are needed
- Lesson scripts may lose quality on smaller models
- CPU-only speed may miss the 20 s assistant timeout

## Next step

Phase 3: build the evaluation dataset.
