// The home list (docs/specs/bills/list-screen.md): sections by what each
// receipt needs next, row status copy, and the options under each card.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReceiptSummary } from "@project/domain";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

const { BillList, Sections } = await import("../app/BillList");
const { deleteDialogCopy, listSummary, receiptName, receiptSection, receiptState, receiptStatus, rowLabel, sumMoney, toBillRowProps } =
  await import("../app/lib/format");

function summary(patch: Partial<ReceiptSummary> = {}): ReceiptSummary {
  return {
    id: "r 1", status: "DRAFT", merchantName: "Noodle Bar", title: null, total: "12.50",
    createdAt: "2026-11-02T00:00:00.000Z", payerName: null, participantCount: 2,
    settled: null, unpaidCount: null, outstanding: null, nextStep: "items", picks: null, ...patch,
  };
}

const finalized = (unpaidCount: number | null, outstanding: string | null = null) =>
  ({ status: "FINALIZED", nextStep: null, unpaidCount, outstanding, settled: unpaidCount === null ? null : unpaidCount === 0 }) as const;

function toItem(r: ReceiptSummary) {
  return {
    id: r.id, name: receiptName(r), section: receiptSection(r), row: toBillRowProps(r), dialog: deleteDialogCopy(r),
    outstanding: r.outstanding, unpaidCount: r.unpaidCount,
  };
}

function renderSections(receipts: ReceiptSummary[], openId: string | null) {
  const items = receipts.map(toItem);
  return renderToStaticMarkup(h(Sections, {
    sections: [{ key: "progress", items }], openId, onToggleCard() {}, settledOpen: true, onToggleSettled() {},
    settledId: "s", registerTrigger() {}, onDelete() {},
  }));
}

function render(receipts: ReceiptSummary[]) {
  return renderToStaticMarkup(h(BillList, {
    empty: h("p", null, "EMPTY"),
    items: receipts.map((r) => ({
      id: r.id, name: receiptName(r), section: receiptSection(r), row: toBillRowProps(r), dialog: deleteDialogCopy(r),
      outstanding: r.outstanding, unpaidCount: r.unpaidCount,
    })),
  }));
}

