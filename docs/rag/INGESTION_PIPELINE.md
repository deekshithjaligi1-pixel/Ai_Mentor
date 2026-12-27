# Content Ingestion Pipeline

> **Current `main` Branch Status:**
> This guide documents all ingestion components currently merged into `main`, and clearly notes the parts still pending in dependency issues (`#774`, `#780`, `#781`, and `#795`).

---

## 1. Overview

The content ingestion pipeline turns course lessons and uploaded PDFs into clean, searchable text chunks for Retrieval-Augmented Generation (RAG) in `ai_service`.

```text
[LessonContent / PDF] ──▶ [Extract & Normalize] ──▶ [Chunk Text] ──▶ [Vector Index (#780/#781)]
```

### Key Modules in the Repository

- **Lesson Reader (`ai_service/backend/services/lesson_source_reader.py`):** Reads `Lesson` and `LessonContent` rows, removes UI formatting fields, and computes a SHA-256 content hash.
- **PDF Extractor (`ai_service/backend/services/pdf_extractor.py`, `pdf_worker.py`, `text_normalizer.py`):** Extracts text from uploaded PDFs inside an isolated subprocess with size, page, and timeout limits.
- **Text Chunker (`ai_service/backend/api/v1/endpoints/chunking.py`):** Splits normalized text into overlapping chunks via `POST /api/v1/chunk-text`.
- **Course Seeder & Schema (`backend/scripts/seedCourses.js`, `backend/models/modelAssociations.js`):** Defines the `Course -> Module -> Lesson -> LessonContent` database hierarchy and cascade delete rules.

---

## 2. Supported vs. Unsupported Sources

| Source Type                          | Status            | Details & Reason                                                                                                                                                                       |
| :----------------------------------- | :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lesson Content (`LessonContent`)** | **Supported**     | Handled by `build_source_document()` in `lesson_source_reader.py`. Combines `introduction` and `keyConcepts` (`title` + `description`).                                                |
| **Uploaded PDFs**                    | **Supported**     | Handled by `extract_pdf_text()` in `pdf_extractor.py` using an isolated `pypdf` subprocess (`pdf_worker.py`).                                                                          |
| **AI Video Transcripts (`AIVideo`)** | **Not Supported** | `AIVideo` stores generated media files (`.txt`, `.mp3`, `.mp4` from `lesson_pipeline.py`), and no transcript adapter is connected to RAG ingestion.                                    |
| **YouTube Transcripts**              | **Not Supported** | `Lesson.youtubeUrl` is stored in the database, but no external YouTube caption fetcher is implemented in `ai_service` to avoid brittle scraping and network failures during ingestion. |

### Seed-Data Limitation (`LessonContent`)

In `backend/scripts/seedCourses.js`, **only one `LessonContent` row is created per course**:

- All modules and lessons are inserted (`Module.bulkCreate`, `Lesson.bulkCreate`), but `LessonContent.create` runs only once for `learning.currentLesson`.
- All other seeded lessons have `content = null` and are skipped (`skipped_count += 1`) by `build_source_documents()` until content is added.

---

## 3. Pipeline Stages

### Stage 1A: Lesson Content Extraction (`lesson_source_reader.py`)

- **Input:** Lesson records containing `course_id`, `module_id`, `lesson_id`, titles, and `content` (`introduction`, `keyConcepts`).
- **Output:** `(documents: list[SourceDocument], skipped_count: int)` where each document has `source_key = lesson["lesson_id"]` and a SHA-256 `content_hash`.
- **Failure Modes:**
  - Empty or missing `content`: Returns `None` and increments `skipped_count` (does not crash).
  - Non-string values inside fields: Safely converted to empty strings via `_clean_text()`.

### Stage 1B: PDF Text Extraction (`pdf_extractor.py` & `pdf_worker.py`)

- **Input:** Raw `pdf_bytes` bounded by `PDF_MAX_BYTES`, `PDF_MAX_PAGES`, and `PDF_TIMEOUT_SECONDS`.
- **Output:** `list[ExtractedPdfPage]` with 1-indexed `page_number` and normalized text (line-wrap hyphens joined via `normalize_pdf_text()`).
- **Failure Modes:**
  - Empty or invalid PDF structure: Raises `CorruptPdfError`.
  - Password-protected PDF: Raises `EncryptedPdfError`.
  - Scanned PDF with no selectable text: Raises `NoExtractableTextError`.
  - Exceeds byte or page limits: Raises `PdfLimitExceededError`.
  - Exceeds time budget: Kills the worker process (`process.kill()`) and raises `PdfTimeoutError`.

### Stage 2: Deterministic Text Chunking (`api/v1/endpoints/chunking.py`)

