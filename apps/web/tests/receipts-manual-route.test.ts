// Photoless drafts (receipts/manual-entry.md): the JSON path of POST /api/receipts,
// and the parse and image routes refusing a receipt with no photo. Real routes
// and domain against PGlite; storage, auth and cache are mocked.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@project/db";

const identity = vi.hoisted(() => ({ userId: "manual-owner" }));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
const storage = vi.hoisted(() => ({
  MAX_ATTACHMENT_BYTES: 5 * 1024 * 1024,
  storageAvailable: vi.fn(),
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
  downloadAttachment: vi.fn(),
  parseReceiptWithVision: vi.fn(),
}));
vi.mock("@project/auth", () => ({ currentUserId: async () => identity.userId }));
vi.mock("@project/services", () => storage);
vi.mock("next/cache", () => cache);

const { POST } = await import("../app/api/receipts/route");
const { POST: parse } = await import("../app/api/receipts/[id]/parse/route");
const { GET: image } = await import("../app/api/receipts/[id]/image/route");

const json = (body: string, contentType = "application/json") =>
  new Request("http://test/api/receipts", { method: "POST", headers: { "Content-Type": contentType }, body });

const countReceipts = () => prisma.receipt.count({ where: { ownerId: "manual-owner" } });
let before = 0;

beforeAll(async () => {
  await prisma.user.create({ data: { id: "manual-owner", name: "Owner", email: "manual-owner@example.com" } });
});

beforeEach(async () => {
  identity.userId = "manual-owner";
  cache.revalidatePath.mockReset();
  for (const fn of [storage.storageAvailable, storage.uploadAttachment, storage.deleteAttachment,
    storage.downloadAttachment, storage.parseReceiptWithVision]) fn.mockReset();
  before = await countReceipts();
});

function expectNoStorage() {
  for (const fn of [storage.storageAvailable, storage.uploadAttachment, storage.downloadAttachment,
    storage.parseReceiptWithVision]) expect(fn).not.toHaveBeenCalled();
}

async function createManual() {
  const response = await POST(json("{}"));
  expect(response.status).toBe(201);
  return response.json();
}

describe("POST /api/receipts with JSON {}", () => {
  it("creates a MANUAL draft with no photo, the organizer row, and no storage call", async () => {
    const response = await POST(json("{}", "application/json; charset=utf-8"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body).toMatchObject({
      ownerId: "manual-owner", status: "DRAFT", parseStatus: "MANUAL", splitMode: "EVEN",
      revision: 1, currency: "USD", picksOpenedAt: null, reviewedAt: null, items: [],
      participants: [{ displayName: "Owner" }],
    });
    expect(body.organizerParticipantId).toBe(body.participants[0].id);
    expect(response.headers.get("Location")).toBe(`/api/receipts/${body.id}`);
    expect(cache.revalidatePath).toHaveBeenCalledWith("/api/receipts");
    expectNoStorage();

    const row = await prisma.receipt.findUniqueOrThrow({ where: { id: body.id } });
    expect(row.imageBlobName).toBeNull();
    expect(row.imageContentType).toBeNull();
    expect(row.parseStatus).toBe("MANUAL");
  });

  it.each([
    ["an extra key", '{"ownerId":"someone-else"}'],
    ["an array", "[]"],
    ["null", "null"],
    ["invalid JSON", "{"],
    ["an empty body", ""],
  ])("rejects %s with 400 and writes nothing", async (_label, body) => {
    const response = await POST(json(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "INVALID_INPUT", message: expect.any(String) } });
    expect(await countReceipts()).toBe(before);
    expect(cache.revalidatePath).not.toHaveBeenCalled();
    expectNoStorage();
  });

  it.each(["", "manual-unknown"])("rejects identity %j with 401 before reading the body", async (userId) => {
    identity.userId = userId;
    const req = json("{}");
    const read = vi.spyOn(req, "json");
    const response = await POST(req);
    expect(response.status).toBe(401);
    expect(read).not.toHaveBeenCalled();
    expect(await countReceipts()).toBe(before);
  });

  it("keeps a photo-or-nothing pair in the database", async () => {
    const { id } = await createManual();
    await expect(prisma.receipt.update({ where: { id }, data: { imageBlobName: "x/photo.png" } }))
      .rejects.toThrow();
  });
});

describe("routes that need a photo", () => {
  it("refuses to parse a MANUAL receipt with 409 and changes nothing", async () => {
    const receipt = await createManual();
    const response = await parse(
      new Request("http://test/parse", { method: "POST", body: JSON.stringify({ expectedRevision: receipt.revision }) }),
      { params: Promise.resolve({ id: receipt.id }) },
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: { code: "CONFLICT", message: "This receipt has no photo to read" } });
    const row = await prisma.receipt.findUniqueOrThrow({ where: { id: receipt.id } });
    expect(row.revision).toBe(receipt.revision);
    expect(row.parseStatus).toBe("MANUAL");
    expectNoStorage();
  });

  it("returns 404 for a MANUAL receipt's photo without contacting storage", async () => {
    const { id } = await createManual();
    const response = await image(new Request("http://test/image"), { params: Promise.resolve({ id }) });
    expect(response.status).toBe(404);
    expect(storage.downloadAttachment).not.toHaveBeenCalled();
  });
});
