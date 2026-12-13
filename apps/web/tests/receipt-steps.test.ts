// Receipt step model (docs/specs/receipts/flow.md, "Steps"): every row of the
// step table, each split mode's coverage rule, and invalidation after the
// items are replaced. Pure; no database.
import { describe, expect, it } from "vitest";
import {
  type StepReceipt,
  furthestAvailableStep,
  landingStep,
  receiptSteps,
} from "@project/domain/steps";

const ORG = "org";
const item = (assignedParticipantId: string | null = null, shared: string[] = []) => ({
  assignedParticipantId,
  sharedAllocations: shared.map((participantId) => ({ participantId })),
});

function receipt(overrides: Partial<StepReceipt> = {}): StepReceipt {
  return {
    status: "DRAFT",
    parseStatus: "SUCCEEDED",
    splitMode: "EVEN",
    reviewedAt: new Date("2026-11-01T00:00:00Z"),
    organizerParticipantId: ORG,
    participants: [{ id: ORG }, { id: "maya" }],
    items: [item(), item()],
    ...overrides,
  };
}

function states(r: StepReceipt) {
  return Object.fromEntries(receiptSteps(r).map((s) => [s.key, s.state]));
}

describe("step table", () => {
  it("scan in progress: only Scan is available", () => {
    for (const parseStatus of ["NOT_STARTED", "PARSING"]) {
      expect(states(receipt({ parseStatus, reviewedAt: null }))).toEqual({
        scan: "current", items: "locked", assign: "locked", finalize: "locked",
      });
    }
  });

  it("scan succeeded, not reviewed: Scan done, Items current", () => {
    expect(states(receipt({ reviewedAt: null }))).toEqual({
      scan: "done", items: "current", assign: "locked", finalize: "locked",
    });
  });

  it("scan failed, not reviewed: Scan stays current and Items opens for entering by hand", () => {
    expect(states(receipt({ parseStatus: "FAILED", reviewedAt: null }))).toEqual({
      scan: "current", items: "current", assign: "locked", finalize: "locked",
    });
  });

  it("typed in by hand (MANUAL), not reviewed: Scan done, lands on Items", () => {
    const r = receipt({ parseStatus: "MANUAL", reviewedAt: null, items: [] });
    expect(states(r)).toEqual({ scan: "done", items: "current", assign: "locked", finalize: "locked" });
    expect(landingStep(receiptSteps(r))).toBe("items");
  });

  it("MANUAL, items reviewed with someone else on the roster: Assign done like a scanned receipt", () => {
    expect(states(receipt({ parseStatus: "MANUAL" }))).toEqual({
      scan: "done", items: "done", assign: "done", finalize: "current",
    });
  });

  it("scan failed, items reviewed: Scan and Items done", () => {
    const s = states(receipt({ parseStatus: "FAILED", participants: [{ id: ORG }] }));
    expect(s.scan).toBe("done");
    expect(s.items).toBe("done");
  });

  it("reviewed with only the organizer: Assign current, Finalize locked asking for someone", () => {
    const steps = receiptSteps(receipt({ participants: [{ id: ORG }] }));
    expect(steps.map((s) => s.state)).toEqual(["done", "done", "current", "locked"]);
    expect(steps[3].lockedReason).toBe("Add someone besides you");
  });

  it("EVEN with only the organizer is still not done: nobody to split with", () => {
    expect(states(receipt({ splitMode: "EVEN", participants: [{ id: ORG }] })).assign).toBe("current");
  });

  it("someone added but an item unassigned: Finalize asks for every item", () => {
    const steps = receiptSteps(receipt({ splitMode: "ITEMIZED", items: [item("maya"), item()] }));
    expect(steps[3].lockedReason).toBe("Assign every item");
  });

  it("a receipt with no organizer row counts every participant", () => {
    expect(states(receipt({ organizerParticipantId: null, participants: [{ id: "maya" }] })).assign).toBe("done");
  });

  it("gives each locked step its reason", () => {
    expect(receiptSteps(receipt({ parseStatus: "PARSING", reviewedAt: null })).map((s) => s.lockedReason)).toEqual([
      null, "Wait for the scan to finish", "Review the items first", "Assign every item",
    ]);
  });

  it("finalized: every step is done", () => {
    expect(Object.values(states(receipt({ status: "FINALIZED", splitMode: "ITEMIZED" })))).toEqual(
      ["done", "done", "done", "done"],
    );
  });
});

describe("assign coverage by split mode", () => {
  it("EVEN needs no assignments", () => {
    const s = states(receipt());
    expect(s.assign).toBe("done");
    expect(s.finalize).toBe("current");
  });

  it("ITEMIZED needs an assignee on every item", () => {
    expect(states(receipt({ splitMode: "ITEMIZED", items: [item("maya"), item()] })).assign).toBe("current");
    expect(states(receipt({ splitMode: "ITEMIZED", items: [item("maya"), item("maya")] })).assign).toBe("done");
  });

  it("SHARED_ITEMS needs an assignee or at least two sharers per item", () => {
    const mode = { splitMode: "SHARED_ITEMS" };
    expect(states(receipt({ ...mode, items: [item("maya"), item(null, ["maya"])] })).assign).toBe("current");
    expect(states(receipt({ ...mode, items: [item("maya"), item(null, ["maya", ORG])] })).assign).toBe("done");
  });

  it("an unknown split mode never counts as covered", () => {
    expect(states(receipt({ splitMode: "OTHER" })).assign).toBe("current");
  });
});

describe("invalidation", () => {
  it("replacing items (reviewedAt cleared) shows Items, Assign and Finalize as not done", () => {
    const before = states(receipt());
    expect([before.items, before.assign]).toEqual(["done", "done"]);
    expect(states(receipt({ reviewedAt: null }))).toEqual({
      scan: "done", items: "current", assign: "locked", finalize: "locked",
    });
  });
});

describe("redirect targets", () => {
  it("a locked step goes to the furthest available one", () => {
    expect(furthestAvailableStep(receiptSteps(receipt({ parseStatus: "PARSING", reviewedAt: null })))).toBe("scan");
    expect(furthestAvailableStep(receiptSteps(receipt({ reviewedAt: null })))).toBe("items");
    expect(furthestAvailableStep(receiptSteps(receipt({ participants: [{ id: ORG }] })))).toBe("assign");
  });

  it("/receipts/[id] lands on the first step still to do, or Finalize", () => {
    expect(landingStep(receiptSteps(receipt({ parseStatus: "FAILED", reviewedAt: null })))).toBe("scan");
    expect(landingStep(receiptSteps(receipt({ reviewedAt: null })))).toBe("items");
    expect(landingStep(receiptSteps(receipt()))).toBe("finalize");
    expect(landingStep(receiptSteps(receipt({ status: "FINALIZED" })))).toBe("finalize");
  });
});
