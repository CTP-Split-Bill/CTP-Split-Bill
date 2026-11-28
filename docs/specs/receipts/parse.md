---
type: feature
---
# The organizer extracts a stored receipt photo into an unreviewed draft

## Why

The organizer starts corrections from extracted receipt lines and totals
instead of entering every value by hand, then reviews them before splitting.

## Where it lives

- packages/domain/src/receipt-parsing.ts: input validation, extraction
  normalization and owner/revision-scoped parsing transitions.
- packages/services/src/vision.ts: primary vision API adapter.
- packages/services/src/ocr.ts: local image OCR fallback and bounded worker lifetime.
- apps/web/app/api/receipts/[id]/parse/route.ts: POST and storage/parser orchestration.
- packages/domain/tests/receipt-parsing.test.ts: extraction and transaction tests.
- apps/web/tests/receipts-parse-route.test.ts: real route and PGlite coverage.
- docs/runbooks/receipt-ocr.md: local language-data setup and a real-image drill.

## Behavior

- POST accepts JSON containing expectedRevision (an integer from 1 through
  2147483645, reserving two revision advances). Identity comes from the
  session; missing or unknown users return 401. Invalid JSON or revision
  returns 400. Unknown, foreign, missing and deleted receipts return 404.
- Finalized receipts, stale revisions and receipts with picking open
  (receipts/guest-picks.md) return 409. An active PARSING receipt
  returns 409. A PARSING attempt older than five minutes can be retried with
  its current revision; the previous attempt loses permission to complete.
- An atomic owner/DRAFT/revision check starts parsing, advances revision,
  records PARSING and clears the previous parser error. This commits before
  image download and OCR; no database transaction spans those operations.
- The endpoint downloads only that receipt's stored image and sends it to the
  configured OpenAI-compatible vision API using `CLASSROOM_AI_URL` and
  `CLASSROOM_AI_KEY`, with model name `vision`. The API is the primary parser.
  The image leaves the application's hosting environment for this request;
  see [ADR-0020](../../adr/0020-external-vision-receipt-processing.md).
- If the vision API fails, returns an oversized/empty result, or its result has
  no usable receipt items, the endpoint runs local English OCR. The adapter
  uses Tesseract.js with locally provisioned language data. Images are sent to
  the configured vision API; they are not sent to a separate OCR service.
- Printed receipt values take precedence over handwritten total calculations.
  A clearly handwritten tip may populate the tip field. Suggested-tip tables
  and handwritten annotations are never item lines.
- Vision API requests have a 25-second timeout and do not automatically retry.
  OCR execution has a 60-second budget; its worker is terminated on success,
  error or timeout. Setup documents any language-data provisioning separately
  from serving requests. Requests perform no language-data downloads.
- A line price or labelled amount accepts `.` or `,` as the decimal
  separator when exactly two digits and the end of the line follow it, with
  stray spaces allowed around it (`$8 ,99` → 8.99, `$3,49` → 3.49).
  Dot-matrix fonts print the decimal point as a tick that OCR reads as a
  comma. A comma followed by three digits (`1,080`) is never a decimal.
- A `Store:` value that is only a number, optionally followed by a register,
  terminal or lane (`Store: 7361 | Register: 20`), is not a merchant name.
- Extraction recognizes conservative item-name/line-price pairs and explicitly
  labelled subtotal, tax, tip and total values. Receipt-level discounts remain
  null for manual correction (receipts/edit.md). Uncertain fields stay null;
  missing unit price or quantity is not invented. Ambiguous metadata stays
  null. Discounts and unsupported layouts require manual correction. Suggested
  tip rows, state/total tax labels and payment lines are not items. The shared
  domain parser normalizes model number/string forms and date-only values before
  validating both vision and OCR extraction against `Extraction`.
- At least one usable item is required for success. There are at most 500
  items, with unique sequential line numbers and money/quantity values within
  the existing schema bounds. Raw OCR text is internal extraction data.
