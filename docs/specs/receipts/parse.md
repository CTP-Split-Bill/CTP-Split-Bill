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
- apps/web/app/api/receipts/[id]/parse/route.ts: POST and storage/parser orchestration.
- apps/web/tests/receipts-parse-route.test.ts: real route and PGlite coverage.
- packages/services/tests/vision.test.ts: implementation coverage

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
  image download; no database transaction spans those operations.
- The endpoint downloads only that receipt's stored image and sends it to the
  configured OpenAI-compatible vision API using `CLASSROOM_AI_URL` and
  `CLASSROOM_AI_KEY`, with model name `vision`. The API is the primary parser.
  The image leaves the application's hosting environment for this request;
  see [ADR-0020](../../adr/0020-external-vision-receipt-processing.md).
- If the vision API fails, returns an oversized or empty response, or cannot
  provide a JSON object, the endpoint returns a safe 503 error. If the API
  returns JSON that fails extraction validation or contains no usable items,
  the endpoint returns 400 so the organizer can enter the receipt manually.
  Receipt images are sent only to the configured vision API.
- Printed receipt values take precedence over handwritten total calculations.
  A clearly handwritten tip may populate the tip field. Suggested-tip tables
  and handwritten annotations are never item lines.
- Vision API requests have a 25-second timeout and do not automatically retry.
- The vision model is instructed to extract structured receipt information, including merchant name, address, purchase date, items, subtotal, tax, tip and total. It is instructed to copy amounts without performing calculations, use null for uncertain fields and exclude summary, suggested-tip and payment lines from receipt items. Receipt-level discounts remain null for manual correction (receipts/edit.md). Missing or inaccurate extraction data requires manual correction.
- The vision adapter decodes the model response into JSON data, tolerating surrounding Markdown code fences and prose. The domain parser normalizes model number/string representations, whitespace, blank nullable fields and date-only values before validating extraction against Extraction. Additional receipt-specific normalization is performed after validation.
- At least one usable item is required for success. There are at most 500
  items, with unique sequential line numbers and money/quantity values within
  the existing schema bounds. Zero-price lines such as "No onions" are kept;
  unit price is not inferred when the model leaves it null.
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
- Missing images return 404; no usable extraction returns 400; storage/vision
  outages and timeouts return 503 INTERNAL. Unexpected failures use generic
  500. Errors never expose sensitive vision API or storage internals. The owner reloads the current revision before retrying. A superseded attempt cannot overwrite a newer attempt.

## Examples

| State / input | Result |
|---|---|
| Owned draft, current revision, readable photo | 200; unverified extracted items and SUCCEEDED |
| Same revision submitted concurrently | One starts; the other gets 409 |
| Finalized or actively parsing receipt | 409 |
| Vision returns invalid extraction or no usable item lines | 400; FAILED, existing corrections preserved |
| Vision API fails, returns an oversized/empty response, or no JSON object | 503; FAILED, no partial data |
| Abandoned PARSING attempt is older than five minutes | Current-revision retry starts a new attempt |
| Previous attempt completes after a retry | Guard rejects it; newer data survives |

## Verify

- Fixture-based tests cover extraction normalization, null fields, malformed/oversized
  results, schema bounds and labelled totals
  Saved synthetic model-response fixtures cover numeric/string values, blank
  optional fields, date normalization, zero-price modifiers, and suggested-tip
  and payment-line exclusion. They are representative fixtures, not the six
  real-photo outputs from the issue.
- Route tests cover authentication, ownership, deletion, revision/state guards,
  actual persisted extracted values, assignment cleanup, rollback, failure
  preservation (including FAILED state after a vision outage or unusable
  extraction), abandoned-attempt recovery and competing writes.
- The vision API requires configured credentials. With CLASSROOM_AI_URL and CLASSROOM_AI_KEY, manually parse a receipt image and confirm the extracted values are saved while review remains required for a live drill.
- pnpm test, pnpm typecheck and pnpm build pass.

## Constraints & decisions

- The OpenAI SDK sends image requests to the configured OpenAI-compatible API;
  credentials remain server-side in environment variables.
- Parsing is synchronous for this endpoint. It does not enqueue work into the
  current worker, which has no receipt handler or retry contract.
- Two short transactions protect the attempt around external work. Revision
  guards prevent an old attempt from overwriting a retried attempt.
- The vision API provides a correction starting points, not trusted accounting data.
- No schema change is needed: existing parsing state, extraction, error,
  revision and updatedAt fields represent attempt state and recovery.

## Out of scope

- Thousands separators in parsed prices, non-USD or locale-specific number
  formats, and dates other than YYYY-MM-DD.
- Background queue delivery, multilingual extraction, confidence UI,
  automatic review/finalization and changes to financial reconciliation.
- Photo upload: upload.md; image retrieval: image.md; corrections: edit.md and
  items.md; exposing totals differences: totals-check.md.
