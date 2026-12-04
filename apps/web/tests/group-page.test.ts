// Group claim page (docs/specs/receipts/group-page.md): static renders of the
// roster, the confirmation, the Continue offer, the finalized summary and the
// invalid-link page; the claim store; and what each claim answer means.
// No DOM, no database.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getGroup: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@project/domain", async (original) => ({
  ...(await original<typeof import("@project/domain")>()),
  getGroup: mocks.getGroup,
}));

const { ApiError } = await import("@project/domain");
const { GroupContent } = await import("../app/g/[token]/GroupContent");
const { ConfirmClaim, ContinueAs, NameRow, TakenNotice } = await import("../app/g/[token]/ClaimPicker");
const { claimOutcome, toGroupRoster } = await import("../app/g/[token]/group-view");
const store = await import("../app/g/[token]/claim-store");
// The app's AlertDialogContent portals, which renders nothing on the server.
const { AlertDialog: AlertDialogPrimitive } = await import("radix-ui");

type Projection = Parameters<typeof toGroupRoster>[0];
const draft = (overrides: Partial<Projection> = {}): Projection => ({
  status: "DRAFT",
  merchantName: "Noodle Bar",
  purchasedAt: "2026-01-01T00:00:00.000Z",
  pickingOpen: true,
  participants: [
    { id: "maya", displayName: "Maya", claimed: true },
    { id: "sam", displayName: "Sam", claimed: false },
  ],
  ...overrides,
});
const page = async () => renderToStaticMarkup(await GroupContent({ token: "tok" }));

beforeEach(() => {
  mocks.getGroup.mockReset();
});

describe("roster", () => {
  it("asks who you are at the merchant, with the date, falling back without a merchant", () => {
    expect(toGroupRoster(draft())).toMatchObject({ heading: "Who are you at Noodle Bar?", date: "Jan 1, 2026" });
    expect(toGroupRoster(draft({ merchantName: "  ", purchasedAt: null }))).toMatchObject({ heading: "Who are you?", date: null });
  });

  it("colors each guest one past their place, matching the organizer's board", () => {
    expect(toGroupRoster(draft()).people.map((p) => [p.initial, p.color])).toEqual([["M", 2], ["S", 3]]);
  });

  it("renders every name: a taken one as plain text, an open one as a button", async () => {
    mocks.getGroup.mockResolvedValue(draft());
    const html = await page();
    expect(html).toContain("Who are you at Noodle Bar?");
    expect(html).toMatch(/<div[^>]*>.*Maya.*Taken.*<\/div>/);
    expect(html).not.toContain('id="name-maya"');
    expect(html).toMatch(/<button id="name-sam" type="button"[^>]*>.*Sam/);
    expect(html).toContain("Check again");
    expect(html).toContain("Not on the list? Ask the organizer to add you.");
  });

  it("says so when there are no names yet", async () => {
    mocks.getGroup.mockResolvedValue(draft({ participants: [] }));
    expect(await page()).toContain("No names here yet.");
  });

  it("disables open names while a claim is in flight", () => {
    const [, sam] = toGroupRoster(draft()).people;
    const html = renderToStaticMarkup(h(NameRow, { person: sam!, disabled: true, onPick: () => {} }));
    expect(html).toMatch(/<button[^>]*disabled=""/);
  });
});

describe("states", () => {
  it("shows the invalid-link page for an unknown, rotated or revoked token", async () => {
    mocks.getGroup.mockRejectedValue(new ApiError("NOT_FOUND", "Link not found", 404));
    const html = await page();
    expect(html).toContain("This link isn&#x27;t valid");
    expect(html).not.toContain("Check again");
  });

  it("shows the retry state, never the error, when loading fails", async () => {
    mocks.getGroup.mockRejectedValue(new Error("db down: hash abc123"));
    const html = await page();
    expect(html).toContain("Couldn&#x27;t load this receipt");
    expect(html).not.toContain("abc123");
  });

  it("shows the finalized summary with everyone's amounts and no names to claim", async () => {
    mocks.getGroup.mockResolvedValue({
      status: "FINALIZED", merchantName: "Noodle Bar", currency: "USD", purchasedAt: null, paidBy: "Maya",
      items: [{ id: "i1", lineNumber: 1, name: "Soup", quantity: "1", totalPrice: "12.00", pickedBy: ["Maya"] }],
      participants: [
        { id: "maya", displayName: "Maya", amountOwed: "6.00", settled: true },
        { id: "sam", displayName: "Sam", amountOwed: "6.00", settled: false },
      ],
    });
    const html = await page();
    expect(html).toContain("$6.00");
    expect(html).not.toContain("Who are you");
    expect(html).not.toContain("Check again");
  });
});

