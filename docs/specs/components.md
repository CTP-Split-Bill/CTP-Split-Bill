---
type: infrastructure
---
# UI components — shadcn primitives under pure-presenter domain components

## Purpose

Every screen in `apps/web` draws from one set of components in two layers:
shadcn/ui primitives that own interaction and accessibility, and domain
components that present screen-ready data. This spec is the contract each
layer holds to — what it may import, which props it may take, and who owns
formatting. It is cross-cutting because a component that breaks it stops
being safely reusable: a presenter that fetches data or formats money pulls a
query plan or a currency decision into whatever screen renders it next.

## Where it lives

- `apps/web/app/components/ui/` — **layer 1**, shadcn primitives: `card.tsx`
  (`Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`,
  `CardContent`, `CardFooter`), `button.tsx` (`Button`, `buttonVariants`),
  `dropdown-menu.tsx` (`DropdownMenu` and its parts), `skeleton.tsx`
  (`Skeleton`), `alert.tsx` (`Alert`, `AlertTitle`, `AlertDescription`),
  `sonner.tsx` (`Toaster`), `badge.tsx` (`Badge`, `badgeVariants`),
  `table.tsx` (`Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`,
  `TableCell`), `checkbox.tsx` (`Checkbox`), and `toggle-group.tsx`
  (`ToggleGroup`, `ToggleGroupItem`).
- `apps/web/app/components/` (outside `ui/`) — **layer 2**, domain
  components: `BillRow.tsx`, `UserMenu.tsx`, `PersonAvatar.tsx`, `HomeLink.tsx`,
  `HowItWorks.tsx`, and the async-state blocks `LoadingState.tsx`,
  `EmptyState.tsx` and `ErrorState.tsx`.
- `apps/web/app/lib/cn.ts` — `cn()`, the `clsx` + `tailwind-merge` helper
  layer-1 files merge `className` through.
- `apps/web/components.json` — shadcn CLI config: `new-york` style,
  `rsc: true`, aliases `@/app/components/ui` and `@/app/lib/cn`.
- `apps/web/app/globals.css` — `@import "tailwindcss"`, the design tokens,
  and the shadcn alias block; the only stylesheet.
- `apps/web/app/layout.tsx` — the app shell every page renders inside: the
  header, its account slot and sign-out Server Action, and the toast host.
- `apps/web/app/error.tsx` — the root error boundary, drawn with
  `ErrorState`.
- `apps/web/tests/components.test.ts` — static-markup rendering checks.
- No component lives in `packages/` ([ADR-0016](../adr/0016-shadcn-ui-primitives.md)).

## Layer 1 — primitives (`components/ui/`)

1. **Generated, then owned.** Files come from
   `pnpm dlx shadcn@4.23.0 add <name>`, run in `apps/web`. The version is
   pinned so every teammate generates the same output; bumping it is a
   reviewed change to this spec. Once generated a file is our code — local
   edits are allowed, and re-running `add` over an edited file is reviewed as
   a diff.
2. **Only what a screen uses.** A primitive is added in the PR whose screen
   first needs it, with any package it pulls in named in that PR. No bulk
   install.
3. **shadcn conventions apply here and only here**: a `className` prop
   merged through `cn()`, `cva` variants (`<Button variant="outline">`), and
   `"use client"` where the underlying Radix primitive requires it.
4. **Primitives stay in `ui/`; nothing else does.** The directory decides
   which rules apply, so a primitive outside `ui/` or a domain component
   inside it is a defect.
5. **Never run `shadcn init`.** It rewrites `globals.css` with shadcn's own
   palette and a `.dark` class variant, both of which this contract rules
   out. `components.json` is maintained by hand.

## Layer 2 — domain components (`components/`, outside `ui/`)

1. **Props in, JSX out.** No Prisma, no `fetch`, no `currentUserId()`, and
   no import from `@project/domain`, `@project/db`, `@project/services`, or
   `@project/auth`. Imports are React, layer-1 primitives, sibling
   components, the logo image, and types. This is the rule a reviewer greps for.
