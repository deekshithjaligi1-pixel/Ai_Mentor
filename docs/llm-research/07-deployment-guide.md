# Phase 7: Self-Hosted Inference Infrastructure

## Status

Plan and tables are ready. Items are marked done only after being tested. Empty cells mean not yet measured.

## Goal

Show how the selected model could be served to the AI Mentor backend as a self-hosted service, without changing production code.

## Serving options compared

| Option           | Setup effort | Hardware   | Strengths                               | Weaknesses                                | Tested? |
| ---------------- | ------------ | ---------- | --------------------------------------- | ----------------------------------------- | ------- |
| Ollama           | Low          | CPU or GPU | Simple, REST API, easy model management | Less control, lower throughput under load |         |
| llama.cpp server | Medium       | CPU or GPU | Light, GGUF support, OpenAI-style API   | Manual setup                              |         |
| vLLM             | High         | NVIDIA GPU | High throughput, batching               | Needs a GPU, heavier setup                |         |

## Chosen option for prototype

[Fill in after testing, with reasons]

## Prototype setup (local)

1. Install Ollama and pull the chosen model.
2. Confirm the server responds:
   `curl http://localhost:11434/api/generate -d "{\"model\":\"<tag>\",\"prompt\":\"Say hi\",\"stream\":false}"`
3. Record the model tag, Ollama version and settings used.

## Integration design (proposal only, no production changes)

- A new provider class beside gemini_provider.py and groq_provider.py, following the interface in base.py.
- Provider selected through config.py (for example a LOCAL_LLM_URL and model name).
- Output goes through the existing validation.py checks.
- Fallback: if the local model times out or returns invalid JSON, retry once, then fall back to Gemini/Groq.
- Timeouts must fit the limits in 01-current-usage.md (20 s assistant, 60 s code explanation).

## Deployment options

| Option                       | Notes                                           |
| ---------------------------- | ----------------------------------------------- |
| Docker container with Ollama | Reproducible; needs GPU passthrough for GPU use |
| Separate VM or cloud GPU     | Isolates load from the main app                 |
| Same host as backend         | Cheapest, but competes for RAM                  |

## Operational concerns

- Model loading time and keep-alive
- Memory use per concurrent request
- Health check and restart policy
- Logging of latency and failures
- Security: bind to a private network, no public port

## Measured results

| Check                                       | Result |
| ------------------------------------------- | ------ |
| Time to first response (cold start)         |        |
| Time to first response (warm)               |        |
| Memory used while serving                   |        |
| Requests handled in parallel without errors |        |

## Limitations

- Tested on one laptop only, not a production server.
- No GPU server was tested unless stated above.

## Next step

Phase 8: integration prototype and load testing.