describe("confirmation", () => {
  const confirm = (props: Partial<Parameters<typeof ConfirmClaim>[0]> = {}) =>
    renderToStaticMarkup(
      h(AlertDialogPrimitive.Root, { open: true },
        h(AlertDialogPrimitive.Content, null,
          h(ConfirmClaim, { name: "Sam", claiming: false, networkError: false, onConfirm() {}, ...props }))),
    );

  it("asks before claiming, with Back and Yes", () => {
    const html = confirm();
    expect(html).toContain("Are you Sam?");
    expect(html).toContain(">Back<");
    expect(html).toContain("Yes, that&#x27;s me");
  });

  it("disables both buttons while joining", () => {
    const html = confirm({ claiming: true });
    expect(html).toContain("Joining…");
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  it("keeps the dialog open after a network error, offering Try again", () => {
    const html = confirm({ networkError: true });
    expect(html).toMatch(/role="alert"[^>]*>Couldn&#x27;t reach the server/);
    expect(html).toContain("Try again");
  });

  it("explains a name someone else just took", () => {
    const html = renderToStaticMarkup(h(TakenNotice, { name: "Sam" }));
    expect(html).toContain('role="alert"');
    expect(html).toContain("Someone already picked Sam.");
  });

  it("offers Continue as the saved name, linking to their own page", () => {
    const html = renderToStaticMarkup(h(ContinueAs, { url: "http://x/p/abc", name: "Maya" }));
    expect(html).toMatch(/<a[^>]*href="http:\/\/x\/p\/abc"[^>]*>Continue as Maya<\/a>/);
  });
});

describe("claim answers", () => {
  it("reads 200 as claimed, 404 as invalid, 409 by its message, and anything else as retry", () => {
    expect(claimOutcome(200, { url: "http://x/p/a" })).toEqual({ kind: "claimed", url: "http://x/p/a" });
    expect(claimOutcome(200, {})).toEqual({ kind: "retry" });
    expect(claimOutcome(404, null)).toEqual({ kind: "invalid" });
    expect(claimOutcome(409, { error: { code: "CONFLICT", message: "Receipt is finalized" } })).toEqual({ kind: "finalized" });
    expect(claimOutcome(409, { error: { code: "CONFLICT", message: "Someone already picked this name" } })).toEqual({ kind: "taken" });
    expect(claimOutcome(409, null)).toEqual({ kind: "taken" });
    expect(claimOutcome(500, null)).toEqual({ kind: "retry" });
    expect(claimOutcome(429, null)).toEqual({ kind: "retry" });
  });
});

describe("claim store", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  };
  const roster = [{ id: "maya", claimed: true }, { id: "sam", claimed: false }];

  it("saves and reads a claim per group token", () => {
    const s = memory();
    store.saveClaim(s, "g1", { participantId: "maya", url: "http://x/p/a" });
    expect(store.readClaim(s, "g1")).toEqual({ participantId: "maya", url: "http://x/p/a" });
    expect(store.readClaim(s, "g2")).toBeNull();
    store.forgetClaim(s, "g1");
    expect(store.readClaim(s, "g1")).toBeNull();
  });

  it("ignores a damaged value and survives storage that refuses", () => {
    const s = memory();
    s.data.set("split-bill:group:g1", "{not json");
    expect(store.readClaim(s, "g1")).toBeNull();
    s.data.set("split-bill:group:g1", JSON.stringify({ participantId: 3 }));
    expect(store.readClaim(s, "g1")).toBeNull();
    const refusing = { setItem() { throw new Error("quota"); }, getItem() { throw new Error("denied"); } };
    expect(() => store.saveClaim(refusing, "g1", { participantId: "maya", url: "u" })).not.toThrow();
    expect(store.readClaim(refusing, "g1")).toBeNull();
  });

  it("offers a saved claim only while that person is on the roster and still claimed", () => {
    const claim = { participantId: "maya", url: "u" };
    expect(store.usableClaim(claim, roster)).toEqual(claim);
    expect(store.usableClaim({ ...claim, participantId: "sam" }, roster)).toBeNull(); // released
    expect(store.usableClaim({ ...claim, participantId: "gone" }, roster)).toBeNull(); // removed
    expect(store.usableClaim(null, roster)).toBeNull();
  });
});
