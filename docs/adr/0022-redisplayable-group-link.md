# ADR-0022: The group link is stored encrypted so the organizer can show it again

## Status

Proposed; amends one rule of [ADR-0017](0017-group-pick-link.md) (the raw
group token is returned once and never stored). Personal links
([ADR-0015](0015-guest-pick-links.md)) stay hash-only.

## Context

The Assign step (ADR-0021) shows the group link as a QR code and a share
action beside the board, for as long as the receipt is a draft. ADR-0017
stores only the group token's hash, so the URL exists only in the response
that issued it. After a reload the screen could show the QR code again only
by rotating the token, and rotating breaks the link for everyone who has it
but hasn't claimed a name yet: the people the QR code is for.

ADR-0017 rejected storing personal tokens because a leaked database would
yield a working link for every guest. The group token is weaker than a
personal one: it lists names and claims an unclaimed one, and never
authorizes picks for a name already claimed.

## Decision

- Alongside `receipts.group_token_hash`, store the raw token encrypted in a
  new nullable column, `receipts.group_token_ciphertext`, added by an
  append-only migration.
- Encryption is AES-256-GCM through Node's `crypto`, with a fresh 12-byte IV
  per token. The stored value is `v1.` followed by base64url of IV,
  ciphertext and tag. The receipt id is the additional authenticated data,
  so a ciphertext copied to another receipt fails to decrypt.
- The key is derived with HKDF-SHA256 from `AUTH_SECRET`, with the info
  string `split-bill/group-link/v1`. No new secret or setting is added, so
  `pnpm dev` and tests work as they do now.
- Lookup is unchanged: anonymous routes hash the presented token and match
  the hash. The ciphertext is read only by an owner-scoped route.
- Issuing or rotating writes both columns; revoking clears both, in one
  update.
- `GET /api/receipts/[id]/group-link` (owner only) returns
  `{ url: string | null }`. It is null when there is no link, when the link
  predates this column, or when the ciphertext no longer decrypts. The
  screen then offers to make a new link.
- Receipt detail keeps `hasGroupLink` and never carries the URL, so the
  5-second polling read never repeats a credential.

## Consequences

- A database read plus `AUTH_SECRET` yields each receipt's group link. With
  it, someone can claim names nobody has claimed yet. They can't pick as
  anyone who has already claimed, and the organizer can rotate the link.
- Rotating `AUTH_SECRET` signs everyone out and also makes stored group
  links unreadable. Those links keep working for guests through the hash;
  the organizer sees "Make a new link" in place of the QR code.
- Personal links remain shown once, as ADR-0015 and ADR-0017 decided.

## Alternatives rejected

- **Rotate on every visit**: breaks the link already sent to the group
  chat for everyone who hasn't claimed.
- **Store the raw token**: a database read alone would yield every group
  link, with no key to rotate.
- **A separate `GROUP_LINK_KEY` setting**: keeps the two secrets
  independent, but adds configuration to every environment for a value
  whose loss only means making a new link. It can replace the derived key
  later behind the `v1.` prefix.
