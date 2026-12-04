// The personal link a group link handed this browser, so reopening the group
// link offers "Continue as Maya" (receipts/group-page.md, "Coming back").
// Keyed by group token so two receipts on one phone don't collide. The server
// never reads this back. Pure apart from the Storage it is given.
export type SavedClaim = { participantId: string; url: string };

const KEY_PREFIX = "split-bill:group:";

export function readClaim(storage: Pick<Storage, "getItem">, groupToken: string): SavedClaim | null {
  try {
    const raw = storage.getItem(KEY_PREFIX + groupToken);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<SavedClaim>;
    return typeof value.participantId === "string" && typeof value.url === "string"
      ? { participantId: value.participantId, url: value.url }
      : null;
  } catch {
    return null;
  }
}

export function saveClaim(storage: Pick<Storage, "setItem">, groupToken: string, claim: SavedClaim): void {
  try {
    storage.setItem(KEY_PREFIX + groupToken, JSON.stringify(claim));
  } catch {
    // Private browsing can refuse storage; the claim itself still worked.
  }
}

export function forgetClaim(storage: Pick<Storage, "removeItem">, groupToken: string): void {
  try {
    storage.removeItem(KEY_PREFIX + groupToken);
  } catch {
    // Nothing to forget.
  }
}

// A saved claim is only offered while that person is still on the roster and
// still claimed; otherwise their link was released or they were removed.
export function usableClaim(
  claim: SavedClaim | null,
  roster: { id: string; claimed: boolean }[],
): SavedClaim | null {
  if (!claim) return null;
  return roster.some((p) => p.id === claim.participantId && p.claimed) ? claim : null;
}
