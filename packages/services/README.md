# @project/services — Azure service adapters

Wraps the Azure SDKs for blob storage (images), queue storage (background jobs),
and Postgres `LISTEN`/`NOTIFY` (live events). Switches between local emulators
(Azurite) and production Azure based on environment variables.

**Boilerplate:** the queue adapter exposes a generic `enqueue(type, payload)`
helper. Example branches add typed helpers (`enqueueItemCreated`,
`enqueueThumbnail`) on top of these primitives.

## Public API

All exports come from `src/index.ts`:

### Queue (`src/queue.ts`)

| Export | What it does |
|---|---|
| `queueClient()` | Returns an Azure Queue client for the `jobs` queue |
| `enqueue(type, payload)` | Enqueues a generic job message |
| `JobMessage` | Generic type: `{ type: string; [key: string]: unknown }` |
| `encodeJobMessage(msg)` | Encodes a `JobMessage` as base64 JSON for the wire |
| `decodeJobMessage(text)` | Decodes a base64 wire message back into a `JobMessage` |

### Storage (`src/storage.ts`)

| Export | What it does |
|---|---|
| `uploadAttachment(entityId, filename, contentType, data)` | Initializes the container if needed, uploads a blob and returns its name |
| `deleteAttachment(blobName)` | Deletes a blob if it exists; storage failures propagate to the caller |
| `downloadAttachment(blobName)` | Downloads a blob; returns `{ data, contentType }` or `null` for BlobNotFound; other errors propagate |
| `storageAvailable()` | Initializes the container if needed and probes its metadata; returns false on failure |
| `safeBlobName(entityId, filename)` | Creates a safe, namespaced blob name from a user-supplied filename |
| `MAX_ATTACHMENT_BYTES` | 5 MB — the attachment size cap |

### Local receipt OCR (`src/ocr.ts`)

`recognizeReceipt(data)` returns English text using Tesseract.js 7.0.0 in a
bounded child process. Run `pnpm ocr:setup` before using it. No requests download
models or send images to an external provider. See
[the OCR runbook](../../docs/runbooks/receipt-ocr.md) for setup and deployment.

### Receipt vision parsing (`src/vision.ts`)

`parseReceiptWithVision(data, contentType)` sends one receipt image to the
OpenAI-compatible endpoint configured by `CLASSROOM_AI_URL` and
`CLASSROOM_AI_KEY`, using model `vision`. It runs server-side; the key must not
be exposed to browser code. The parse route validates the transcription and
uses local OCR when the API fails or returns no usable item lines.

### Notify (`src/notify.ts`)

| Export | What it does |
|---|---|
| `stagePayload(entityId, type)` | Returns a JSON string for `pg_notify` with a current timestamp |
| `onStage(entityId, handler)` | Subscribes to live events via Postgres `LISTEN` on the `events` channel; returns an unsubscribe function |

## Dependencies

- `@project/log` — pino logger
- `@azure/storage-blob` — Azure Blob SDK
- `@azure/storage-queue` — Azure Queue SDK
- `pg` — the PostgreSQL client driver (used by `notify.ts` for LISTEN)

## Consumers

- `apps/web` — via `@project/services`
- `apps/worker` — via `@project/services`

## The environment variable

```env
AZURE_STORAGE_CONNECTION_STRING=
```

Unset → Azurite (local emulator, started by `pnpm dev`). Set → real Azure
Storage. The `notify.ts` module uses `DATABASE_URL` (shared with `@project/db`).

## When to add a new adapter

A new external service (email, SMS, AI API) gets a new file in `src/` and a
re-export in `src/index.ts`. Keep the adapter pattern: the file wraps the
external SDK, exposes a clean async interface, and the rest of the codebase
never imports the SDK directly.