2. **No client boundary without state.** A domain component carries
   `"use client"` only if it owns state, an effect, or an event handler
   itself. Rendering a client primitive does not make the parent a client
   component. Three do: `UserMenu` owns the handler that keeps the menu open
   while sign-out submits, `HomeLink` the one that shakes the logo's marks, and
   `HowItWorks` the step on show.
3. **No `className` or `variant` prop.** A domain component may pass
   `className` and `variant` *down* to primitives; it does not accept them
   *from* screens. The overridable surface ends at layer 1. A screen that
   wants no footer omits it by composition, not by a flag.
4. **Display-ready props only.** Money and dates cross the boundary as
   strings already formatted for the screen. `Decimal` is never narrowed to
   `number` on the way in — see [split-allocation](bills/split-allocation.md).
5. **Screen language, not column names.** `BillRow` takes `name`, `total`,
   `date`, `status` — the words on the page — not the columns of `Bill` and
   `Receipt`.
6. **Our token names.** Layer-2 code styles with our semantic utilities
   (`text-ink-muted`, `bg-surface`), not shadcn's aliases, and carries no
   `dark:` utilities.

## Rules that span both layers

- **Pages stay server components.** Client boundaries are leaves — a
  dialog, a picker, a form — never a whole `page.tsx`. Data is fetched on the
  server and passed down as display-ready props.
- **No file in either layer is named for a Next convention.** `page.tsx`,
  `route.ts`, `layout.tsx`, `loading.tsx`, and `error.tsx` are routable names
  inside `app/`; a component using one would become a URL.

## Design tokens

Tokens are declared once, in the `@theme` block in `globals.css`, and
generate the utilities components use. Nothing names a raw palette step such
as `neutral-200` or `blue-600`, so a theme change is an edit to `globals.css`
and nowhere else.

| Token | Utility | Means |
|---|---|---|
| `--color-canvas` | `bg-canvas` | page background behind cards |
| `--color-surface` | `bg-surface` | card and header background |
| `--color-line` | `border-line` | borders and slot dividers |
| `--color-ink` | `text-ink` | primary text |
| `--color-ink-muted` | `text-ink-muted` | labels and secondary text |
| `--color-brand` / `--color-brand-ink` | `text-brand`, `bg-brand` / `text-brand-ink` | links and primary actions, and text on them |
| `--color-danger` | `text-danger` | error text |
| `--color-warning` | `text-warning`, `bg-warning` | waiting on someone else (guests picking, people who still owe) |
| `--color-person-1` … `--color-person-6` / `--color-person-ink` | `bg-person-1` … `bg-person-6` / `text-person-ink` | avatar fills for people on a receipt, by roster position, and the initial on them; 1–4 also color the landing's steps (bills/list-screen.md); the same in both themes |
| `--color-brand-deep` / `--color-danger-deep` / `--color-brand-tint` / `--color-danger-tint`; `--color-brand-edge` / `--color-danger-edge` | — | the button split colors, and the right-hand edge of the touch border (see "The split" under Button); danger-tint is the bill card Delete's split |
| `--color-scrim` / `--color-on-photo` / `--color-brand-on-photo` | `bg-scrim` / `text-on-photo` / — | the darkening laid over a photo, and the white and bright teal that read on it (the landing hero, bills/list-screen.md); the same in both themes |
| `--radius-card` | `rounded-card` | card corner radius |
| `--font-sans` | `font-sans` | Satoshi, then the system UI font stack: body text, controls, amounts and toasts |
| `--font-heading` | `font-heading` | Clash Display, then the system UI font stack: headings, card titles and the app name |

Spacing, type scale, and shadow use Tailwind's defaults.

