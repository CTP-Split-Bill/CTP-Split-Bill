import { describe, expect, it } from "vitest";
import { extractReceiptText, parseReceiptExtraction } from "../src/receipt-parsing";
import { receiptModelAnswers } from "./fixtures/receipt-model-answers";

describe("saved receipt extraction fixtures", () => {
  it.each(receiptModelAnswers)("normalizes $name through the shared schema", ({ value, expected }) => {
    expect(parseReceiptExtraction(value)).toEqual(expected);
  });

  it("keeps subtotal, tax, suggested-tip, and payment lines out of OCR items", () => {
    const parsed = extractReceiptText([
      "Merchant: Cafe", "Soup 12.00", "Subtotal 12.00", "State Tax 0.96",
      "Suggested Tip 18% 2.16", "Visa 12.96", "Total 12.96",
    ].join("\n"));
    expect(parsed.items.map((item) => item.name)).toEqual(["Soup"]);
  });

  it.each([
    { items: [{ name: "Soup", totalPrice: "" }] },
    { items: [{ name: "Soup", totalPrice: "12.345" }] },
    { items: [{ name: "Soup", totalPrice: "12.00", quantity: "0" }] },
  ])("rejects malformed required item data: %j", (partial) => {
    expect(() => parseReceiptExtraction({
      merchantName: null, address: null, purchasedAt: null,
      subtotal: null, tax: null, tip: null, total: null,
      ...partial,
    })).toThrow(expect.objectContaining({ code: "INVALID_INPUT", status: 400 }));
  });
});