describe("BillList", () => {
  it("starts every card closed, its options inert, with no Edit button", () => {
    const html = render([summary(), summary({ id: "r 2", merchantName: "Taco Bar" })]);
    expect(html).not.toContain("Edit");
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(2);
    expect(html.match(/ inert=""/g)).toHaveLength(2);
  });

  it("opens only the chosen card, with Continue and Delete beside the card's button", () => {
    const html = renderSections([summary(), summary({ id: "r 2", merchantName: "Taco Bar" })], "r 1");
    const [first, second] = html.split("</li>");
    const [card] = first.match(/<button[^>]*aria-label="Noodle Bar, \$12\.50, Next: check items"[\s\S]*?<\/button>/)!;
    expect(card).toContain('aria-expanded="true"');
    // Buttons and links can't nest, and a button holds no block elements.
    expect(card).not.toMatch(/<(a|div|p)[ >]/);
    const controls = card.match(/aria-controls="([^"]+)"/)![1];
    const options = first.slice(first.indexOf(card) + card.length);
    expect(options).toContain(`id="${controls}"`);
    expect(options).not.toContain("inert");
    expect(options).toMatch(/<a[^>]*aria-label="Continue Noodle Bar"[^>]*href="\/receipts\/r%201"[^>]*>Continue<\/a>/);
    expect(options).toMatch(/<button[^>]*aria-label="Delete Noodle Bar"[^>]*>Delete<\/button>/);
    expect(second).toContain('aria-expanded="false"');
    expect(second).toContain('inert=""');
  });

  it.each([
    { name: "a draft", patch: {}, label: "Continue" },
    { name: "someone still owing", patch: finalized(1, "9.00"), label: "View Details" },
    { name: "all paid", patch: finalized(0, "0.00"), label: "View Details" },
  ])("offers $label for $name", ({ patch, label }) => {
    const html = render([summary(patch as Partial<ReceiptSummary>)]);
    expect(html.match(/>(Continue|View Details)<\/a>/g)).toEqual([`>${label}</a>`]);
  });

  it("groups receipts into sections in order and hides empty ones", () => {
    const html = render([
      summary({ id: "paid", merchantName: "Paid Place", ...finalized(0, "0.00") }),
      summary({ id: "draft", merchantName: "Draft Diner" }),
    ]);
    expect(html).toMatch(/>In progress <span[^>]*>1<\/span><\/h2>/);
    expect(html).not.toContain("Waiting on payment");
    expect(html.indexOf("In progress")).toBeLessThan(html.indexOf(">Settled <"));
  });

  it("collapses Settled behind a toggle when other sections exist", () => {
    const html = render([
      summary({ id: "paid", merchantName: "Paid Place", ...finalized(0, "0.00") }),
      summary({ id: "owed", merchantName: "Owed Grill", ...finalized(1, "9.00") }),
    ]);
    expect(html).toMatch(/<h2[^>]*><button[^>]*aria-expanded="false"[^>]*><svg[^>]*><path[^>]*><\/path><\/svg>Settled <span[^>]*>1<\/span><\/button>/);
    expect(html).toContain("$9.00 left");
    expect(html).toContain("Owed Grill");
    expect(html).not.toContain("Paid Place");
  });

  it("shows Settled open with a plain heading when it is the only section", () => {
    const html = render([summary({ id: "paid", merchantName: "Paid Place", ...finalized(0, "0.00") })]);
    expect(html).toMatch(/<h2[^>]*>Settled <span[^>]*>1<\/span><\/h2>/);
    expect(html).not.toMatch(/<h2[^>]*><button/);
    expect(html).toContain("Paid Place");
  });

  it("shows the empty state when there are no receipts", () => {
    expect(render([])).toBe("<p>EMPTY</p>");
  });
});

describe("receiptSection", () => {
  it.each([
    { name: "a draft", patch: {}, section: "progress" },
    { name: "someone still owing", patch: finalized(2, "48.20"), section: "owed" },
    { name: "all paid", patch: finalized(0, "0.00"), section: "settled" },
    { name: "no bills", patch: finalized(null), section: "settled" },
  ])("puts $name in $section", ({ patch, section }) => {
    expect(receiptSection(summary(patch as Partial<ReceiptSummary>))).toBe(section);
  });
});

describe("receiptStatus", () => {
  it.each([
    { patch: { nextStep: "scan" }, status: "Next: check the scan" },
    { patch: { nextStep: "items" }, status: "Next: check items" },
    { patch: { nextStep: "assign", participantCount: 1 }, status: "Next: add people" },
    { patch: { nextStep: "assign" }, status: "Next: assign items" },
    { patch: { nextStep: "assign", picks: { open: false, done: 0, total: 3 } }, status: "Next: assign items" },
    { patch: { nextStep: "assign", picks: { open: false, done: 2, total: 3 } }, status: "Next: assign items · 2 of 3 done" },
    { patch: { nextStep: "assign", picks: { open: true, done: 2, total: 3 } }, status: "Picks open · 2 of 3 done" },
    { patch: { nextStep: "finalize", picks: { open: true, done: 3, total: 3 } }, status: "Picks open · 3 of 3 done" },
    { patch: { nextStep: "finalize" }, status: "Next: finalize" },
    { patch: finalized(2, "48.20"), status: "2 still owe · $48.20 left" },
    { patch: finalized(1, "9.00"), status: "1 still owes · $9.00 left" },
    { patch: finalized(0, "0.00"), status: "All paid" },
    { patch: finalized(null), status: "Finalized" },
  ])("reads $status", ({ patch, status }) => {
    expect(receiptStatus(summary(patch as Partial<ReceiptSummary>))).toBe(status);
  });
});

