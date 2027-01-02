# Phase 8: Integration Prototype

## Status

Design written. Prototype code and test results are added only after they are done and tested. Nothing here changes production.

## Goal

Show how a self-hosted model can be called through the existing provider layer, with validation and fallback, in a separate branch of my fork.

## Current provider layer (from 01-current-usage.md)

- base.py defines the provider interface
- manager.py selects the provider
- gemini_provider.py and groq_provider.py implement it
- validation.py checks outputs
- config.py holds keys and settings

## Proposed change (not applied to production)

| File                                       | Change                                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| services/providers/local_provider.py (new) | Calls the local server (Ollama REST API) and returns text in the same shape as the other providers |
| services/providers/manager.py              | Adds "local" as a selectable provider and a fallback order                                         |
| config.py                                  | Adds LOCAL_LLM_URL, LOCAL_LLM_MODEL, LOCAL_LLM_TIMEOUT                                             |
| tests/                                     | Adds tests for local provider success, timeout and invalid JSON                                    |

## Request flow

1. Workflow (quiz, summary, ...) asks manager for a provider.
2. Manager picks the provider set in config for that workflow.
3. local_provider sends the prompt to the local server.
4. Output goes through validation.py.
5. If it times out or fails validation, retry once, then fall back to Gemini or Groq.

## Workflow routing (proposal)

| Workflow         | First choice   | Fallback    | Reason                         |
| ---------------- | -------------- | ----------- | ------------------------------ |
| Quiz, flashcards | Local          | Gemini/Groq | Short, structured output       |
| Summary          | Local          | Gemini/Groq | Depends on Phase 4 scores      |
| Syllabus         | Local or cloud | Gemini/Groq | Decide from results            |
| Code explanation | Cloud          | Local       | Accuracy risk, 60 s limit      |
| Lesson script    | Cloud          | Local       | Long output, quality-sensitive |
| Assistant        | Cloud          | none        | 20 s limit, Gemini-only today  |

Final routing depends on the Phase 4 and 5 results.

## Constraints to respect

- Embedding provider stays unchanged
- Node.js timeouts: 20 s assistant, 60 s code explanation
- Provider and model metadata still saved with lessons
- Caching behaviour unchanged

## Rollout plan (proposal)

1. Feature flag off by default
2. Enable for one low-risk workflow
3. Compare quality and latency against the cloud provider
4. Expand only with approval from the maintainers

## Prototype status

- [ ] local_provider.py written
- [ ] Config settings added
- [ ] Tests written and passing
- [ ] Tried on a live local server

## Risks

- Local model slower than the timeouts allow
- Invalid JSON more often than cloud models
- Memory contention if hosted on the same machine as the backend

## Next step

Phase 9: load testing, further optimization and cost analysis.