- Successful completion checks the same owner, receipt, PARSING state and
  attempt revision. In one transaction it replaces items, clears assignments
  and shared allocations, saves extracted fields and clears any prior manual
  discount, clears reviewedAt, records
  SUCCEEDED and advances revision. Participants and the selected payer remain;
  every participant's picksSubmittedAt is cleared (receipts/guest-picks.md).
  Items are unverified; existing review and finalization checks still apply.
- Success returns 200 with receipt detail and revalidates receipt/history
  caches. The response excludes raw extraction, blob names and parser errors.
- On failure after starting, a guarded transaction records FAILED, stores only
  a safe internal error summary and advances revision. Existing receipt fields,
  items, assignments and review data survive; no partial extraction is saved.
- Missing images return 404; no usable extraction returns 400; storage/OCR
  outages and timeouts return 503 INTERNAL. Unexpected failures use generic
  500. Errors never expose OCR internals. The owner reloads the current revision
  before retrying. A superseded attempt cannot overwrite a newer attempt.

## Examples

| State / input | Result |
|---|---|
| Owned draft, current revision, readable photo | 200; unverified extracted items and SUCCEEDED |
| Same revision submitted concurrently | One starts; the other gets 409 |
| Finalized or actively parsing receipt | 409; no new OCR work |
| Photo has no usable item lines | 400; FAILED, existing corrections preserved |
| Vision API fails and OCR also fails | 503; FAILED, no partial data |
| Vision returns no usable items; OCR succeeds | OCR extraction is saved |
| Abandoned PARSING attempt is older than five minutes | Current-revision retry starts a new attempt |
| Previous attempt completes after a retry | Guard rejects it; newer data survives |

## Verify

- Fixture-based tests cover extraction, comma decimals, numeric store
  labels, null fields, malformed/oversized
  results, schema bounds and labelled totals without requiring an OCR service.
  Saved synthetic model-response fixtures cover numeric/string values, blank
  optional fields, date normalization, zero-price modifiers, and suggested-tip
  and payment-line exclusion. They are representative fixtures, not the six
  real-photo outputs from the issue.
- Route tests cover authentication, ownership, deletion, revision/state guards,
  actual persisted extracted values, assignment cleanup, rollback, failure
  preservation, timeout cleanup, abandoned-attempt recovery and competing writes.
- The OCR runbook provisions local English data and parses the checked-in synthetic
  receipt-image fixture as fallback, then compares stored items and totals and
  confirms that review remains required. The vision API requires configured
  credentials for a live drill.
- pnpm test, pnpm typecheck and pnpm build pass.

## Constraints & decisions

- The OpenAI SDK sends image requests to the configured OpenAI-compatible API;
  credentials remain server-side in environment variables.
- tesseract.js 7.0.0 provides local OCR without a cloud account.
  pnpm ocr:setup provisions English tessdata_fast 4.1.0 with a pinned SHA-256.
  Its Apache-2.0 source is https://github.com/tesseract-ocr/tessdata_fast.
  The model lives in ignored .ocr/ or absolute RECEIPT_OCR_DATA_DIR.
- A child process bounds OCR initialization and recognition together. Its worker
  is terminated on normal completion; timeout/error kills the entire process.
  The deployment includes the workspace manifest, OCR runner and runtime
  dependencies. Language data is provisioned before requests are served.
- Parsing is synchronous for this endpoint. It does not enqueue work into the
  current worker, which has no receipt handler or retry contract.
- Two short transactions protect the attempt around external work. Revision
  guards prevent an old attempt from overwriting a retried attempt.
- Vision and OCR provide correction starting points, not trusted accounting data.
- No schema change is needed: existing parsing state, extraction, error,
  revision and updatedAt fields represent attempt state and recovery.

## Out of scope

- Thousands separators in parsed prices, non-USD or locale-specific number
  formats, and dates other than YYYY-MM-DD.
- Cloud OCR, background queue delivery, multilingual extraction, confidence UI,
  automatic review/finalization and changes to financial reconciliation.
- Photo upload: upload.md; image retrieval: image.md; corrections: edit.md and
  items.md; exposing totals differences: totals-check.md.
