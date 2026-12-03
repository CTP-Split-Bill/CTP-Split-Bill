# ADR-0020: The organizer can add people while picking is open, and People joins Picks

## Status

Proposed; amends one rule of [ADR-0017](0017-group-pick-link.md) (adding a
participant is no longer a structural write) and one of
[ADR-0018](0018-organizer-row-polling-and-receipt-steps.md) (the receipt
has four steps, not five). The rest of both stands.

## Context

The organizer builds the roster on People, then moves to Picks to watch
guests pick. In practice the roster is rarely final when picking opens:
someone arrives late, or the organizer forgot a name. ADR-0017 treats every
roster change as structural, so adding one person means pausing picking,
going back a step, saving the roster, returning and reopening. Every guest
who is mid-pick hits "The organizer is making changes".

The two screens also show the same people twice: People as a list with link
actions, Picks as an avatar bar. With the group link (ADR-0017), the share
action that matters most belongs next to the board, where the organizer
watches claims and picks arrive.

## Decision

### Adding is not structural

- A new owner route, `POST /api/receipts/[id]/participants`, appends one
  participant. It takes no expectedRevision and works in both ADR-0017
  modes, Editing and Picking open.
- It only adds. It never renames, reorders or removes anyone, and touches no
  item, pick, assignment, done state or reviewedAt, so it cannot undo a
  guest's picks or an owner's fix. That is the property ADR-0017's lockout
  protects, and an append keeps it.
- It runs under the receipt row lock and advances the revision, so polling
  screens see the new person on their next read.
- Renaming, changing contact details, reordering and removing stay
  structural: the roster PUT, with expectedRevision, while Editing only.

### One step for people and picks

- The People and Picks steps become one step, labeled **Assign**, at
  `/receipts/[id]/assign`; its step key is `assign`. A draft has four
  steps: Scan, Items, Assign, Finalize.
- Assign is available once the items are reviewed, and done when there is
  at least one participant besides the organizer and every item is covered
  for the split mode.
- The old People and Picks routes redirect permanently to Assign.

## Consequences

- An owner Save on the board can now go stale because of the owner's own
  add, since the add advances the revision. The board handles this on the
  client: an add whose response revision is exactly one past the draft's
  moves the draft onto it; anything else means another change landed, and
  the board asks for a reload as for any 409.
- The add can't take expectedRevision while picking is open, because guest
  picks advance the revision constantly and every add would be rejected.
- A guest page shows a newly added person on its next read. Guests' own
  picks are unaffected.
- The bill list's step bar and every "of 5" become "of 4"; `nextStep`'s
  `participants` and `picks` become `assign`.

## Alternatives rejected

- **Keep the lockout** and disable adding while picking is open: no backend
  change, but the commonest roster change mid-meal costs every guest a
  pause.
- **Allow the full roster PUT while picking is open**: a rename or removal
  under a guest who is picking can strand their picks or relabel who had
  what, which is the race ADR-0017 exists to prevent.
- **Let guests add themselves from the group link**: anyone holding the
  link could pad the roster; the organizer stays the only one who decides
  who is splitting.