Motion a page reuses is a token too: an `--animate-*` entry in the same
`@theme` block, named for the move it makes and carrying its own duration,
easing and delay, with the keyframes beside it. Every element that wears one
also answers `motion-reduce`. The landing's entry sequence is the set of them
(bills/list-screen.md, "Entry sequence"). The landing hero's moves are the
exception: they belong to that one page and mostly run on the scroll, so they
are `landing-*` classes beside their keyframes, written at rest and set
moving only inside a `prefers-reduced-motion: no-preference` query.

### Fonts

Clash Display and Satoshi are declared as `@font-face` rules in `globals.css`
and downloaded by the browser from Fontshare's CDN.

- **The font files are never committed.** Their license (ITF Free Font
  License) allows use on the app's own pages but bars making the files
  available through a repository, and this one is public.
- **Fontshare is never required.** The rules use `font-display: swap`, so text
  renders in the system UI font stack until the fonts arrive, and stays in it
  offline or if Fontshare is down. The build needs no network for fonts.
- **No Fontshare stylesheet is loaded**, so a slow response cannot block
  rendering and no third-party CSS runs on pages with bearer-link URLs. A
  font request's referrer is at most the app's stylesheet, never the page URL.

A base-layer rule gives `h1`–`h6` and card titles the heading font, so pages
do not set it; other text that should read as a heading uses `font-heading`.

### Logo

`apps/web/app/logo.svg` is the one logo file: a receipt torn between two
people on a `brand` tile. The header, the signed-out landing and the browser
tab icon all use it. Beside the logo the app name is live text in the heading
font, with "Bill" in `text-brand`, so the image is decorative (`alt=""`).

- The file holds token values as hex, because an SVG loaded as an image cannot
  read CSS variables; a change to those tokens changes the file too. It keeps
  the light theme's colors in both themes.
- `logo.svg#plain` is the same drawing without its yellow marks, for the
  header, which draws them itself so they can move.
- It is imported, not served from `public/` or as an `icon.svg` route: imports
  are served under `/_next/static`, which middleware leaves open, so
  signed-out visitors and guests can load it.

### shadcn aliases

Generated primitives use shadcn's variable names. Each is declared in a
`:root` block as an alias of one of our tokens and exposed to Tailwind
through `@theme inline`, so our tokens remain the source of truth and
primitives are regenerated without hand edits.

| shadcn variable | Aliases |
|---|---|
| `--background` / `--foreground` | `--color-canvas` / `--color-ink` |
| `--card`, `--popover` | `--color-surface` |
| `--card-foreground`, `--popover-foreground` | `--color-ink` |
| `--primary` / `--primary-foreground` | `--color-brand` / `--color-brand-ink` |
| `--secondary`, `--muted`, `--accent` | `--color-canvas` |
| `--secondary-foreground`, `--accent-foreground` | `--color-ink` |
| `--muted-foreground` | `--color-ink-muted` |
| `--destructive` | `--color-danger` |
| `--border`, `--input` | `--color-line` |
| `--ring` | `--color-brand` |
| `--radius` | `--radius-card`; `rounded-sm`…`rounded-xl` are derived from it |

A base-layer rule applies `border-border` to every element, so a bare
`border` utility draws in `--color-line` rather than Tailwind's
`currentColor` default.

**Our brand color is `brand`, not `accent`.** shadcn's `accent` means a
quiet hover surface (ghost buttons, menu highlights). Both cannot own
`--color-accent` — the alias and the token would reference each other and
resolve to nothing — so the brand token is named `--color-brand` and
`accent` belongs to shadcn.

### Dark mode

Dark mode follows the operating system. The `prefers-color-scheme: dark`
block redefines our source tokens and the aliases follow. shadcn's `.dark`
class variant is not added, so any `dark:` utility in a generated file
resolves to the OS preference too.

## The shell

`layout.tsx` renders the shell around every page: a `canvas` background, a
`surface` header bar, a single `<main>` content column (`max-w-2xl`), and one
`Toaster`. Pages render inside that `<main>` and do not render their own
header, `<main>` or toast host. The body clips sideways overflow, so a
full-bleed band (`w-screen`, wider than the window wherever a scrollbar takes
room) never scrolls the page sideways.