- **Input:** Authenticated `POST /api/v1/chunk-text` request (`verify_service_key`) with `text`, `course`, `module`, `lesson`, and `page_range`.
- **Output:** `ChunkTextResponse` with `chunk_count` and overlapping chunks built using `RAG_CHUNK_SIZE` and `RAG_CHUNK_OVERLAP`.
- **Failure Modes:**
  - Invalid service key: Rejected (`401`/`403`).
  - Text size exceeds `RAG_MAX_UPLOAD_BYTES`: Returns `413 Content Too Large`.

### Stage 3: Orchestration & Vector Indexing (Pending `#780` & `#781`)

- The idempotent ingestion orchestrator (`#780`) and ingestion/removal endpoints (`#781`) are still pending merge into `main`. Once merged, this stage will embed chunks and write them to the vector store.

---

## 4. State Machine, Change Detection & Recovery

### State Transitions (Planned in `#780`)

Ingestion jobs follow the lifecycle `pending` -> `processing` -> `indexed` (or `failed`). Because `#780` is not merged into `main` yet, verify exact enum names in the orchestrator module once it lands.

```text
[Source Updated / Reindex Requested]
               │
               ▼
   ┌───────────────────────┐
   │  Compare SHA-256 Hash │  calculate_content_hash()
   └───────┬───────┬───────┘
           │       │
      (Match)   (Changed)
           │       │
           ▼       ▼
      [Skip]   [Extract ──▶ Normalize ──▶ Chunk ──▶ Embed]
                                                   │
                                                   ▼
                                      [Atomic Replace & Commit (#780)]
```

### Change Detection & Reliability Controls

- **Content Hashing (Implemented in `main`):** `calculate_content_hash()` generates a deterministic SHA-256 digest of the rendered text. Formatting-only edits do not change the hash, preventing unnecessary re-indexing.
- **Subprocess Isolation (Implemented in `main`):** `extract_pdf_text()` runs `pdf_worker.py` in a child process and kills it on timeout or cancellation so bad PDFs cannot freeze the API server.
- **Atomic Replacement, Deduplication & Stuck-Job Recovery (Pending `#780`):** Swapping old vs. new chunks per `source_key`, locking concurrent requests for the same source, and recovering stuck jobs on timeout/shutdown will be finalized when `#780` merges.

---

## 5. Update and Deletion Propagation

Database cascade rules below are verified in `backend/models/modelAssociations.js`.

| Event                 | Database Behavior (`modelAssociations.js`)                                                                                                  | Vector Index / RAG Behavior                                                                                                 |
| :-------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------- |
| **Material Replaced** | No dedicated `Material` model exists yet; updated text produces a new SHA-256 `content_hash`.                                               | Orchestrator (`#780`, pending merge) replaces old chunks for that `source_key` when the hash changes.                       |
| **Material Deleted**  | No dedicated `Material` model exists yet.                                                                                                   | Requires calling the index-removal endpoint (`#781`, pending merge) with the material's `source_key`.                       |
| **Lesson Deleted**    | `Module -> Lesson` and `Lesson -> LessonContent` both use `onDelete: "CASCADE"`, deleting `LessonContent` and `AIVideo` rows automatically. | Vector index entries for `lesson_id` (`source_key`) must be deleted via the index-removal endpoint (`#781`, pending merge). |
| **Course Disabled**   | `Course` has no `isActive` or `disabled` column in the database schema today.                                                               | Not supported at the DB level yet; if added later, retrieval filtering or explicit index removal (`#781`) will be required. |
| **Course Deleted**    | `Course -> Module -> Lesson -> LessonContent` cascades via `onDelete: "CASCADE"`, removing all child records.                               | All vector chunks matching `course_id` must be purged via the index-removal endpoint (`#781`, pending merge).               |

---

## 6. How to Trigger a Course Reindex

### 1. Test Text Chunking Today (`main`)

Verify extraction and chunking against a running `ai_service` instance:

```bash
curl -X POST "http://localhost:8000/api/v1/chunk-text" \
  -H "Content-Type: application/json" \
  -H "X-Service-Key: <AI_SERVICE_INTERNAL_KEY>" \
  -d '{
    "text": "Sample lesson introduction and key concepts text...",
    "course": "Course Title",
    "module": "Module Title",
    "lesson": "Lesson Title"
  }'
```

- **Expected result:** `200 OK` returning `chunk_count` and the generated `chunks` list (or `413` if text exceeds `RAG_MAX_UPLOAD_BYTES`).

### 2. Full Course Reindex (Pending `#781`)

The full course reindex and index-removal HTTP endpoints (`#781`) are not merged into `main` yet. Once `#780` and `#781` land, run the course reindex endpoint against a seeded course and record the exact endpoint path and verified response here.
