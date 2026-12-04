import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { applyHandwriting, parseReceiptExtraction } from "../src/receipt-parsing";

const cases = [
  {
    file: "r1.txt", subtotal: "114.00", tax: "10.12", tip: "22.80", total: "146.92",
    items: [
      ["Jerk Chicken Quesadilla", "17.00"], ["Hibiscus Agua Fresca", "7.00"],
      ["Grilled Chicken Quesadilla", "17.00"], ["HH Margarita Classic", "10.00"],
      ["Steak Chimichurri Tacos", "24.00"], ["HH Margarita Classic", "10.00"],
      ["Miti Mix & Match Meal 2 PC", "23.00"], ["Mexican Coke, Bottle", "6.00"],
    ],
  },
  {
    file: "r2.txt", subtotal: "23.95", tax: "1.59", tip: null, total: "25.54",
    items: [["Hickory-Bbq Burger", "20.00"], ["Coke", "3.95"]],
  },
  {
    // The handwritten tip and total check out against the printed total.
    file: "r3.txt", subtotal: "233.00", tax: "24.15", tip: "64.29", total: "321.45",
    items: [
      ["Ribeye", "72.00"], ["Filet Mignon", "62.00"], ["Truffle Mac and Cheese", "12.00"],
      ["Caesar Salad", "12.00"], ["Espresso Martini", "15.00"], ["Old Fashioned", "14.00"],
      ["Chocolate Cake", "12.00"], ["Ice Cream", "8.00"], ["Bottle Panna", "26.00"],
    ],
  },
  {
    file: "r4.txt", subtotal: "103.75", tax: "11.43", tip: "16.60", total: "131.78",
    items: [
      ["HAND SCALLOPS", "5.25"], ["HAND SCALLOPS", "5.25"], ["HAND SCALLOPS", "5.25"],
      ["HAND SHRIMP", "5.25"], ["HAND SHRIMP", "5.25"], ["HAND YAMAIMO", "5.25"],
      ["HAND EEL", "5.25"], ["HAND EEL", "5.25"], ["HAND YTAIL", "5.75"],
      ["HAND YTAIL", "5.75"], ["6-Hand Roll w/Lobster", "28.00"], ["HAND UNI", "17.00"],
      ["HAND SCALLOPS", "5.25"],
    ],
  },
  {
    file: "r5.txt", subtotal: "16.76", tax: "1.43", tip: null, total: "18.19",
    items: [
      ["Crunchwrap Supreme", "4.99"], ["Fiesta Potatoes", "4.78"], ["No Sour Cream", "0.00"],
      ["Cheesy Rollup", "2.00"],
      ["Cinnamon Twists", "1.00"], ["Chzy Bean Rice Bur", "1.00"], ["Lg Blast Freeze", "2.99"],
      ["Hot Sauce", "0.00"],
    ],
  },
  {
    // The handwritten $300 tip and $1029 total don't check out against the
    // printed $729.58, so both are ignored. Names are kept as recorded.
    file: "r6.txt", subtotal: "674.00", tax: "55.58", tip: null, total: "729.58",
    items: [
      ["3 Mexican Martini", "39.00"], ["Cabra Borracha", "25.00"], ["Albonidigas", "13.00"],
      ["3 GLS - Alto Moncayo", "39.00"], ["Grilled Churrasco Steak", "35.00"],
      ["Filet Mignon", "65.00"], ["2 Chuleton de Buey", "90.00"],
      ["Seared Diver Scallops", "31.00"], ["Double Food.", "337.00"],
    ],
  },
] as const;

const nonItemLine = /suggested\s+tip|subtotal|sub\s*total|tax|fee|gratuity|tip|total|balance\s+due|cash|change|payment|visa|mastercard|amex|card/i;

describe("Issue #83 recorded vision responses", () => {
  const checkRecordedResponse = async (expected: (typeof cases)[number]) => {
    const raw = await readFile(new URL(`./fixtures/vision-results/${expected.file}`, import.meta.url), "utf8");
    const response: unknown = JSON.parse(raw);
    const parsed = parseReceiptExtraction(response);

    const actualItems = parsed.items.map(({ name, totalPrice }) => {
      const normalizedName = name.toLocaleLowerCase();
      // The receipt abbreviates this item as “Bur”; accept the model's “Burrito” expansion.
      const itemName = expected.file === "r5.txt" && normalizedName === "chzy bean rice burrito"
        ? "chzy bean rice bur"
        // The model omits the “GLS -” wine descriptor; accept that known name only.
        : expected.file === "r6.txt" && normalizedName === "alto moncayo"
          ? "gls - alto moncayo"
          : normalizedName;
      return [itemName, totalPrice];
    });
    const expectedItems = expected.items.map(([name, totalPrice]) => [name.toLocaleLowerCase(), totalPrice]);
    expect.soft(actualItems).toEqual(expectedItems);
    expect.soft(parsed.subtotal).toBe(expected.subtotal);
    expect.soft(parsed.tax).toBe(expected.tax);
    expect.soft(parsed.tip).toBe(expected.tip);
    expect.soft(parsed.total).toBe(expected.total);
    for (const item of parsed.items) expect.soft(item.name).not.toMatch(nonItemLine);
  };

  it.each(cases)("matches receipt items and exact monetary values for $file", checkRecordedResponse);
});

describe("handwriting (receipts/parse.md)", () => {
  const printed = {
    merchantName: null, address: null, purchasedAt: null,
    subtotal: "233.00", tax: "24.15", tip: null, total: "257.16",
    items: [{ name: "Ribeye", quantity: "1", unitPrice: null, totalPrice: "233.00" }],
  };

  it("uses a handwritten tip and total that check out against the printed total", () => {
    expect(applyHandwriting(printed, { tip: "64.29", total: "321.45" })).toMatchObject({ tip: "64.29", total: "321.45" });
  });

  it("adds a handwritten tip to a printed gratuity when the sum checks out", () => {
    expect(applyHandwriting({ ...printed, tip: "10.00", total: "267.16" }, { tip: "5.00", total: "272.16" }))
      .toMatchObject({ tip: "15.00", total: "272.16" });
  });

  it("ignores both when they are a cent off, when one is missing, or when the tip is zero", () => {
    for (const handwritten of [
      { tip: "64.29", total: "321.44" }, { tip: "300.00", total: "1029.00" },
      { tip: "64.29", total: null }, { tip: null, total: "321.45" }, { tip: "0.00", total: "257.16" },
    ]) {
      expect(applyHandwriting(printed, handwritten)).toEqual(printed);
    }
    expect(applyHandwriting({ ...printed, total: null }, { tip: "64.29", total: "321.45" })).toMatchObject({ tip: null, total: null });
  });

  it("reads the model's fields, ignoring unreadable handwriting instead of failing", () => {
    const parsed = (handwrittenTip: unknown, handwrittenTotal: unknown) =>
      parseReceiptExtraction({ ...printed, purchasedAt: null, handwrittenTip, handwrittenTotal });
    expect(parsed(64.29, "321.45")).toMatchObject({ tip: "64.29", total: "321.45" });
    expect(parsed("1,029", "abc")).toMatchObject({ tip: null, total: "257.16" });
    expect(parsed(undefined, undefined)).toMatchObject({ tip: null, total: "257.16" });
    expect(parsed("64.29", "321.45")).not.toHaveProperty("handwrittenTip");
  });
});
