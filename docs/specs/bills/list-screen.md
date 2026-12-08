---
type: feature
---
# The organizer sees their receipts grouped by what each one needs next

## Why

The organizer opens the home screen with two questions: which receipt do I
still have to finish, and who still owes me? Each row answers one of them
without opening the receipt, and the list is grouped so the receipts that
need action come first. The organizer can also clear out receipts they no
longer want (a test upload, a duplicate, an old bill) without losing one to a
mis-tap.

## Where it lives

- packages/domain/src/receipt-summaries.ts: owner-scoped receipt summary
  query and projection, shared with restore (receipts/delete.md).
- packages/domain/src/steps.ts: `receiptSteps` and `landingStep`, the step
  rules the summary's `nextStep` reuses.
- apps/web/app/api/receipts/summary/route.ts: summary collection GET.
- apps/web/app/page.tsx: home screen fetch and the signed-out landing.
- apps/web/app/components/HowItWorks.tsx: client leaf for the landing's steps.
- apps/web/app/hero/dinner.jpg: the hero photo, the StockCake JPG as it came.
  Imported rather than served from `public/`, which middleware keeps behind
  sign-in.
- apps/web/app/globals.css: the entry sequence's animation tokens and
  keyframes (components.md, "Design tokens").
- apps/web/app/lib/format.ts: summary to display-ready row props, grouping
  into sections, status and delete-dialog copy.
- apps/web/app/BillList.tsx: client list leaf that owns the sections, the
  Settled toggle, each bill card and the options under it, the delete
  confirmation and the Undo toast.
- apps/web/app/components/BillRow.tsx: one receipt row (presentational).
- packages/db/src/seed-examples.ts (`pnpm db:seed:examples`): example
  receipts for a signed-in account, for local review.
- apps/web/tests/receipt-summaries-route.test.ts,
  apps/web/tests/components.test.ts, apps/web/tests/bill-list.test.ts and
  apps/web/tests/home-page.test.ts.

## Behavior

### Summary

- `GET /api/receipts/summary` returns receipts owned by the signed-in user,
  including drafts and finalized receipts, ordered newest first by
  `createdAt`. Deleted receipts are excluded. The response does not change the
  existing `GET /api/receipts` contract.
- Each entry contains only these fields:

  | Field | Value |
  |---|---|
  | `id`, `status` | as stored |
  | `merchantName`, `title` | nullable strings |
  | `total` | nullable decimal string |
  | `createdAt` | ISO string |
  | `payerName` | display name of the payer participant, or null |
  | `participantCount` | every participant, including those without a bill |
  | `settled` | null for drafts and for finalized receipts with no bills; otherwise true exactly when `unpaidCount` is 0 |
  | `unpaidCount` | null exactly when `settled` is null; otherwise the number of bills not settled |
  | `outstanding` | null exactly when `settled` is null; otherwise the decimal-string sum of `amountOwed` over the unsettled bills (`"0.00"` when none) |
  | `nextStep` | for a draft, the step `/receipts/[id]` lands on (`landingStep`): `scan`, `items`, `assign` or `finalize`; null when finalized |
  | `picks` | for a draft where picking is open or anyone has said they're done: `{ open, done, total }`; otherwise null |

- Settlement uses the shared rule used by `presentBill`: manually paid
  (`paidAt`), the receipt payer, or zero `amountOwed`. The rule is implemented
  once in a shared domain helper and used by bill presentation, this summary
  and restore.
- In `picks`, `open` is whether picking is open (`picksOpenedAt` set),
  `total` counts participants other than the organizer, and `done` counts
  those with `picksSubmittedAt` set.
- `nextStep` comes from the same `receiptSteps` rules the step bar and step
  guard use (receipts/flow.md), so a row never names a step the receipt
  wouldn't open on.

### Screen

- The page shows a "Your bills" heading and a primary New receipt action,
  then a summary line, then up to three sections, each an `h2` over a list.
  A section with no receipts is not shown. Within a section, receipts stay
  newest first.
