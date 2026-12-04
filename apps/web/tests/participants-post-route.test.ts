// POST /api/receipts/:id/participants (docs/specs/receipts/participants.md,
// "Adding one person"; ADR-0021) against PGlite, with only auth and cache mocked.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@project/db";

const identity = vi.hoisted(() => ({ userId: "add-owner" }));
vi.mock("@project/auth", () => ({ currentUserId: async () => identity.userId }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const { POST } = await import("../app/api/receipts/[id]/participants/route");

// You (the organizer), then Sam, who has picked the ramen; picking can be open.
type Extra = {
  picksOpenedAt?: Date | null;
  status?: "DRAFT" | "FINALIZED";
  finalizedAt?: Date;
  parseStatus?: "SUCCEEDED" | "PARSING";
  subtotal?: string; tax?: string; tip?: string; total?: string;
};
async function draft(data: Extra = {}) {
  const r = await prisma.receipt.create({
    data: {
      ownerId: "add-owner", imageBlobName: "add.jpg", imageContentType: "image/jpeg", reviewedAt: new Date(0),
      splitMode: "ITEMIZED", ...data,
      participants: { create: [
        { displayName: "You", joinedAt: new Date(0) },
        { displayName: "Sam", joinedAt: new Date(1), picksSubmittedAt: new Date(2) },
      ] },
      items: { create: { lineNumber: 1, name: "Ramen", quantity: "1", unitPrice: "12.00", totalPrice: "12.00" } },
    },
    include: { participants: { orderBy: { joinedAt: "asc" } }, items: true },
  });
  const [me, sam] = r.participants;
  await prisma.receipt.update({ where: { id: r.id }, data: { organizerParticipantId: me!.id } });
  await prisma.receiptItem.update({ where: { id: r.items[0]!.id }, data: { assignedParticipantId: sam!.id } });
  return { ...r, me: me!, sam: sam! };
}

function post(receiptId: string, body: unknown) {
  return POST(
    new Request(`http://test/api/receipts/${receiptId}/participants`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: receiptId }) },
  );
}

const roster = (receiptId: string) =>
  prisma.participant.findMany({
    where: { receiptId },
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    select: { displayName: true, phone: true, email: true, picksSubmittedAt: true },
  });
const receiptRow = (id: string) =>
  prisma.receipt.findUniqueOrThrow({ where: { id }, select: { revision: true, reviewedAt: true, picksOpenedAt: true } });

beforeAll(async () => {
  await prisma.user.createMany({ data: [
    { id: "add-owner", name: "Owner", email: "add-owner@example.com" },
    { id: "add-other", name: "Other", email: "add-other@example.com" },
  ] });
});
beforeEach(() => {
  identity.userId = "add-owner";
});

describe("POST /api/receipts/:id/participants", () => {
  it("adds one person last while picking is open, advancing only the revision", async () => {
    const open = new Date(5);
    const r = await draft({ picksOpenedAt: open });
    const before = await receiptRow(r.id);
    const res = await post(r.id, { displayName: "  Priya ", phone: "(212) 555-0101", email: " Priya@Example.com " });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.participants.at(-1)).toMatchObject({ displayName: "Priya", phone: "+12125550101", email: "priya@example.com" });
    expect((await roster(r.id)).map((p) => p.displayName)).toEqual(["You", "Sam", "Priya"]);
    const after = await receiptRow(r.id);
    expect(after.revision).toBe(before.revision + 1);
    expect(after.reviewedAt).toEqual(before.reviewedAt);
    expect(after.picksOpenedAt).toEqual(open);
    // Sam keeps his pick and his done state.
    expect((await prisma.receiptItem.findFirstOrThrow({ where: { receiptId: r.id } })).assignedParticipantId).toBe(r.sam.id);
    expect((await roster(r.id))[1]!.picksSubmittedAt).not.toBeNull();
  });

  it("works while editing too", async () => {
    const r = await draft();
    expect((await post(r.id, { displayName: "Priya" })).status).toBe(201);
  });

  it("names a blank person by their place among the guests", async () => {
    const r = await draft();
    await post(r.id, {});
    await post(r.id, { displayName: "   " });
    expect((await roster(r.id)).map((p) => p.displayName)).toEqual(["You", "Sam", "Guest 2", "Guest 3"]);
  });

  it("goes last even when a roster save wrote display order ahead of now", async () => {
    const r = await draft();
    await prisma.participant.update({ where: { id: r.sam.id }, data: { joinedAt: new Date(Date.now() + 60_000) } });
    await post(r.id, { displayName: "Priya" });
    expect((await roster(r.id)).map((p) => p.displayName)).toEqual(["You", "Sam", "Priya"]);
  });

  it("rejects a bad phone or email with the API's messages and adds no one", async () => {
    const r = await draft();
    const phone = await post(r.id, { phone: "12" });
    expect(phone.status).toBe(400);
    expect(JSON.stringify(await phone.json())).toContain("Enter a valid phone number");
    const email = await post(r.id, { email: "maya@" });
    expect(email.status).toBe(400);
    expect(JSON.stringify(await email.json())).toContain("Enter a valid email address");
    expect((await post(r.id, "{")).status).toBe(400);
    expect(await roster(r.id)).toHaveLength(2);
  });

  it("refuses the 51st person", async () => {
    const r = await draft();
    await prisma.participant.createMany({
      data: Array.from({ length: 48 }, (_, i) => ({ receiptId: r.id, displayName: `P${i}`, joinedAt: new Date(10 + i) })),
    });
    const res = await post(r.id, { displayName: "One too many" });
    expect(res.status).toBe(409);
    expect((await res.json()).error.message).toBe("A receipt can have at most 50 people");
    expect(await roster(r.id)).toHaveLength(50);
  });

  it("refuses a finalized or parsing receipt", async () => {
    const finalized = await draft({
      status: "FINALIZED", finalizedAt: new Date(), subtotal: "12.00", tax: "0.00", tip: "0.00", total: "12.00",
    });
    expect((await post(finalized.id, { displayName: "Late" })).status).toBe(409);
    const parsing = await draft({ parseStatus: "PARSING" });
    expect((await post(parsing.id, { displayName: "Late" })).status).toBe(409);
    expect(await roster(finalized.id)).toHaveLength(2);
  });

  it("returns 404 for someone else's receipt and 401 without a user", async () => {
    const r = await draft();
    identity.userId = "add-other";
    expect((await post(r.id, { displayName: "Intruder" })).status).toBe(404);
    identity.userId = "";
    expect((await post(r.id, { displayName: "Nobody" })).status).toBe(401);
    expect(await roster(r.id)).toHaveLength(2);
  });
});
