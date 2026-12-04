import { describe, expect, it } from "vitest";
import { parseReceiptExtraction } from "../src/receipt-parsing";
import { receiptModelAnswers } from "./fixtures/receipt-model-answers";

describe("saved receipt extraction fixtures", () => {
  it.each(receiptModelAnswers)(
    "normalizes $name through the shared schema",
    ({ value, expected }) => {
      expect(parseReceiptExtraction(value)).toEqual(expected);
    }
  );

  it.each([
    { items: [{ name: "Soup", totalPrice: "" }] },
    { items: [{ name: "Soup", totalPrice: "12.345" }] },
    { items: [{ name: "Soup", totalPrice: 12.345 }] },
    { items: [{ name: "Soup", totalPrice: "12.00", quantity: "0" }] },
  ])("rejects malformed required item data: %j", (partial) => {
    expect(() =>
      parseReceiptExtraction({
        merchantName: null,
        address: null,
        purchasedAt: null,
        subtotal: null,
        tax: null,
        tip: null,
        total: null,
        ...partial,
      })
    ).toThrow(
      expect.objectContaining({
        code: "INVALID_INPUT",
        status: 400,
      })
    );
  });

  it("normalizes monetary numbers with floating-point noise", () => {
    const result = parseReceiptExtraction({
      merchantName: "Test Restaurant",
      address: null,
      purchasedAt: null,
      subtotal: 0.1 + 0.2,
      tax: 0,
      tip: null,
      total: 0.1 + 0.2,
      items: [
        {
          name: "Test Item",
          quantity: "1",
          unitPrice: 0.1 + 0.2,
          totalPrice: 0.1 + 0.2,
        },
      ],
    });

    expect(result.subtotal).toBe("0.30");
    expect(result.total).toBe("0.30");
    expect(result.items[0].unitPrice).toBe("0.30");
    expect(result.items[0].totalPrice).toBe("0.30");
  });
});