- The summary line answers the screen's two questions in one sentence:
  "You're owed $48.20 from 3 people · 2 receipts to finish", with the amount
  emphasised. The amount is the sum of `outstanding` over Waiting on payment
  and the people are the sum of their `unpaidCount`. Either half is left out
  when it is zero ("2 receipts to finish", "You're owed $9.00 from 1
  person"); with neither it reads "Everyone has paid you back." It counts
  only the rows shown, so it updates when a row is deleted or restored.
- Each section heading shows its row count beside the title. Waiting on
  payment also shows its total outstanding on the right ("$48.20 left").

  | Section | Receipts in it |
  |---|---|
  | In progress | Drafts |
  | Waiting on payment | Finalized with `unpaidCount` > 0 |
  | Settled | Finalized with `unpaidCount` 0, or with no bills |

- Settled starts collapsed: its heading is a toggle button "Settled n"
  with `aria-expanded`. When it is the only section, it has a plain heading
  and is always open. The choice is not remembered across visits.
- Each row is a card, and the card is a button that opens its options (below).
  A row shows, in the language of the screen:
  - first line: the name (merchant, then title, then "Untitled receipt";
    truncated to one line) and the total, right-aligned with tabular figures
    ("—" when there is none yet; it never wraps);
  - second line: the status, then the date ("Nov 16, 2026") after a "·";
  - for a draft, a four-segment step bar, filled up to `nextStep` (Scan
    through Finalize), so progress reads at a glance. The segment for the step
    in hand — the one straight after the filled ones — flashes slowly on every
    in-progress receipt, so a draft reads as under way rather than stalled.
    With reduced motion requested it holds still at part strength, so it still
    reads apart from a finished segment. The bar is decorative
    (`aria-hidden`); the status says the same thing in words.
- The status is coloured, with a matching dot, by whose move it is. The words
  carry the meaning; colour only speeds up scanning.

  | Whose move | Receipts | Colour |
  |---|---|---|
  | The organizer's | Drafts at a step, picking not open | brand (teal) |
  | Someone else's | Drafts with picking open; Waiting on payment | warning (amber) |
  | Nobody's | Settled | muted |
- The status depends on the receipt:

  | Receipt | Status |
  |---|---|
  | Draft, picking open | Picks open · 2 of 3 done |
  | Draft, `nextStep` scan | Next: check the scan |
  | Draft, `nextStep` items | Next: check items |
  | Draft, `nextStep` assign, `participantCount` 1 or less | Next: add people |
  | Draft, `nextStep` assign, nobody done | Next: assign items |
  | Draft, `nextStep` assign, some done | Next: assign items · 2 of 3 done |
  | Draft, `nextStep` finalize | Next: finalize |
  | Waiting on payment | 2 still owe · $48.20 left ("1 still owes") |
  | Settled, all bills settled | All paid |
  | Settled, no bills | Finalized |

- A draft with no merchant, title or total shows its "Untitled receipt" name
  in muted ink, so an abandoned upload reads differently from a real one.
- The card's accessible name is short: "<name>, <total>, <status>", with
  the total left out when there is none and the status's "·" read as a comma.
- Clicking a card slides a second, smaller card out from underneath it, and
  clicking again slides it back. A chevron on the bill card turns over with it.
  One card is open at a time, and none is remembered across visits. The
  options end up on screen: opening a card near the bottom scrolls to them.
- The options are a link and a danger-coloured button, side by side. The link
  goes to `/receipts/[id]`, which redirects to the receipt's next step
  (receipts/flow.md); a finalized receipt opens on Finalize.

  | Section | Link | Button |
  |---|---|---|
  | In progress | Continue | Delete |
  | Waiting on payment, Settled | View Details | Delete |

- The card has `aria-expanded`, and each option's accessible name ends with
  the receipt's name ("Delete Taco Night"). Opening leaves focus on the card,
  and Tab reaches the link, then Delete. Closed options are `inert`. With
  reduced motion requested the options appear without sliding.
- **Delete** opens an `AlertDialog` titled "Delete this receipt?" with
  **Cancel** and a destructive **Delete** action with a trash icon. The
  dialog shows the receipt itself, so the organizer confirms the right one:
  its name and total, then the date and how many people it covers ("3
  people", "1 person"). For a finalized receipt with `unpaidCount` > 0 an
  amber warning follows: "<n> people still owe $48.20. Their links will stop
  working." ("1 person still owes" for one). Every dialog ends "You can undo
  this right after." Screen readers get the same content as the dialog's
  description. Cancel or Escape closes it and returns focus to the row's
  Delete button, with its options still open.
- Confirming sends `DELETE /api/receipts/[id]` (receipts/delete.md). The row
  leaves the list as soon as the user confirms, and a section left empty
  disappears; focus moves to the "Your bills" heading. On 204 a toast reads
  "Deleted <name>" with an **Undo** action. If the list is now empty, the
  empty state shows.
- **Undo** sends `POST /api/receipts/[id]/restore` and the row returns in its
  original section and place, with its options closed. A 409 (already restored) also returns the row.
- If delete fails, the row returns and an error toast reads "Couldn't delete
  <name>. Try again." A 404 means the receipt is already gone: the row stays
  removed with no error. If restore fails, an error toast reads "Couldn't
  restore <name>." and the row stays removed.
- After delete or restore the page refreshes from the server, so a reload
  shows the same list.
- The page uses the shared shell's loading, empty and error states:
  `LoadingState` while the list loads, `EmptyState` with the New receipt
  action when there are no receipts, and the root error boundary
  (`app/error.tsx`) when the read fails.
- The endpoint returns raw decimal and ISO date strings. The page formats
  money and dates before they reach `BillRow`.
- `/` stays public (auth/sign-in.md). A signed-out visitor sees a landing
  with a Get Started button linking to `/login`; the shell's header carries
  the Sign in button opposite the home link
  ([components](../components.md), "The shell"). The summary query never runs
  for them.

### Landing hero

- The landing opens on a hero: a photo of friends at dinner fills it edge to
  edge, wider than the content column, from just under the header to a short
  strip (3rem) above the bottom of the first screen, so the page's own canvas
  shows below it and the visitor can tell the page goes on. The photo is
  decorative (no alt text), is the first image the page asks for, and covers
  the hero at any shape of screen, cropping rather than stretching.
- A dark scrim over the photo keeps the text on it readable in light and dark
  mode: "Split" and the tagline are white, "Bill" is teal, and the Get Started
  button keeps its own colours.
- On the photo, in a centred column: the logo, the "Split Bill" heading under
  it, the Get Started button, and the line **"Making your night out
  simpler"** under the button. The line arrives a word at a time, left to
  right: each word fades in where it stands, starting before the word
  before it has finished.
- The hero holds the screen while its last beats play out (below), then lets
  the page go: the rest of the page scrolls up over the strip under it. Every
  beat after the entry sequence is tied to the visitor's own scrolling, so
  scrolling back up plays it backwards, and the page never scrolls itself.
- "Scan", "Share" and "Settle" follow the hero, before How it works, each
  hidden until the scroll brings it in:
  - From `md` up they stand in a row across the screen, wider than the
    content column and evenly spread, and fade up one after another, left to
    right, as the row scrolls into view.
  - On a phone they run down the page, a third of a screen apart. Each one is
    blank until the scroll lifts it, and the scroll is what fades it up: it
    surfaces over its own stretch of scrolling rather than switching on, and
    is solid by the time it reaches the upper part of the screen.
  A word arrives by fading up from nothing, rising a little as it comes.

### Entry sequence

The landing assembles itself on arrival, in beats, each following the last.
The photo is there from the start; the beats play over it.

1. The logo appears alone on the screen, on the line the heading will take,
   growing into place.
2. It tears in two down its middle. The halves draw apart and tilt, far
   enough to clear the heading at any width.
3. "Split Bill" unfolds from the tear, out of the gap and into the halves'
   place.
4. Teal falls through "Bill", top to bottom, until the whole word carries it.
5. The halves slide back together under the word, fading as they meet, as
   the logo takes its place above the heading.

Then the width decides the rest:

- **From `md` up**, with no scrolling: "Making your night out simpler" fades
  in word by word low on the photo, near its bottom edge (about 2.4 seconds
  from first word to last word solid), then rises
  to the photo's vertical centre, under Get Started. The first stretch of
  scrolling (about a third of a screen) fades the logo out and lifts "Split
  Bill" into its place; scrolling on lets the hero go.
- **On a phone** the sequence stops at beat 5. The first stretch of
  scrolling (about two fifths of a screen) fades the line in word by word
  under Get Started; the next
  fades the logo out and lifts "Split Bill" into its place; scrolling on lets
  the hero go.

The halves are decorative, and a narrow screen clips what they reach past
rather than scrolling sideways. **With reduced motion requested there is no
sequence and the hero does not hold the screen**: the resting landing —
photo, logo, heading with "Bill" in teal, Get Started, the line, and every
tagline word at full size — is what the visitor gets, with the halves never
shown, and the page scrolls normally. A browser that cannot tie an animation
to the scroll shows the line and the words rather than hiding them, and keeps
the logo.
- Missing session identity returns 401. An unknown current user returns 401.
  Unexpected failures return the standard generic 500. Errors use
  `{ error: { code, message } }`; raw errors are not returned.

### Landing steps

Below the landing's Get Started button, "How it works" teaches the app in
four numbered steps, each a title and a detail:

| # | Title | Detail |
|---|---|---|
| 1 | Scan Your Receipt | Using AI-powered receipt scanner |
| 2 | Invite Your Friends | Split with as many people as you want |
| 3 | Choose Your Items | Each person grabs what they ordered |
| 4 | Get Your Bill | Receive a personalized list with what you owe |

- From 768px wide there is one card. Clicking it slides it left to right
  across the screen to the next step's position and replaces its number and
  text. A row of dots under the track marks the current step and jumps to any
  step. The track is wider than the content column but never scrolls the page
  sideways. Each change is announced to screen readers.
- Below 768px the hero fills the first screen on its own, the tagline words
  follow it, and the steps are a stack the scroll takes the screen over for. Its track is five viewports tall, so the stack pins to the top of
  the window across four viewports of scrolling, one per step, and lets the
  page go after the fourth card has been read. The track is wider than the
  content column but never scrolls the page sideways.
- The pinned screen holds the "How it works" heading over the stack, on the
  page's own canvas. The four cards are the same box, in one place, the first
  on top and each one over the next.
- Scroll position is the only state the stack keeps: the step is which of the
  four viewports of the track the window is in. Tapping a card scrolls to the
  next step rather than setting it, so a tap and a scroll cannot disagree.
- As the takeover lands, the stack expands into the screen from its centre
  with the first card's number on it. Each card's instruction — its title and
  its detail — then arrives left to right behind a soft-edged mask, as if it
  were being written in, a moment after the card itself.
- Scrolling on, or tapping the card, tears the card away and exposes the card
  beneath. Each card tears its own way: the first down its centre, the second
  across its middle, the third down its centre and then across its middle. A
  cut parts the pieces it separates only once the cut before it has landed, and
  the pieces then spread away from the card's centre, turning as they fade. The
  torn edges are ragged, and both sides of a cut share one edge. The pieces are
  decorative; the card beneath carries the step.
- The stack runs once and stops. The first three cards read "Next step"; the
  fourth offers nothing, and the visitor scrolls on past the steps. The steps
  never advance on their own, and no card returns to step 1.
- Each step has its own color, `--color-person-1` to `--color-person-4` in
  step order, on its number and its dot. The current dot is also larger and
  outlined in `--color-ink`, so color is not the only cue.
- On a wide screen the last card reads "Start over" and returns to step 1; the
  rest read "Next step".
- The current card is the only one a reader or the keyboard reaches: the cards
  under the stack and a torn card's pieces are hidden and inert. The first
  three are buttons, so Enter and Space work as a tap does, and focus follows
  the page to the card a tap lands on. Each step is announced.
- With reduced motion requested the card, the scroll and the stack's arrival
  move without animation, and a card leaves without tearing.

## Examples

| Receipt | Section | Row |
|---|---|---|
| Draft, items not reviewed yet | In progress | Drill Sushi · $38.66 / *teal* Next: check items · Nov 16, 2026 / step bar 1 of 4 |
| Draft, picking open, 2 of 3 guests done | In progress | Chili's · $1,080.00 / *amber* Picks open · 2 of 3 done · Nov 14, 2026 / step bar 2 of 4 |
| Upload with nothing read yet | In progress | *Untitled receipt* · — / *teal* Next: check the scan · Nov 12, 2026 / step bar with nothing filled, flashing on segment 1 |
| Finalized, 2 bills unpaid totalling $48.20 | Waiting on payment | Taco Night · $96.40 / *amber* 2 still owe · $48.20 left · Nov 10, 2026 |
| Finalized, every bill settled | Settled (collapsed) | Corner Cafe · $16.00 / *muted* All paid · Nov 2, 2026 |
| Finalized, no bills | Settled (collapsed) | Lunch · $12.00 / *muted* Finalized · Oct 30, 2026 |
| Only settled receipts | Settled, open with a plain heading | — |
| No owned, non-deleted receipts | — | Empty state with New receipt action |
| Signed-out visitor opens `/` | — | Landing with a Get Started button, Sign in in the header; no error |

| Delete action | Result |
|---|---|
| Delete a draft, confirm | Row removed; "Deleted <name>" toast with Undo |
| Delete the last row in a section | Section disappears; Undo brings both back |
| Undo from the toast | Row back in place; its links work again |
| Delete, toast closes, reload | Receipt stays gone |
| Delete the last receipt | Empty state with New receipt action |
| Delete fails (network or 500) | Row returns; "Couldn't delete <name>. Try again." |
| Delete returns 404 (deleted elsewhere) | Row stays removed; no error |
| Click a card, then another | The first card's options slide away; the second's slide out |
| Cancel or Escape in the dialog | Nothing changes; focus back on the row's Delete |

## Verify

- Route tests cover owner scoping, deleted receipts, drafts, empty bill
  lists, participant counts, payer names, newest-first ordering, nullable
  metadata, decimal/ISO serialization, authentication and generic errors;
  `settled`, `unpaidCount` and `outstanding` for drafts, finalized receipts
  without bills, all-settled and partly-settled receipts (each settlement
  condition); `nextStep` for a draft at each step and null when finalized;
  `picks` null before picking, then open/done/total with the organizer
  excluded; and that restore returns the same fields.
- Format tests cover section grouping, newest-first within a section, every
  status row in the table above, whose-move colour for each kind of receipt,
  the step bar's fill, the summary line's every form and exact money sums, the muted untitled draft, the accessible
  name with and without a total, and the delete dialog's people count and warning for a draft, one participant,
  a finalized receipt with no one owing, one person owing and several owing.
- Component tests render `BillRow` from literal props: name, total, date and
  status appear untouched, the status takes each state's colour, and the step
  bar fills to `stepsDone`, flashes the segment at `stepsDone` (including when
  none and all but one are done) with a still fallback under reduced motion,
  and is absent when `stepsDone` is null.
- bill-list.test.ts renders every card closed with inert options and no Edit
  button, and one open card with its link and Delete outside the card's own
  button, with their accessible names; the link's label for each kind of
  receipt; hides empty sections, shows each heading's count and the
  Waiting on payment total, renders Settled collapsed with
  `aria-expanded="false"` (open, with a plain heading, when it is the only
  section) and shows
  the empty state when there are no receipts.
- home-page.test.ts renders the signed-out hero with the photo (decorative,
  high fetch priority), "Making your night out simpler" after
  Get Started with each word its own span, in order, and Scan, Share and Settle outside the hero, after it.
- Run `pnpm typecheck` and `pnpm build`.
- Every section can be seen locally: `pnpm db:seed:examples` (dev running,
  signed in once) adds Taco Night (waiting on payment, 2 still owe $48.20),
  Brunch Club (settled), Coffee Run (finalized, no bills) and Taco Stand (a
  draft, In progress) to the most
  recently created account, or to the account whose email is passed.
  Rerunning restores them.
- Drill (`pnpm dev`, signed in): delete a receipt, then Undo; it returns to
  its section and its pick link still opens. Delete it again without Undo and
  reload; it stays gone.
- Keyboard-only: Tab reaches each card and the Settled toggle, skipping closed
  options; Enter on a card opens it and Tab then reaches its link and its
  Delete separately; Enter on Delete opens the
  dialog, which keeps focus inside, Escape returns focus to that Delete, and
  the toast's Undo is reachable.
- Open `/` signed out: the hero photo is there at once, under the header,
  with a strip of canvas below it on the first screen; Get Started and the
  header's Sign in button show, not an error; it fits at 375px with no
  horizontal scroll. At 1280px, without scrolling, the line fades in word by
  word low on the photo and rises under Get Started; scrolling fades the logo,
  lifts "Split Bill" into its place, then the page moves on to Scan, Share,
  Settle. At 375px the first scroll fades the line in word by word, the next
  fades the logo and
  lifts the heading, then the page moves on. Scroll back up at both widths:
  the beats reverse. With reduced motion everything is in its resting place
  and the page scrolls straight through. At 1280px, clicking
  the card moves it right through steps 1 to 4 and back to 1, and a dot jumps
  to its step. Repeat by keyboard.
- At 375px: the logo screen stands alone, and scrolling takes the screen over
  with the steps. Card 1 expands in and its instruction writes itself left to
  right; scrolling on tears card 1 away down its centre, card 2 across its
  middle, and card 3 down its centre and then across its middle, each exposing
  the card beneath; tapping a card does the same. After card 4 the page scrolls
  on with no card reading "Start over". Scroll back up: the cards return in
  order. Repeat by keyboard (Enter on cards 1 to 3, then Page Down), and again
  with reduced motion requested — no tear, no write-in, and every step still
  reachable.
- Complete the phone pass in web.md at 375px for the heading, sections,
  rows (a long name truncates, the total doesn't wrap), an open card, dialog, toast
  and New receipt action.

## Constraints & decisions

- The summary is a home-screen projection; it does not replace or widen the
  existing receipt history or detail APIs. It is read-only and does not
  recalculate bill amounts or mutate receipt state.
- `settled`, `unpaidCount` and `outstanding` are nullable because a draft or a
  finalized receipt without bills has no settlement state; treating an empty
  bill list as settled would incorrectly show it as paid. They come from one
  pass over the bills, so they can't disagree.
- `nextStep` reuses the step rules rather than restating them, so the row and
  the receipt's landing page always agree. The cost is that the summary query
  also reads each draft's items and their shared allocations.
- Rows are grouped by the organizer's next action rather than listed by date
  alone, because the screen's job is to show what needs doing; Settled
  collapses because it is the section that grows without bound.
- The section is the status, so rows carry no status badge. Colour encodes
  whose move it is rather than the section, so a draft waiting on guests
  reads differently from one waiting on the organizer. Danger red stays
  reserved for errors: money owed to the organizer is a wait, not a failure.
- The summary line is a sentence, not a row of stat tiles, because it answers
  one question and the list below is the detail.
- Formatting remains in the screen so locale and presentation choices do not
  become part of the API contract.
- The list is a client leaf next to the page (`app/BillList.tsx`), not a
  domain component, because it fetches and owns state; `BillRow` stays a
  presentational layer-2 component (components.md).
- The landing steps render both layouts and CSS shows one, so the server
  markup is right at any width without measuring the screen.
- The hero's scroll beats run on CSS scroll timelines over a pinned (sticky)
  hero, not on script that listens to the scroll, so they cost nothing per
  frame and cannot drift from the scroll position; the visitor's scroll is
  never taken over, because a page that scrolls itself fights screen readers,
  reduced motion and the visitor's own intent.
- The photo ships as StockCake's own JPG (1024 × 1024, about 240 KB),
  untouched. Their SVG of it is a traced copy whose flat patches of colour
  read as blotches, and anything re-encoded from it kept them. One file
  serves every width, so on a screen wider than 1024px the browser scales it
  up; the scrim hides most of the softness. StockCake's licence
  (stockcake.com/info/license) allows commercial use.
- The phone stack is driven by scroll position rather than by a step it keeps
  of its own, because the two would drift: a tap that set the step would leave
  the page scrolled to another one. A tap scrolls, and the scroll decides.
- A torn card is drawn as one clipped copy of the whole card per piece — two
  for a single cut, four for two — so each piece keeps the card's own corners
  and the pieces tile it exactly at rest; the ragged profile of each cut is a
  fixed sample pattern, not a random one, so the server and the browser draw
  the same edges and the two sides of a cut match. Pieces exist only while a
  card is tearing.
- The tear is one animation per piece, driven from the component (as
  `HomeLink` shakes the logo's marks), because a card's cuts are one staged
  motion rather than a state change CSS can transition.
- `unpaidCount` and `outstanding` are summary fields rather than a fetch when
  the dialog opens, so the dialog is ready immediately and needs no loading
  state.
- Delete lives in each card's options rather than on every row or behind a
  page-wide Edit mode: rows stay clean at rest, and one click on the bill
  shows everything that can be done with it. The cost is a second click to
  open a receipt. Every section works the same way, so any bill can be deleted.
- Delete hides the row before the server answers because the toast is the
  undo path; waiting would make the row linger after the user confirmed.
- The toast is the only restore path. There is no deleted-receipts screen.

## Out of scope

- Filtering, search, pagination, bulk delete, a deleted-receipts screen,
  restore after the toast closes, and deleting from inside a receipt.
- Person avatars on rows.
- Marking bills paid from the list; bill settlement mutations are specified
  in [bill reads](list.md).
- Receipt creation and editing are specified in the receipt upload and edit
  specs.