describe("toBillRowProps and rowLabel", () => {
  it("formats money and date and marks only nameless, totalless drafts untitled", () => {
    expect(toBillRowProps(summary())).toEqual({
      name: "Noodle Bar", untitled: false, total: "$12.50", date: "Nov 2, 2026", status: "Next: check items",
      state: "your-move", stepsDone: 1,
    });
    expect(toBillRowProps(summary(finalized(0, "0.00"))).stepsDone).toBeNull();
    const blank = toBillRowProps(summary({ merchantName: null, total: null, nextStep: "scan" }));
    expect(blank).toMatchObject({ name: "Untitled receipt", untitled: true, total: "—" });
    expect(toBillRowProps(summary({ merchantName: null })).untitled).toBe(false);
  });

  it("leaves a missing total out of the accessible name", () => {
    const row = toBillRowProps(summary({ merchantName: null, total: null, nextStep: "scan" }));
    expect(rowLabel(row)).toBe("Untitled receipt, Next: check the scan");
  });

  it("reads the status separator as a comma", () => {
    const row = toBillRowProps(summary({ nextStep: "assign", picks: { open: true, done: 2, total: 3 } }));
    expect(rowLabel(row)).toBe("Noodle Bar, $12.50, Picks open, 2 of 3 done");
  });
});

describe("deleteDialogCopy", () => {
  it.each([
    { name: "a draft", patch: {}, copy: { people: "2 people", warning: null } },
    { name: "one participant", patch: { participantCount: 1 }, copy: { people: "1 person", warning: null } },
    { name: "a finalized receipt with no one owing", patch: finalized(0, "0.00"), copy: { people: "2 people", warning: null } },
    { name: "a finalized receipt without bills", patch: finalized(null), copy: { people: "2 people", warning: null } },
    { name: "one person owing", patch: finalized(1, "9.00"), copy: { people: "2 people", warning: "1 person still owes $9.00. Their links will stop working." } },
    { name: "several owing", patch: finalized(3, "48.20"), copy: { people: "2 people", warning: "3 people still owe $48.20. Their links will stop working." } },
  ])("words $name", ({ patch, copy }) => {
    expect(deleteDialogCopy(summary(patch as Partial<ReceiptSummary>))).toEqual(copy);
  });
});

describe("receiptState", () => {
  it.each([
    { name: "a draft at a step", patch: {}, state: "your-move" },
    { name: "a draft with picks open", patch: { picks: { open: true, done: 0, total: 2 } }, state: "waiting" },
    { name: "a draft with picks paused", patch: { picks: { open: false, done: 1, total: 2 } }, state: "your-move" },
    { name: "someone still owing", patch: finalized(1, "9.00"), state: "waiting" },
    { name: "all paid", patch: finalized(0, "0.00"), state: "done" },
    { name: "no bills", patch: finalized(null), state: "done" },
  ])("is $state for $name", ({ patch, state }) => {
    expect(receiptState(summary(patch as Partial<ReceiptSummary>))).toBe(state);
  });
});

describe("listSummary", () => {
  const owed = (outstanding: string, unpaidCount: number) => ({ section: "owed" as const, outstanding, unpaidCount });
  const draft = { section: "progress" as const, outstanding: null, unpaidCount: null };
  const settled = { section: "settled" as const, outstanding: "0.00", unpaidCount: 0 };

  it("adds money exactly and counts the people who owe", () => {
    expect(sumMoney(["0.10", "0.20", null])).toBe("0.30");
    expect(listSummary([owed("40.10", 1), owed("8.10", 2), draft])).toEqual({ amount: "$48.20", text: "from 3 people · 1 receipt to finish" });
  });

  it.each([
    { name: "one person owing, nothing to finish", list: [owed("9.00", 1), settled], summary: { amount: "$9.00", text: "from 1 person" } },
    { name: "only drafts", list: [draft, draft], summary: { amount: null, text: "2 receipts to finish" } },
    { name: "everything settled", list: [settled], summary: { amount: null, text: "Everyone has paid you back." } },
  ])("reads $name", ({ list, summary }) => {
    expect(listSummary(list)).toEqual(summary);
  });
});