- **The header** holds the logo and app name as a link to `/` on the left and the
  account slot on the right, at the edges of the window at every width rather
  than of the content column. Both are at least 44px tall, and the bar fits a
  375px viewport with no horizontal scroll.
- **The header logo's yellow marks** (`app/components/HomeLink.tsx`) are hidden at rest.
  Hovering or keyboard-focusing the home link springs them up into the
  position `logo.svg` gives them, and they drop away afterwards. Pressing the
  link, by pointer or Enter, rocks each mark twice on its own: its ends swing
  left and right while its center stays put. Touch shows them while pressed. The
  press never delays navigation. With reduced motion requested
  they appear and disappear without moving and do not shake.
- **The account slot** is its own Suspense boundary, so a page never waits
  on it; while it loads it shows a `Skeleton` the size of the menu trigger.
  - Guest `/p/` and `/g/` pages omit the slot, even with a session, as
    required by receipts/flow.md. Middleware replaces the internal guest-page
    and page-path request headers on every page request; the shell never
    trusts a browser's supplied value. No session/profile query runs for this
    slot on guest pages.
  - No session: the slot is a "Sign in" button linking to `/login`, opposite
    the home link, and no profile query runs. On `/login` itself the slot is
    empty, since that page is the sign-in card; the shell reads the stamped
    page path to tell the two apart.
  - A session: the slot reads the profile in-process with `currentUserId()`
    and `getCurrentUser()`, the same query as
    [`GET /api/me`](auth/profile.md), and renders `UserMenu` with the
    user's name.
  - The profile read fails (the user record is gone, the query errors):
    `UserMenu` renders with the name "Account", so sign-out stays
    reachable. The failure is logged on the server and the page renders
    normally.
  - The session itself can't be read: the slot is empty, since there is no
    known user to sign out, and the failure is logged.
- **Sign out** submits a Server Action that calls Auth.js `signOut()`,
  which revokes the database session, then redirects to `/`.
- **Toasts.** The `Toaster` follows the OS theme like every other token.
  Client leaves call `toast()` from `sonner` for the optimistic-rollback
  toasts that [web](web.md) requires.
- **The root error boundary** (`app/error.tsx`) catches a page that throws
  outside its own section boundaries. It renders `ErrorState` with generic
  copy and never the error's message; retry refetches the server data and
  resets the boundary.

### The bevel

Buttons with a surface (`default`, `destructive`, `outline`, `secondary`,
any size) and every card carry a slight bevel: a 1px lit line along the
inside of the top edge and a 2px shade along the inside of the bottom. A
card is `Card`, or any panel built from `rounded-card` with a border, so a
new panel gets it without opting in. `ghost` and `link` buttons have no
surface and no bevel. The button split's fill sits inside the bevel: on
`outline` and `secondary` buttons it is uncovered upward from just above
the bottom shade, never passing over it, and fills to the top edge; on `default` and
`destructive` it rises carrying the same edges. The hover line runs above
the bottom shade, so the bevel is unbroken across both halves. The bevel adds to a card's own shadow and to focus
rings rather than replacing them. In dark mode the lit line is fainter and
the shade deeper, since a bright edge glows on a dark surface.

## The primitives

**`Card`** is a non-interactive container: a `card`-colored panel with a
border, `rounded-xl` corners and vertical rhythm between its slots. It has no
semantics of its own — no `<article>`, no heading level, no `role`, no
`tabIndex`. **A card that must be clickable gets an `<a>` or `<button>` from
its caller, inside a slot**, so keyboard and screen-reader behavior come from
a real interactive element. Slot order is header → content → footer by
convention; `Card` renders `children` in the order given and review is the
only guard. `CardHeader` and `CardFooter` draw a divider only when given
`border-b` / `border-t`.

**`Button`** renders a `<button>` (or, with `asChild`, its single child via
Radix `Slot`). Variants: `default`, `destructive`, `outline`, `secondary`,
`ghost`, `link`; sizes `default`, `xs`, `sm`, `lg`, and the `icon*` sizes.
Labels are bold. It is a server-compatible component; the handler lives in its caller.

