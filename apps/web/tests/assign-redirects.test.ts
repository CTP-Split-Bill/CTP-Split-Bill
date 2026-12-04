// The People and Picks routes became the Assign step (docs/specs/receipts/flow.md,
// "Routes"): both redirect permanently, so earlier links still land.
import { describe, expect, it, vi } from "vitest";

const permanentRedirect = vi.hoisted(() => vi.fn((to: string) => { throw new Error(`PERMANENT ${to}`); }));
vi.mock("next/navigation", () => ({ permanentRedirect, redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@project/auth", () => ({ currentUserId: vi.fn() }));

const { default: ParticipantsRedirect } = await import("../app/receipts/[id]/participants/page");
const { default: PicksRedirect } = await import("../app/receipts/[id]/picks/page");

describe("old step routes", () => {
  it.each([
    ["participants", ParticipantsRedirect],
    ["picks", PicksRedirect],
  ])("/receipts/[id]/%s redirects permanently to Assign", async (_segment, page) => {
    await expect(page({ params: Promise.resolve({ id: "r 1" }) })).rejects.toThrow("PERMANENT /receipts/r%201/assign");
  });
});
