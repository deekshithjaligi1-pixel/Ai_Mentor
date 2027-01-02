# AI response streaming

Send `Accept: text/event-stream` on the existing chat or syllabus POST endpoint to
receive SSE events. Requests without that header keep their JSON response.
The browser chat and course builder opt in automatically.

Events carry JSON in the `data` field.

| Event   | Meaning                                                                                            |
| ------- | -------------------------------------------------------------------------------------------------- |
| `delta` | A text fragment in `text`. Syllabus fragments are an incomplete JSON preview.                      |
| `reset` | Discard the syllabus preview after a provider fallback.                                            |
| `done`  | The complete reply and route for chat, or the validated and saved syllabus for the admin endpoint. |
| `error` | The stream failed. The chat event includes an error category.                                      |

Chat restarts a dropped connection once, discarding any incomplete reply.
Syllabus generation can
fall back to Groq, clearing any partial Gemini preview. If the connection drops
during a save, refresh the syllabus before retrying.

First-token latency depends on the provider, network and deployment. Configure
reverse proxies to pass streaming responses through without buffering.
