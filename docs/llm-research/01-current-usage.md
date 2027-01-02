# Existing LLM Usage Analysis

## Provider architecture

- `services/providers/base.py` defines the provider interface.
- `manager.py` selects the provider. `gemini_provider.py` and `groq_provider.py` implement it.
- `validation.py` checks model output.
- `embedding_provider.py` is separate and must stay unchanged.
- Config lives in `config.py` and currently requires `GEMINI_API_KEY`.

## Workflow inventory

| Workflow         | Provider path                        | Entry point                                     | Output     | Timeout |
| ---------------- | ------------------------------------ | ----------------------------------------------- | ---------- | ------- |
| Lesson script    | Provider abstraction                 | `lesson_pipeline.py`, `schemas/lessons.py`      | TBD        | TBD     |
| Syllabus         | Provider abstraction                 | `syllabusController.js`                         | TBD        | TBD     |
| Code explanation | Provider abstraction                 | `aiRoutes.js`                                   | TBD        | 60 s    |
| Quiz             | Direct Gemini/Groq helper in manager | TBD                                             | JSON (TBD) | TBD     |
| Flashcards       | Direct Gemini/Groq helper in manager | TBD                                             | JSON (TBD) | TBD     |
| Summary          | Direct Gemini/Groq helper in manager | `summaryController.js`, `schemas/summary.py`    | TBD        | TBD     |
| AI assistant     | Direct Gemini only                   | `assistant_service.py`, `assistantAIService.js` | TBD        | 20 s    |

## Constraints found

- Node.js assistant timeout is 20 s and code explanation is 60 s.
- The assistant depends directly on Gemini, so it needs provider abstraction first.
- Embeddings are out of scope.
- Lesson generation already stores provider/model metadata, video transcripts and caching.

## Migration risk

| Workflow         | Risk        | Reason                                  |
| ---------------- | ----------- | --------------------------------------- |
| Quiz, flashcards | Low         | Short, structured output                |
| Summary          | Low-Med     | Depends on input length                 |
| Syllabus         | Medium      | Structured, longer output               |
| Code explanation | Medium-High | Accuracy matters, 60 s budget           |
| Lesson script    | High        | Long output, quality-sensitive          |
| Assistant        | High        | Gemini-only, 20 s limit, conversational |

## Candidates to test first

Quiz, flashcards and summary, then syllabus.

## Still to verify in code

Model names, token limits, retries and fallbacks, typical prompt and output sizes.
