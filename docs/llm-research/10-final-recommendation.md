# Phase 10: Final Recommendation and Implementation Strategy

## Status

Structure ready. Every recommendation below is filled in only after the evidence from Phases 4-9 exists. TBD means not yet decided.

## Summary

[3-5 sentences: what was tested, the main result, and the overall recommendation, including whether some workflows should stay on external providers.]

## Deliverables reviewed

| Phase | File                                    | Complete? | Supporting evidence |
| ----- | --------------------------------------- | --------- | ------------------- |
| 1     | 01-current-usage.md                     |           |                     |
| 2     | 02-model-selection.md                   |           |                     |
| 3     | 03-evaluation-dataset.md                |           |                     |
| 4     | 04-benchmark-report.md                  |           |                     |
| 5     | 05-optimization-report.md               |           |                     |
| 6     | 06-customization-report.md              |           |                     |
| 7     | 07-deployment-guide.md                  |           |                     |
| 8     | 08-integration-architecture.md          |           |                     |
| 9     | 09-load-testing.md, 09-cost-analysis.md |           |                     |

## Final evaluation on held-out cases

- Held-out set: [N items per workflow, written after configurations were chosen and never used for tuning]
- Configurations tested: [model, revision, quantization, settings]
- No further tuning was done on these cases.

| Workflow         | Config | Valid output (x/N) | Avg score (1-5) | Median latency s | p95 s | Accepted rate |
| ---------------- | ------ | ------------------ | --------------- | ---------------- | ----- | ------------- |
| Quiz             |        |                    |                 |                  |       |               |
| Flashcards       |        |                    |                 |                  |       |               |
| Summary          |        |                    |                 |                  |       |               |
| Syllabus         |        |                    |                 |                  |       |               |
| Code explanation |        |                    |                 |                  |       |               |
| Lesson script    |        |                    |                 |                  |       |               |

## Recommendation per workflow

| Workflow         | Recommended model and revision | Hosting | Quantization | Evidence | Keep external provider? |
| ---------------- | ------------------------------ | ------- | ------------ | -------- | ----------------------- |
| Lesson script    | TBD                            |         |              |          |                         |
| Summary          | TBD                            |         |              |          |                         |
| Quiz             | TBD                            |         |              |          |                         |
| Flashcards       | TBD                            |         |              |          |                         |
| Syllabus         | TBD                            |         |              |          |                         |
| Code explanation | TBD                            |         |              |          |                         |

Check the issue's table for any extra columns and add them here.

## Is fine-tuning justified?

[Yes/No, with the evidence from Phase 6. Include the expected gain and cost if yes.]

## Supported capacity, quality, latency and cost

- Concurrency supported: [from Phase 9]
- Quality vs the Gemini/Groq baseline: [from Phase 4 and the held-out run]
- Latency vs existing timeouts (20 s assistant, 60 s code explanation): [from Phase 9]
- Cost per accepted result and break-even volume: [from 09-cost-analysis.md]

## Workflows that keep external providers or deterministic logic

[List each, with the reason.]

## Technical risks

- [Invalid JSON rate]
- [Latency under load]
- [Hardware dependency]
- [License terms, for example the Llama 3.1 Community License]

## Operational responsibilities and open questions

- Who hosts and monitors the model server
- Who updates model revisions
- Who is on call for failures
- Open questions for maintainers: [list]

## Staged production rollout

1. Feature flag off by default
2. Enable for one low-risk workflow for a small share of traffic
3. Monitor quality, latency, error rate and cost
4. Expand workflow by workflow
5. Review after each stage

## Monitoring

Latency (median and p95), error and timeout rate, invalid-output rate, fallback rate, cost per accepted result, RAM/VRAM and CPU/GPU use.

## Rollback conditions and recovery

- Roll back if: error rate, p95 latency or invalid-output rate exceeds [thresholds]
- Recovery: switch the feature flag off so all traffic returns to Gemini/Groq
- Verify recovery: [checks]

## Conclusion

[If experiments did not justify migration, say so. Keeping the existing providers is a valid result.]

## Approval

Findings presented at the Monday team meeting. Production changes only after approval.
