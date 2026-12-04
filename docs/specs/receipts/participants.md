---
type: feature
---
# The organizer saves who is splitting a receipt, with optional phone or email, and can add someone at any time

## Why

Before anyone can be assigned an item, the organizer says how many people are
at the table and who they are. Names can wait — everyone starts as "Guest N" —
and a phone number or email is optional, needed only to send that person a
pick link. Someone who turns up late can be added without pausing picking,
since adding a person can't undo anyone's picks.

## Where it lives

- packages/domain/src/participants.ts: ReplaceParticipants, normalizePhone,
  normalizeEmail and the roster transaction.
- packages/db/prisma/schema.prisma: Participant.email (nullable) and
  Receipt.organizerParticipantId, added by append-only migrations.
- packages/domain/src/receipt.ts: createReceipt adds the organizer's row
  (receipts/upload.md).
- apps/web/app/api/receipts/[id]/participants/route.ts: PUT and POST.
- packages/domain/src/participants.ts also holds AddParticipant and the
  append transaction.
- apps/web/tests/participants-put-route.test.ts and
  participants-post-route.test.ts.

## Behavior

### Replacing the roster

- Body is `{ expectedRevision, participants: [{ id?, displayName?, phone?, email? }] }`,
  1–50 entries, in display order. Uses the owner/DRAFT/revision lock.
- An entry with an id must be a participant of this receipt (404 otherwise)
  and keeps that id. An entry without an id is created. Existing participants
  missing from the list are removed. The same id twice is 400.
- The saved order is the order sent (joinedAt is rewritten to match).
- displayName is trimmed, 1–50 characters. Blank or missing becomes
  "Guest N", where N is the entry's 1-based position among the entries
  other than the organizer's row, so the first unnamed guest is "Guest 1"
  wherever "You" sits.
- phone is optional. When present it is normalized to E.164 (US numbers may be
  entered without +1); anything that does not normalize returns 400 with
  message `phone: Enter a valid phone number`. An empty string clears it; an
  omitted phone keeps the stored one. Phones need not be unique.
- email is optional. When present it is trimmed and lowercased, at most 254
  characters, and must be a single address of the form local@domain;
  anything else returns 400 with message `email: Enter a valid email address`.
  An empty string clears it; an omitted email keeps the stored one. Emails
  need not be unique.
- Removing a participant that is the receipt's payer, or that has an
  assignment or shared allocation, returns 409 `CONFLICT`; the organizer
  unassigns first. Removing one with a pick link revokes it: the link's hash
  is deleted with the row (receipts/guest-picks.md).
- The receipt's organizer row (Receipt.organizerParticipantId) is created
  with the receipt and labeled "You" by screens. Leaving its id out of the
  list returns 409 `CONFLICT` "You can't remove yourself from the roster".
  Its name, phone, email and position can change like anyone's; a blank name
  becomes "You" rather than "Guest N". Receipts
  created before the organizer row have none, and nothing adds one.
- While picking is open the roster can't change: 409 `CONFLICT` "Pause
  picking to make changes" (receipts/guest-picks.md).
- Changing names, phones or emails keeps reviewedAt; the revision advances.
- Success returns receipt detail. Phones and emails appear only in owner
  responses (receipts/detail.md) and never in pick-link responses
  (receipts/guest-picks.md).
- Invalid input 400; unknown user 401; foreign receipt 404; finalized, parsing
  or stale 409. Failures roll back.

### Adding one person

- `POST /api/receipts/[id]/participants` takes
  `{ displayName?, phone?, email? }` with the owner ritual and no
  expectedRevision (ADR-0021). Name, phone and email follow the same rules
  as the PUT; an empty phone or email is stored as none.
- It works while Editing and while picking is open. Under the receipt row
  lock it appends the person at the end of the roster (joinedAt now), and
  advances the revision. A blank name becomes "Guest N", N being the new
  person's position among everyone but the organizer's row.
- It changes nothing else: no other participant, item, pick, assignment,
  done state, picking mode or reviewedAt.
- A roster already at 50 returns 409 `CONFLICT` "A receipt can have at most
  50 people". FINALIZED and PARSING receipts return 409. Invalid input 400;
  unknown user 401; foreign, unknown or deleted receipt 404.
- Success returns 201 with receipt detail; the new person is last in its
  participants.

## Examples

| Input | Result |
|---|---|
| Four entries, no names | Guest 1 … Guest 4 |
| "You" first, then two entries with no names | You, Guest 1, Guest 2 |
| `{ displayName: "  Maya ", phone: "(555) 201-3344" }` | "Maya", +15552013344 |
| phone "12" | 400 |
| `{ email: " Maya@Example.com " }` | maya@example.com |
| email "maya@" | 400 |
| Remove Sam, who is assigned the rice | 409; roster unchanged |
| Entry id from another receipt | 404 |
| Stale expectedRevision | 409 |
| List leaves out the organizer's row | 409; roster unchanged |
| Rename the organizer's row to "Andrew" | Saved; still the organizer row |
| Any roster save while picking is open | 409; roster unchanged |
| POST `{ displayName: "Priya" }` while picking is open | 201; Priya last; revision +1; every pick unchanged |
| POST `{}` on a roster of You, Guest 1 | "Guest 2" |
| POST on a roster of 50 | 409; nothing added |
| POST on a finalized receipt | 409 |

## Verify

- pnpm test (participants-put-route.test.ts) covers default naming, trimming,
  phone and email normalization and rejection, id retention, removal guards,
  removal revoking a pick link, rollback and stale revisions.
- pnpm test (picking-route.test.ts) covers the organizer row: it can't be
  removed, can be renamed and moved, and is skipped by "Guest N"; and the
  picking-open 409 writing nothing.
- pnpm test (participants-post-route.test.ts) covers naming, contact
  normalization, the append position, the revision advance with picks and
  done states untouched in both modes, the 50 limit, finalized and parsing
  409s, and foreign receipts.
- pnpm typecheck and pnpm build pass.

## Constraints & decisions

- Participants stay receipt-local with no account link (ADR-0014).
- The organizer is a participant (ADR-0018), so their share is never
  forgotten and screens can tell them from guests.
- Adding is the one roster change allowed while picking is open (ADR-0021):
  it can't rename, reorder or remove anyone, so it can't strand a guest's
  picks. It takes no expectedRevision because guest picks advance the
  revision constantly.
- The cap of 50 matches the people a single receipt plausibly splits between.
- E.164 storage makes later SMS delivery a formatting-free step.

## Out of scope

- The app sending SMS or email itself (receipts/guest-picks.md issues links;
  the organizer sends them from their own device).
- Reusing contacts across receipts or importing from a phone's contacts.