**The split.** Filled and outlined buttons (`default`, `destructive`,
`outline`, `secondary`, at the text sizes) wear a second color, their
*split color*, on top of the hover color they already change to. The split
divides the button on a diagonal, like `| / |`: with a mouse the right half
takes the split color, on touch the left half of the bottom border does. `ghost`, `link` and the `icon*` sizes keep only their
existing hover, since a split reads as noise on a 36px square or a bare
word.

- **With a mouse** (`hover: hover` and a fine pointer): at rest the button
  looks as it does today. On hover a solid line of the split color appears
  whole along the bottom of the left half, then slides along the bottom
  edge into the right half while that half fills upward with the same
  color to the diagonal, so the fill absorbs the line; the line never grows
  or shrinks on the way. The left half keeps the hover color. It takes
  about 400ms and runs backwards when the pointer leaves. Keyboard focus shows the same split as
  hover. Pressing darkens the right half and shades a 2px band along its
  top edge, so that side reads as pressed in, while the left half stays as
  it is; it springs back on release.
- **On touch** (`hover: none`): at rest the button has a 4px bottom border
  in two colors, split color under the left half and an edge color under
  the right (darker than the button in light mode, lighter in dark mode, so
  the two always differ), meeting on the same diagonal. On tap the right-side
  border rises through the button along the diagonal, splitting it into
  the two halves, with the same 2px pressed-in band along the right half's
  top; both return on release. The press never delays the tap's action.
- Split colors: a deeper teal for `default`, a deeper red for
  `destructive`, and a mint green for `outline` and `secondary` (pale in
  light mode, deep in dark mode). They are
  tokens (`--color-brand-deep`, `--color-danger-deep`, `--color-brand-tint`),
  checked for 4.5:1 contrast against the button's text in light and dark
  mode, since the text sits across both halves.
- A caller can give one button its own split by setting `--split` (the
  hover fill and the left of the touch border) and `--split-edge` (the
  right of the touch border and its tap fill) in its class. The bill
  card's Delete ([bills/list-screen](bills/list-screen.md)) uses
  `--color-danger-tint` for both, with plain danger on the left of its
  touch border so its two colors stay apart. `--split-press` replaces the
  darker press fill; Delete sets it to the same tint, so its press shows
  only the shadow band and the red label keeps 4.5:1. The tint is a pale
  red in light mode and a deep red in dark mode.
- The label is never split, moved or recolored; only the background and
  border behind it change. A disabled button shows no split and does not
  press.
- With reduced motion requested the split appears and disappears without
  the line drawing in, and the press darkens the right half without moving
  it.
- `asChild` buttons (links such as Get Started) get the same treatment.

**`DropdownMenu`** is Radix's menu: Enter, Space or ArrowDown on the trigger
opens it and focuses the first item, arrow keys move between items, and
Escape or a selection closes it and returns focus to the trigger. Content
renders in a portal, so it is absent from markup until opened.

**`Skeleton`** is a pulsing placeholder block. **`Alert`** is a bordered
panel with `role="alert"`; its `destructive` variant draws in `danger`.
**`Toaster`** is the Sonner host; its generated file is edited to take the
OS theme (`theme="system"`) instead of `next-themes`.

## The compositions

### `UserMenu`

`UserMenu` takes `name` (a display string) and `signOutAction` (a Server
Action).
Its trigger is a ghost `Button` showing `name`, truncated so a long name
never widens the header. The menu holds a label, "Signed in as" plus `name`,
then a separator, then a "Sign out" item that submits `signOutAction` from
a `<form>`. The trigger and every item are at least 44px tall. The keyboard
behavior is the primitive's. Its one handler keeps the menu open when "Sign
out" is selected: the menu's content unmounts on close, and a form removed
before the browser submits it is never sent.

### Async states

