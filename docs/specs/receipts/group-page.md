---
type: feature
---
# A guest opens the group link, says who they are, and lands on their own pick page

## Why

The organizer shares one link or QR code with the whole table instead of
sending a link per person. Each guest opens it, taps their name, confirms
it, and is taken to their own pick page (receipts/guest-picks.md), with no
account. Opening the same link again on the same phone takes them straight
back, and after the receipt is finalized the link shows what everyone owes.

## Where it lives

- apps/web/app/g/[token]/page.tsx: server page. Reads the group projection
  through packages/domain/src/group-links.ts directly, with no HTTP request
  to itself.
- apps/web/app/g/[token]/ClaimPicker.tsx: client roster, confirmation,
  claim request and the "Continue as" check.
- apps/web/app/g/[token]/claim-store.ts: pure; reads and writes the personal
  URL kept in the browser, keyed by group token.
- apps/web/app/g/[token]/loading.tsx and error.tsx.
- apps/web/app/p/[token]/: the finalized summary component, reused for a
  finalized group link.
- apps/web/tests/group-page.test.ts.
- APIs used, unchanged: `GET /api/groups/[token]` and
  `POST /api/groups/[token]/claim` (receipts/guest-picks.md).

## Behavior

### Access and privacy

- `/g/<token>` is public for signed-out visitors (receipts/guest-picks.md).
  It has no receipt step bar or account menu, including when the browser
  holds an organizer session.
- An unknown, rotated or revoked token, a deleted receipt and a parsing
  receipt all show "This link isn't valid" with no receipt data. Other
  failures show a generic retry card, never the underlying error.
- The HTML, including loading and error responses, is not cached and sends
  `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`. Title,
  description, Open Graph and Twitter metadata say only "Split Bill", so a
  preview in a group chat names no merchant, person or amount.
- Opening the page writes nothing; only confirming a name does.

### Choosing a name

- The heading names the merchant when the receipt has one ("Who are you at
  Joe's Pizza?") and otherwise reads "Who are you?". The purchase date
  follows when there is one.
- Each participant from the group roster is one full-width row, at least
  44px tall, in roster order, with their colored initial (same color as on
  the organizer's board, by roster position) and name. The organizer isn't
  listed (the API omits them).
- An unclaimed name is a button. A claimed one is not interactive, reads
  "Taken", and is announced as taken.
- Tapping a name asks "Are you Maya?" with **Yes, that's me** and **Back**.
  Back sends nothing and returns focus to the name. Only Yes sends the
  claim.
- A successful claim saves the personal URL in the browser, keyed by the
  group token, and replaces the page with the personal URL.
- A 409 "Already claimed" (someone took the name first) refreshes the
  roster, marks the name Taken and says "Someone already picked Maya. If
  that's you, ask the organizer for a new link." A 409 "Receipt is
  finalized" reloads the page into the summary. A 404 shows "This link
  isn't valid". A network failure keeps the confirmation open with a retry.
- Below the roster: "Not on the list? Ask the organizer to add you." A
  **Check again** button, and a visible window regaining focus, re-read the
  roster, so a name the organizer adds while picking is open
  (receipts/participants.md) appears without a reload. The page doesn't
  poll.

### Coming back

- When the browser holds a personal URL for this group token, the page
  offers **Continue as Maya** above the roster, which goes to that URL. The
  name comes from the roster by the participant id saved with the URL.
- If that participant is no longer on the roster, or is shown unclaimed
  (their link was revoked), the saved URL is discarded and the offer isn't
  shown. A saved URL that 404s on the pick page is also discarded the next
  time the group page loads.
- The server never reads what the browser saved. Clearing site data only
  removes the shortcut; the guest asks the organizer for a new link
  (ADR-0017).

### Editing and finalized

- Claiming works while the organizer is editing. The pick page then shows
  its own read-only state until picking opens (receipts/guest-picks.md).
- A finalized receipt's group link shows the same split summary as a
  finalized personal link, with everyone's amount and **Pay <payer>**, and
  no roster or claim.

### Layout

- Phone-first and meets web.md's mobile standard: no horizontal scroll at
  375px, 44px targets, inputs and text at 16px or larger. The confirmation
  traps focus and closes on Escape. Every action is reachable by keyboard.

## Examples

| State / input | Behavior |
|---|---|
| Draft at "Joe's Pizza", Maya and Sam unclaimed | "Who are you at Joe's Pizza?"; two name buttons |
| Tap Maya, Back | Nothing sent; focus on Maya |
| Tap Maya, Yes | Claim sent; lands on Maya's /p/ page |
| Reopen the group link on the same phone | **Continue as Maya** shown |
| Sam's row while he holds a link | "Taken", not a button |
| Two phones confirm Maya at once | One lands on /p/; the other sees "Someone already picked Maya…" |
| Organizer adds Priya while picking is open; guest taps Check again | Priya appears, unclaimed |
| Organizer revoked Maya's link; Maya reopens on her phone | No Continue offer; Maya is unclaimed |
| Receipt finalized | Split summary, no roster |
| Rotated group token | "This link isn't valid" |
| Link preview in Messages | Title "Split Bill"; no merchant or names |

## Verify

- pnpm test (group-page.test.ts) covers static renders of the roster
  (claimed and unclaimed), the confirmation, the Continue offer, the
  finalized summary and the invalid-link page; the claim store (save, read,
  discard when unclaimed or missing); and the claim error paths (409
  taken, 409 finalized, 404, network).
- pnpm typecheck and pnpm build pass.
- Two-phone drill (pnpm dev): from the organizer's Assign step, share the
  group link; on phone A claim Maya and pick an item; on phone B Maya reads
  Taken; claim Sam. On phone A reopen the group link: Continue as Maya.
- curl the page with a rotated token: 404 page, `no-store`, `no-referrer`
  and `noindex` headers.
- Phone pass at 375px from web.md and a keyboard-only pass.

## Constraints & decisions

- Tapping a name never claims it; confirming does (ADR-0017), so a mis-tap
  costs nothing.
- The personal URL is kept in the browser rather than a cookie, because the
  server must not tie a browser to a participant; the group token is the
  key so two receipts on one phone don't collide.
- No polling: the roster changes rarely, and focus and Check again cover a
  late addition.
- The page reads the domain directly, like the personal pick page, so there
  is one projection and no self-request.

## Out of scope

- Guests adding themselves to the roster (ADR-0020 keeps that with the
  organizer).
- Picking, done and the personal page (receipts/guest-picks.md).
- Issuing, rotating and showing the group link (bills/split-screen.md and
  receipts/guest-picks.md).
