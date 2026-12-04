// The draft group projection as the claim page shows it. Pure.
// Spec: docs/specs/receipts/group-page.md, "Choosing a name".
import { PERSON_COLORS, initialOf } from "../../receipts/[id]/assign/picks-form";

export type GroupProjection = {
  status: string;
  merchantName: string | null;
  purchasedAt: string | Date | null;
  pickingOpen: boolean;
  participants: { id: string; displayName: string; claimed: boolean }[];
};

export type GroupPerson = { id: string; name: string; claimed: boolean; initial: string; color: number };

export type GroupRoster = {
  heading: string;
  date: string | null;
  people: GroupPerson[];
};

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function toGroupRoster(data: GroupProjection): GroupRoster {
  const merchant = data.merchantName?.trim();
  return {
    heading: merchant ? `Who are you at ${merchant}?` : "Who are you?",
    date: data.purchasedAt === null ? null : DATE.format(new Date(data.purchasedAt)),
    // The organizer is first on their own board, so a guest's color is one
    // past their place in this roster, matching the board.
    people: data.participants.map((p, index) => ({
      id: p.id,
      name: p.displayName,
      claimed: p.claimed,
      initial: initialOf(p.displayName),
      color: ((index + 1) % PERSON_COLORS) + 1,
    })),
  };
}

// What a claim answer means for the page (group-page.md, "Choosing a name").
export type ClaimOutcome =
  | { kind: "claimed"; url: string }
  | { kind: "invalid" }
  | { kind: "finalized" }
  | { kind: "taken" }
  | { kind: "retry" };

export function claimOutcome(status: number, body: unknown): ClaimOutcome {
  const b = (body ?? {}) as { url?: unknown; error?: { message?: unknown } };
  if (status >= 200 && status < 300 && typeof b.url === "string") return { kind: "claimed", url: b.url };
  if (status === 404) return { kind: "invalid" };
  if (status === 409) return b.error?.message === "Receipt is finalized" ? { kind: "finalized" } : { kind: "taken" };
  return { kind: "retry" };
}