The building blocks for the async-honesty standard in [web](web.md). A
screen decides when each one shows; these decide what it looks like.

| Component | Props | Renders |
|---|---|---|
| `LoadingState` | `label`, `rows` (default 3) | a `role="status"` region announcing `label` to screen readers, with `rows` `Skeleton` bars; the Suspense fallback for a section |
| `EmptyState` | `title`, `message`, `actionLabel`, exactly one of `actionHref` or `onAction`, and an optional `actionId` so a caller can move focus to the action | the title and message, and one primary action drawn as a `Button`: a link to `actionHref`, or a button that calls `onAction`. There is no variant without an action |
| `ErrorState` | `title`, `message`, `onRetry` | a destructive `Alert` with the title, message and a "Try again" button that calls `onRetry` |

`ErrorState`, and `EmptyState` given `onAction`, take a handler, so their
callers are client components (error boundaries, client leaves). Neither
carries a `"use client"` of its own: each joins the client bundle through
its caller. `EmptyState` with `actionHref` stays usable from a server
component.

### `BillRow`

`BillRow` renders one receipt on the home list: `name` and `total` on the
first line, the total right-aligned with tabular figures and never wrapping,
the name truncated to one line; `status` then `date` on the second line in
small text, joined by "·", with a dot before the status. `state` colours the
dot and status (`brand`, `warning` or muted); the date stays muted. When
`stepsDone` is a number, a four-segment step bar below fills that many
segments in `brand` and flashes the next one slowly, as the step in hand; with
reduced motion requested that segment holds still at part strength instead. `untitled` renders the name in muted ink.

| Prop | Source | Caller's job |
|---|---|---|
| `name` | `Receipt.merchantName`, then `title` (both nullable) | supply the "Untitled receipt" fallback — the prop is `string` |
| `untitled` | no merchant, title or total | decide it from the summary |
| `total` | `Receipt.total`, a `Decimal` serialized as a string | format for display, "—" when null |
| `date` | `Receipt.createdAt`, an ISO string | format for display |
| `status` | next step, picks progress or settlement | word it (bills/list-screen.md) |
| `state` | whose move it is: `your-move`, `waiting` or `done` | decide it from the summary |
| `stepsDone` | a draft's `nextStep` position, 0–3 | null once finalized |

`BillRow` is not a link and has no controls: the home list wraps it in the
button that opens the bill's options, so it is built from spans. It does not decide which receipts exist
or who may see one. That scoping is [the bills list screen](bills/list-screen.md), and the loading,
empty, and error states around the list are the async-honesty standard in
[web](web.md) — owned by the screen, not by the row.

### `PersonAvatar`

`PersonAvatar` is a person's colored initial, drawn the same wherever people
appear (the Picks screen, the guest pick page, the finalize screen). It takes
`initial` and `color`, the person's 1-based roster position, which picks the
`--color-person-N` fill and wraps past the palette. The initial is
`--color-person-ink` on any fill.

| Prop | Default | Effect |
|---|---|---|
| `size` | `"sm"` | `sm` is 28px beside a name or on an item; `lg` is 48px in the Assign people bar |
| `label` | none | given, the avatar is `role="img"` with that accessible name and a tooltip; absent, it is `aria-hidden` because the name beside it is the label |
| `outlined` | false | a surface-colored ring, for avatars that overlap in a stack |

A screen decides the roster order and the initial; the avatar only draws them.

## Boundaries

| Inside this spec | Deliberately outside |
|---|---|
| Both layers' rules, and what each may import | Which screens render which component |
| That props are display-ready | The formatting helpers that make them so — they do not exist yet |
| The token set, the shadcn alias table, dark-mode behavior | Per-screen layout beyond the shell's content column |
| How primitives are added and owned | Each primitive's internal markup — that is the generated file |

The home screen maps summary results to `BillRow` through
`toBillRowProps` in `apps/web/app/lib/format.ts`; that mapping formats raw
money and date values before they reach the presenter.

## Verify

