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
  const items = extraction.items
    .filter((item) => cents(item.totalPrice) !== 0)
    .map((item) => {
      const quantity = Number(item.quantity);
      const lineTotal = cents(item.totalPrice);
      if (item.unitPrice !== null || !Number.isInteger(quantity) || quantity <= 1 || lineTotal === null || lineTotal % quantity !== 0) return item;
      return { ...item, unitPrice: (lineTotal / quantity / 100).toFixed(2) };
    });
  const normalized = Extraction.safeParse({ ...extraction, items });
  if (!normalized.success) throw new ApiError("INVALID_INPUT", "Photo has no usable receipt extraction; correct it manually", 400);
  return normalized.data;
}

export function parseReceiptExtraction(value: unknown): ReceiptExtraction {
  // Normalize common model representations here so every parser uses one
  // application boundary before the shared Extraction schema is applied.
  let input = value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const blankToNull = (entry: unknown) => typeof entry === "string" && entry.trim() === "" ? null : entry;
    const normalizeMoney = (entry: unknown) => {
      entry = blankToNull(entry);
      if (typeof entry === "number" && Number.isFinite(entry) && entry >= 0) {
        const text = String(entry);
        if (/^\d+(?:\.\d{1,2})?$/.test(text)) return entry.toFixed(2);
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
  }
  const parsed = Extraction.safeParse(input);
  if (!parsed.success) throw new ApiError("INVALID_INPUT", "Photo has no usable receipt extraction; correct it manually", 400);
  return normalizeReceiptExtraction(parsed.data);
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

// A price at the end of a line. Dot-matrix fonts print the decimal point as a
// tick that OCR reads as a comma, and OCR sometimes adds spaces around it, so
// "8.99", "$3,49" and "$8 ,99" all count. A comma must be followed by exactly
// two digits and the line's end, so "1,080" is never a decimal.
const PRICE = String.raw`\$?\s*(\d+)\s*[.,]\s*(\d{2})`;
const price = (whole: string, cents: string) => `${whole}.${cents}`;
const AMOUNT_LINE = new RegExp(`^(sub\\s*total|tax|tip|total)\\s*:?\\s*${PRICE}$`, "i");
const ITEM_LINE = new RegExp(`^(.+?)\\s+${PRICE}$`);
const EXPLICIT_ITEM = new RegExp(`^(\\d+(?:\\.\\d{1,3})?)\\s*[x×]\\s+(.+?)\\s+@\\s*${PRICE}$`, "i");
// "Store: 7361 | Register: 20" is a store number, not a merchant name.
const STORE_NUMBER = /^#?\d+(?:\s*[|,/-]?\s*(?:register|reg|terminal|term|lane|pos)\b.*)?$/i;

// Only explicit labels and line prices are extracted. Missing quantities and
// unit prices remain unknown, even when assuming one would balance the receipt.
export function extractReceiptText(text: unknown) {
  if (typeof text !== "string" || text.length > 100_000) {
    throw new ApiError("INVALID_INPUT", "Receipt extraction is invalid", 400);
  }
  const result: z.infer<typeof Extraction> = {
    merchantName: null, address: null, purchasedAt: null,
    subtotal: null, tax: null, tip: null, total: null, items: [],
  };
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/\s+/g, " ");
    const amount = line.match(AMOUNT_LINE);
    if (amount) {
      const key = amount[1].toLowerCase().replace(/\s/g, "") as "subtotal" | "tax" | "tip" | "total";
      result[key] = seen.has(key) ? null : price(amount[2], amount[3]);
      seen.add(key);
      continue;
    }
    const metadata = line.match(/^(merchant|store|address|date)\s*:\s*(.+)$/i);
    if (metadata) {
      const key = metadata[1].toLowerCase();
      if (key === "store" && STORE_NUMBER.test(metadata[2])) continue;
      const field = key === "merchant" || key === "store" ? "merchantName" : key === "date" ? "purchasedAt" : "address";
      const value = metadata[2];
      const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
      result[field] = seen.has(field) ? null : field === "purchasedAt"
        ? date && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date.toISOString() : null
        : value;
      seen.add(field);
      continue;
    }
    // Summary/payment lines and negative adjustments must not become food items.
if (/^(?:suggested\s+tip|sub\s*total|(?:state|total)\s+tax|tax|tip|total|cash|change|card|visa|mastercard|amex|payment|paid|balance|discount|refund|savings|service|gratuity|amount|thank|tel|phone|order|table|check|receipt|date)\b/i.test(line)) continue;
const item = line.match(/^(.+?)\s+\$?(\d+\.\d{2})$/);
    if (!item || !/[a-z]/i.test(item[1]) || /[-−]\s*\$?\s*$/.test(item[1])) continue;
    const explicit = item[1].match(EXPLICIT_ITEM);
    result.items.push({
      name: explicit ? explicit[2] : item[1], quantity: explicit ? explicit[1] : null,
      unitPrice: explicit ? price(explicit[3], explicit[4]) : null, totalPrice: price(item[2], item[3]),
    });
  }
  return parseReceiptExtraction(result);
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
        OR: [{ parseStatus: { not: "PARSING" } }, { updatedAt: { lt: new Date(Date.now() - 300_000) } }],
      },
      data: { parseStatus: "PARSING", parseError: null, revision: { increment: 1 } },
    });
    if (!started.count) {
      const receipt = await tx.receipt.findFirst({ where: scope, select: { status: true, picksOpenedAt: true } });
      if (!receipt) throw new ApiError("NOT_FOUND", "Receipt not found", 404);
      if (receipt.status === "DRAFT" && receipt.picksOpenedAt !== null) throw pickingOpen();
      throw new ApiError("CONFLICT", "Receipt has changed or cannot be parsed; reload before retrying", 409);
    }
    return tx.receipt.findFirstOrThrow({
      where: scope, select: { revision: true, imageBlobName: true, imageContentType: true },
    });
  });
}

export async function completeReceiptParsing(userId: string, receiptId: string, revision: number, input: unknown, source: "text" | "structured" = "text") {
  await requireReceiptUser(userId);
  const extracted = source === "text" ? extractReceiptText(input) : parseReceiptExtraction(input);
  const scope = receiptScope(userId, receiptId);
  return prisma.$transaction(async (tx) => {
    const completed = await tx.receipt.updateMany({
      where: { ...scope, status: "DRAFT", parseStatus: "PARSING", revision },
      data: {
        merchantName: extracted.merchantName, address: extracted.address,
        purchasedAt: extracted.purchasedAt, subtotal: extracted.subtotal,
        discount: null, tax: extracted.tax, tip: extracted.tip, total: extracted.total,
        extraction: source === "text" ? { text: input as string } : { structured: extracted }, parseStatus: "SUCCEEDED", parseError: null,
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
