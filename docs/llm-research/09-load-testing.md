# Phase 9.1-9.2: Load, Reliability and Further Optimization

## Status

Plan and tables are ready. Results are added only after real tests. Empty cells mean not yet measured.

## Objective

Determine whether a self-hosted model can handle AI Mentor workloads within the existing timeouts, and what happens when it fails.

## Expected workload

[Derive from actual usage: requests per workflow per day from app logs or analytics, plus typical prompt and output sizes. Cite the source. If unavailable, state the assumption.]

## Test setup

- Server: Ollama on Dell laptop, 32 GB RAM, GPU: [fill in]
- Model and tag: [from Phase 5]
- Payloads: representative items per workflow from eval_set.jsonl
- Tool: Python benchmark harness (script in experiments/llm/load-testing/)

## 9.1 Load tests

Concurrency starts at 1, 2, 4, then 8, and goes higher only while stable.

| Concurrent requests | Completed | Failed | Throughput (req/min) | Median s | p95 s | Queue time s | CPU % | GPU % | RAM/VRAM GB | Timeouts |
| ------------------- | --------- | ------ | -------------------- | -------- | ----- | ------------ | ----- | ----- | ----------- | -------- |
| 1                   |           |        |                      |          |       |              |       |       |             |          |
| 2                   |           |        |                      |          |       |              |       |       |             |          |
| 4                   |           |        |                      |          |       |              |       |       |             |          |
| 8                   |           |        |                      |          |       |              |       |       |             |          |

Maximum sustainable capacity: [fill in]

## Failure and recovery tests

| Scenario                     | Expected                            | Observed |
| ---------------------------- | ----------------------------------- | -------- |
| Server stopped               | Clear error, immediate fallback     |          |
| Slow inference               | Deadline enforced, then fallback    |          |
| Invalid JSON output          | Bounded retry, then fallback        |          |
| Overload                     | Rejected or queued without crashing |          |
| Server restart               | Service recovers                    |          |
| External fallback also fails | Clean error to the user             |          |
| Retries                      | Bounded count, no endless loop      |          |

## 9.2 Further optimization

### Existing caching reviewed

- backend/routes/aiRoutes.js: [what it caches and how]
- ai_service/tests/test_generation_cache.py: [what it tests]

### Optimizations evaluated

| Change              | Latency effect | Quality effect | Keep? |
| ------------------- | -------------- | -------------- | ----- |
| Response caching    |                |                |       |
| Batching            |                |                |       |
| Prompt reduction    |                |                |       |
| Output-token limits |                |                |       |
| Async inference     |                |                |       |

### Cache design rules

- Key includes: workflow, normalized input, model revision, prompt version, language, preferences and access scope.
- Private or personalized output is never shared across unrelated users.
- Benchmarks are re-run after each significant optimization.

## Findings

To be written from the tables above only.

## Limitations

- One laptop, synthetic load, small prompt set.

## Files

- Scripts: experiments/llm/load-testing/
- Raw results: experiments/llm/results/

## Next step

09-cost-analysis.md