- `pnpm test`, `pnpm typecheck`, and `pnpm build` pass; `pnpm build` is what
  catches a component accidentally named for a Next route convention, since
  the route types are generated into `.next/types/`.
- Layer-2 rule 1 is a grep, and it is the drill:
  `grep -rE "@project/(domain|db|services|auth)|currentUserId|prisma" apps/web/app/components/ --exclude-dir=ui`
  returns nothing.
- Layer-2 rule 2: `grep -r "use client" apps/web/app/components/ --exclude-dir=ui`
  returns only `HomeLink.tsx`, `HowItWorks.tsx` and `UserMenu.tsx`.
- Layer-2 rules 3 and 6: `grep -rnE "className\??:|variant\??:|dark:" apps/web/app/components/ --exclude-dir=ui`
  returns nothing.
- Token rule: `grep -rE "(neutral|gray|slate|zinc|blue)-[0-9]" apps/web/app/`
  returns nothing.
- `apps/web/tests/components.test.ts` renders to static markup with literal
  props: `Card`'s slots appear in the order given (fails if `Card` stops
  rendering `children`), `Card` styles through the aliased tokens
  (`bg-card`, `text-card-foreground`), and `BillRow` renders its formatted
  display strings untouched. It also renders, from literal props:
  - `LoadingState`: a `role="status"` region with the label and exactly
    `rows` skeleton bars.
  - `EmptyState`: the title, message, and an action link with the given
    label and href, or, given `onAction`, a button with that label and no
    link.
  - `ErrorState`: a `role="alert"` region with the title, message and a
    "Try again" button.
  - `UserMenu`: a trigger showing the name, marked as opening a menu.
  - `app/error.tsx`, given an error with a message, never renders that
    message.
- Visual pass: `pnpm dev`, open `/` in light and dark OS themes — the header,
  canvas, receipt cards, badges and actions use the token colors in both.
  Headings and the app name render in Clash Display, everything else in
  Satoshi, and columns of amounts stay aligned. With `cdn.fontshare.com`
  blocked, every page renders in the system UI font stack.
- `apps/web/tests/shell.test.ts` renders the account slot with a mocked
  session: signed out it is a "Sign in" link to `/login` with no profile
  read, on `/login` and on a guest page it is empty, and with a session it is
  `UserMenu`. It also asserts middleware stamps the request's own path over a
  browser-supplied one.
- Phone pass ([web](web.md)) at 375px, signed in with a long display name:
  no horizontal scroll, the name truncates, and the trigger and "Sign out"
  are at least 44px tall and work by tap.
- Keyboard-only pass: Tab to the trigger, Enter opens the menu with focus on
  "Sign out", arrow keys move, Escape closes it with focus back on the
  trigger. Enter on "Sign out" signs out and lands on `/` with no menu.
- Signed-out pass: `/` shows the header with the logo and app name and no
  menu, and the browser tab shows the logo.
- Header logo pass: the yellow marks are absent at rest, spring up on hover
  and on keyboard focus, each rock in place on press, and end where `logo.svg` draws them.
- Button split pass, at 1280px with a mouse: hovering Get Started shows a
  solid line at the bottom left that slides into the right half and is
  absorbed as that half fills to the diagonal;
  pressing sinks only the right half. At 375px with touch emulation: the
  two-color bottom border shows at rest, and a tap splits the button and
  sinks the right half. A `ghost` icon button and a disabled button show
  neither. With reduced motion, the colors appear with no draw-in and nothing
  moves.

## Key ADRs

- [ADR-0016](../adr/0016-shadcn-ui-primitives.md) — shadcn/ui as the
  primitive layer under pure-presenter domain components; supersedes
  [ADR-0013](../adr/0013-presentational-components.md).
- [ADR-0009](../adr/0009-domain-web-only.md) — data access lives in
  `packages/domain`, which is what layer-2 rule 1 keeps out of here.
- [ADR-0001](../adr/0001-monorepo-turbo.md) — the apps-vs-packages split that a
  future `packages/ui` would invoke.
