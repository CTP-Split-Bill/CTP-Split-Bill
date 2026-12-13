import { z } from "zod";
import { prisma } from "@project/db";
import { ApiError } from "./errors";
import { presentReceipt, receiptDetail, ExpectedRevision } from "./receipt";
import { pickingOpen, receiptScope, requireReceiptUser } from "./receipt-access";

// Starting and finishing an attempt each consume a PostgreSQL integer revision.
export const ParseReceipt = ExpectedRevision.extend({
  expectedRevision: z.number().int().positive().max(2147483645),
});
const money = z.string().regex(/^\d{1,10}\.\d{2}$/);
const quantity = z.string().regex(/^\d{1,7}(?:\.\d{1,3})?$/).refine((v) => /[1-9]/.test(v));
export const Extraction = z.object({
  merchantName: z.string().trim().min(1).max(200).nullable(),
  address: z.string().trim().min(1).max(500).nullable(),
  purchasedAt: z.string().datetime().nullable(),
  subtotal: money.nullable(), tax: money.nullable(), tip: money.nullable(), total: money.nullable(),
  items: z.array(z.object({
    name: z.string().trim().min(1).max(200), quantity: quantity.nullable(),
    unitPrice: money.nullable(), totalPrice: money,
  })).min(1).max(500),
});
export type ReceiptExtraction = z.infer<typeof Extraction>;

