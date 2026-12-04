// Synthetic saved model answers for parser regression tests. These are not
// claimed to be the six real-image outputs from issue #83.
export const receiptModelAnswers = [
  {
    name: "restaurant item lines with a service fee and suggested tips",
    value: {
      merchantName: "Harbor Kitchen", address: "10 Main Street", purchasedAt: "2026-11-18",
      subtotal: 42, tax: 3.36, tip: 8.4, total: 53.76, discount: "",
      items: [
        { name: "Roast Chicken", quantity: 2, unitPrice: 18, totalPrice: 36 },
        { name: "Iced Tea", quantity: "1", unitPrice: "6.00", totalPrice: "6.00" },
      ],
    },
    expected: {
      merchantName: "Harbor Kitchen", address: "10 Main Street", purchasedAt: "2026-11-18T00:00:00.000Z",
      subtotal: "42.00", tax: "3.36", tip: "8.40", total: "53.76",
      items: [
        { name: "Roast Chicken", quantity: "2", unitPrice: "18.00", totalPrice: "36.00" },
        { name: "Iced Tea", quantity: "1", unitPrice: "6.00", totalPrice: "6.00" },
      ],
    },
  },
  {
    name: "crumpled receipt with blank optional fields and zero-price modifier",
    value: {
      merchantName: "Deli", address: "", purchasedAt: null,
      subtotal: "18", tax: "1.44", tip: null, total: "19.44",
      items: [
        { name: "Sandwich", quantity: "1", unitPrice: "", totalPrice: "18" },
        { name: "No onions", quantity: null, unitPrice: null, totalPrice: "0.00" },
      ],
    },
    expected: {
      merchantName: "Deli", address: null, purchasedAt: null,
      subtotal: "18.00", tax: "1.44", tip: null, total: "19.44",
      items: [
        { name: "Sandwich", quantity: "1", unitPrice: null, totalPrice: "18.00" },
        { name: "No onions", quantity: null, unitPrice: null, totalPrice: "0.00" },
      ],
    },
  },
  {
    name: "suggested-tip and payment lines are not represented as items",
    value: {
      merchantName: "Cafe", address: null, purchasedAt: null,
      subtotal: "12.00", tax: "0.96", tip: null, total: "12.96",
      items: [{ name: "Soup", quantity: null, unitPrice: null, totalPrice: "12.00" }],
    },
    expected: {
      merchantName: "Cafe", address: null, purchasedAt: null,
      subtotal: "12.00", tax: "0.96", tip: null, total: "12.96",
      items: [{ name: "Soup", quantity: null, unitPrice: null, totalPrice: "12.00" }],
    },
  },
];
