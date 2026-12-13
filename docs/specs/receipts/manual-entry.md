---
type: feature
---
# The organizer starts a receipt by typing it in, without a photo

## Why

Some receipts can't be photographed: it's lost, it's an online order, or the
organizer just wants to type three lines. Today the only way to type items is
to upload a photo and wait for the scan to fail. The organizer can instead
start a receipt with no photo and go straight to typing its items.

## Where it lives

- packages/db/prisma/migrations/0010_manual_receipts.sql: makes
  `image_blob_name` and `image_content_type` nullable, with a check that they
  are set or null together, and adds the `MANUAL` parse status. No existing
  row changes.
- packages/domain/src/receipt.ts: `createManualReceipt(userId)`;
  `getReceiptImage` returns 404 for a receipt with no photo.
- packages/domain/src/receipt-parsing.ts: refuses to start a parse on a
  MANUAL receipt.
- packages/domain/src/steps.ts: MANUAL counts as a finished scan.
- apps/web/app/api/receipts/route.ts: POST accepts a JSON body for a
  photoless draft alongside the existing multipart upload.
- apps/web/app/receipts/new/UploadForm.tsx: the **Enter by hand** button;
  apps/web/app/receipts/new/upload.ts maps its response.
- apps/web/app/receipts/[id]/scan/: the MANUAL state.
- apps/web/app/receipts/[id]/items/receipt-form.ts: the MANUAL subtitle.
- apps/web/tests/receipts-manual-route.test.ts, plus cases added to
  receipt-steps.test.ts, upload-screen.test.ts and items-screen.test.ts.

## Behavior

### Creating a photoless draft

- `POST /api/receipts` with `Content-Type: application/json` and the body
  `{}` creates a photoless draft. Any other JSON body (extra keys, an array,
  invalid JSON) returns 400 INVALID_INPUT and writes nothing. A multipart
  request keeps the existing upload contract (receipts/upload.md) unchanged;
  any other content type returns 400.
- Identity, the existing-user check and the 401 response are the same as for
  an upload, and happen before the body is read.
- The draft is the same as an uploaded one (DRAFT, EVEN, revision 1, USD,
  picking paused, the organizer's own participant row in the same
  transaction, ADR-0018) except: parse status is MANUAL, and it has no
  image blob or content type. No storage call is made.
- Success returns 201 with the receipt detail projection and
  `Location: /api/receipts/<id>`, and revalidates the receipt collection,
  as for an upload.

### Entry point (`/receipts/new`)

- **Enter by hand** (pencil icon) sits beside **Scan a receipt** (camera
  icon) as the page's two start buttons (receipts/upload-screen.md). It
  sends the JSON request; while it runs it reads "Creating…" and the start
  buttons are disabled.
- 201: the browser goes to `/receipts/<id>/items`. 401: to `/login`,
  returning to `/receipts/new`. 503: "Couldn't start the receipt. Try again
  in a moment." A network failure: "Couldn't reach the server. Check your
  connection and try again." Errors are announced with `role="alert"` and
  focus moves to them.
- While a photo preview is showing, **Enter by hand** is hidden; Choose a
  different photo brings it back.

### Steps and screens for a MANUAL receipt

- In receipts/flow.md's step table, MANUAL counts as a finished scan: Scan is
  done, and Items is available immediately. Items, Assign and Finalize follow
  the existing rules.
- `/receipts/[id]` on a new MANUAL receipt lands on Items.
- The Scan page for a MANUAL receipt starts no parse and shows "No photo —
  this receipt is entered by hand" with a **Go to items** link.
- The Items page subtitle reads "Type the lines from the receipt, then
  confirm."
- `POST /api/receipts/[id]/parse` on a MANUAL receipt returns 409 CONFLICT
  "This receipt has no photo to read" and changes nothing.
- `GET /api/receipts/[id]/image` on a receipt with no photo returns 404,
  without a storage call.
- Everything after creation (editing items, people, picks, bills, delete,
  restore, the bills list) works the same as for a scanned receipt.

## Examples

| State / input | Behavior |
|---|---|
| Signed in, press Enter by hand | 201; lands on `/receipts/<id>/items`; step bar shows Scan done, Items current |
| `POST /api/receipts` with `{}` | 201; parse status MANUAL; no blob written; organizer row present |
| `POST /api/receipts` with `{"ownerId":"x"}` or `[]` | 400 INVALID_INPUT; no receipt |
| `POST /api/receipts` as `text/plain` | 400 INVALID_INPUT |
| Signed out, JSON `{}` | 401; body not read |
| Open `/receipts/<id>` on a new MANUAL receipt | 307 to `/receipts/<id>/items` |
| Open `/receipts/<id>/scan` on a MANUAL receipt | "No photo" message and Go to items; no parse request |
| Parse a MANUAL receipt | 409; revision unchanged |
| Image of a MANUAL receipt | 404; storage not contacted |
| MANUAL receipt, items typed and confirmed | Assign available, as for a scanned receipt |
| Upload a photo as before | Unchanged: multipart path, Scan step reads it |

## Verify

- pnpm test: receipts-manual-route.test.ts covers the JSON path against
  PGlite (defaults, organizer row, no storage call, rejected bodies, 401
  before the body is read, the photo pair constraint), the parse 409 and the
  image 404 with no storage call. receipts-upload-route.test.ts covers a
  non-multipart, non-JSON body. receipt-steps.test.ts covers MANUAL in the
  step table; upload-screen.test.ts the start buttons and the MANUAL scan
  state; items-screen.test.ts the MANUAL subtitle.
- pnpm typecheck and pnpm build pass.
- Drill (pnpm dev, signed in): on `/receipts/new` press Enter by hand, type
  two items and a tax, confirm, add a person, finalize. Then visit
  `/receipts/<id>/scan` and confirm no parse request appears in the network
  panel.
- Keyboard-only pass: Tab reaches Enter by hand and Enter activates it.
- Phone pass at 375px from web.md: the two start buttons sit side by side
  without horizontal scroll.

## Constraints & decisions

- A distinct MANUAL parse status, not FAILED or NOT_STARTED, so progress
  stays derived (ADR-0018) and nothing reads a photoless receipt as a scan
  that broke or one still waiting to start.
- The image columns become nullable rather than storing a placeholder blob:
  ADR-0006 keeps only real blob names in Postgres, and a fake one would
  reach the image route and the parser.
- The same `POST /api/receipts` creates both kinds, split on content type,
  so creation has one route, one auth path and one cache invalidation. The
  JSON body is empty on purpose: nothing about the receipt is accepted at
  creation, matching upload.md; metadata and items are entered on Items.
- No new dependency.

## Out of scope

- Adding a photo to a MANUAL receipt later, or turning a scanned receipt into
  a manual one. Neither exists.
- Prefilling merchant, date or items at creation; they are entered on the
  Items step (receipts/edit-screen.md, receipts/items.md).
- Changes to the upload, scan or parse paths for receipts with a photo
  (receipts/upload.md, receipts/upload-screen.md, receipts/parse.md).