function cents(value: string | null): number | null {
  if (value === null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

// Model cleanup operates only after the shared schema has validated the data.
export function normalizeReceiptExtraction(extraction: ReceiptExtraction): ReceiptExtraction {
  const normalized = Extraction.safeParse(extraction);
  if (!normalized.success) throw new ApiError("INVALID_INPUT", "Photo has no usable receipt extraction; correct it manually", 400);
  return normalized.data;
}

// A handwritten tip and total are used only when they check out: the printed
// total plus the handwritten tip is exactly the handwritten total. Otherwise
// both are ignored (receipts/parse.md, "Handwriting").
export function applyHandwriting(
  extraction: ReceiptExtraction,
  handwritten: { tip: string | null; total: string | null },
): ReceiptExtraction {
  const printedTotal = cents(extraction.total);
  const tip = cents(handwritten.tip);
  const total = cents(handwritten.total);
  if (printedTotal === null || tip === null || total === null || tip === 0) return extraction;
  if (printedTotal + tip !== total) return extraction;
  const printedTip = cents(extraction.tip) ?? 0;
  return { ...extraction, tip: ((printedTip + tip) / 100).toFixed(2), total: handwritten.total };
}

// An unreadable handwritten amount is treated as absent, never as a failure.
const handwrittenMoney = money.nullable().catch(null);

export function parseReceiptExtraction(value: unknown): ReceiptExtraction {
  // Normalize common model representations here so the parser uses only one
  // application boundary before the shared Extraction schema is applied.
  let input = value;
  let handwritten: { tip: string | null; total: string | null } = { tip: null, total: null };
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const blankToNull = (entry: unknown) => typeof entry === "string" && entry.trim() === "" ? null : entry;
    const normalizeMoney = (entry: unknown) => {
      entry = blankToNull(entry);
    if (typeof entry === "number" && Number.isFinite(entry) && entry >= 0) {
    const rounded = entry.toFixed(2);
    if (Math.abs(entry - Number(rounded)) < 1e-9) {
        return rounded;
    }
}
      if (typeof entry === "string") {
        const trimmed = entry.trim();
        if (/^\d+$/.test(trimmed)) return `${trimmed}.00`;
        if (/^\d+\.\d$/.test(trimmed)) return `${trimmed}0`;
        return trimmed;
      }
      return entry;
    };
    const normalizeNullableText = (entry: unknown) => blankToNull(typeof entry === "string" ? entry.trim() : entry);
    const normalizeQuantity = (entry: unknown) => {
      entry = blankToNull(entry);
      return typeof entry === "number" && Number.isFinite(entry) ? String(entry) : typeof entry === "string" ? entry.trim() : entry;
    };
    const normalizeDate = (entry: unknown) => {
      if (typeof entry !== "string") return entry;
      const dateText = entry.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return dateText;
      const date = new Date(`${dateText}T00:00:00.000Z`);
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === dateText ? date.toISOString() : dateText;
    };
    const normalized: Record<string, unknown> = {
      ...record,
      merchantName: normalizeNullableText(record.merchantName),
      address: normalizeNullableText(record.address),
      purchasedAt: normalizeDate(blankToNull(record.purchasedAt)),
      subtotal: normalizeMoney(record.subtotal),
      tax: normalizeMoney(record.tax),
      tip: normalizeMoney(record.tip),
      total: normalizeMoney(record.total),
    };
    if (Array.isArray(record.items)) {
      normalized.items = record.items.map((raw) => {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
        const item = raw as Record<string, unknown>;
        return {
          ...item,
          name: typeof item.name === "string" ? item.name.trim() : item.name,
          quantity: normalizeQuantity(item.quantity),
          unitPrice: normalizeMoney(item.unitPrice),
          totalPrice: normalizeMoney(item.totalPrice),
        };
      });
    }
    input = normalized;
    handwritten = {
      tip: handwrittenMoney.parse(normalizeMoney(record.handwrittenTip ?? null)),
      total: handwrittenMoney.parse(normalizeMoney(record.handwrittenTotal ?? null)),
    };
  }
  const parsed = Extraction.safeParse(input);
  if (!parsed.success) throw new ApiError("INVALID_INPUT", "Photo has no usable receipt extraction; correct it manually", 400);
  return applyHandwriting(normalizeReceiptExtraction(parsed.data), handwritten);
}

export function checkReceiptTotals(extraction: Pick<ReceiptExtraction, "subtotal" | "tax" | "tip" | "total">) {
  const subtotal = cents(extraction.subtotal);
  const tax = cents(extraction.tax);
  const tip = cents(extraction.tip ?? "0.00");
  const total = cents(extraction.total);
  if (subtotal === null || tax === null || tip === null || total === null) return { valid: null, message: "Cannot verify: one or more totals are missing." };
  const calculated = subtotal + tax + tip;
  return { valid: calculated === total, calculatedTotal: (calculated / 100).toFixed(2), printedTotal: extraction.total, difference: ((total - calculated) / 100).toFixed(2) };
}


export async function startReceiptParsing(userId: string, receiptId: string, expectedRevision: number) {
  await requireReceiptUser(userId);
  if (!ParseReceipt.safeParse({ expectedRevision }).success) {
    throw new ApiError("INVALID_INPUT", "Invalid parsing revision", 400);
  }
  const scope = receiptScope(userId, receiptId);
  return prisma.$transaction(async (tx) => {
    const started = await tx.receipt.updateMany({
      where: {
        ...scope, status: "DRAFT", revision: expectedRevision, picksOpenedAt: null,
        imageBlobName: { not: null }, imageContentType: { not: null },
        OR: [{ parseStatus: { not: "PARSING" } }, { updatedAt: { lt: new Date(Date.now() - 300_000) } }],
      },
      data: { parseStatus: "PARSING", parseError: null, revision: { increment: 1 } },
    });
    if (!started.count) {
      const receipt = await tx.receipt.findFirst({ where: scope, select: { status: true, picksOpenedAt: true, imageBlobName: true } });
      if (!receipt) throw new ApiError("NOT_FOUND", "Receipt not found", 404);
      if (receipt.imageBlobName === null) throw new ApiError("CONFLICT", "This receipt has no photo to read", 409);
      if (receipt.status === "DRAFT" && receipt.picksOpenedAt !== null) throw pickingOpen();
      throw new ApiError("CONFLICT", "Receipt has changed or cannot be parsed; reload before retrying", 409);
    }
    const attempt = await tx.receipt.findFirstOrThrow({
      where: scope, select: { revision: true, imageBlobName: true, imageContentType: true },
    });
    // The update above only matched a receipt with a photo.
    return { revision: attempt.revision, imageBlobName: attempt.imageBlobName!, imageContentType: attempt.imageContentType! };
  });
}

export async function completeReceiptParsing(userId: string, receiptId: string, revision: number, input: unknown) {
  await requireReceiptUser(userId);
  const extracted = parseReceiptExtraction(input);
  const scope = receiptScope(userId, receiptId);
  return prisma.$transaction(async (tx) => {
    const completed = await tx.receipt.updateMany({
      where: { ...scope, status: "DRAFT", parseStatus: "PARSING", revision },
      data: {
        merchantName: extracted.merchantName, address: extracted.address,
        purchasedAt: extracted.purchasedAt, subtotal: extracted.subtotal,
        discount: null, tax: extracted.tax, tip: extracted.tip, total: extracted.total,
        extraction:{ structured: extracted }, parseStatus: "SUCCEEDED", parseError: null,
        reviewedAt: null, revision: { increment: 1 },
      },
    });
    if (!completed.count) throw new ApiError("CONFLICT", "Parsing attempt has been superseded; reload the receipt", 409);
    await tx.sharedItemAllocation.deleteMany({ where: { receiptId, item: { receipt: scope } } });
    await tx.receiptItem.deleteMany({ where: { receiptId, receipt: scope } });
    // Picks went with the old items, so nobody is done picking any more.
    await tx.participant.updateMany({ where: { receiptId }, data: { picksSubmittedAt: null } });
    await tx.receiptItem.createMany({
      data: extracted.items.map((item, index) => ({ ...item, receiptId, lineNumber: index + 1, isVerified: false })),
    });
    return presentReceipt(await tx.receipt.findFirstOrThrow({ where: scope, select: receiptDetail }));
  });
}

export async function failReceiptParsing(userId: string, receiptId: string, revision: number) {
  await requireReceiptUser(userId);
  return prisma.receipt.updateMany({
    where: { ...receiptScope(userId, receiptId), status: "DRAFT", parseStatus: "PARSING", revision },
    data: { parseStatus: "FAILED", parseError: "Receipt parsing failed; retry or correct manually", revision: { increment: 1 } },
  });
}
