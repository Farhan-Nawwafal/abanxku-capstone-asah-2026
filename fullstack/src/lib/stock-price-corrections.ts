import { MAX_PRODUCT_PRICE, MIN_PRODUCT_PRICE } from "./schemas";

type Prices = { buyPrice: number; sellPrice: number };
type Correction = { field: keyof Prices; amount: number };

// Offer edits to the draft only. A stored price has priority over any guess
// based on the margin, including when the old price was unusually high.
export function priceCorrections(draft: Prices, stored?: Prices) {
  const corrections: Correction[] = [];
  const valid = (amount: number) =>
    Number.isSafeInteger(amount) &&
    amount >= MIN_PRODUCT_PRICE &&
    amount <= MAX_PRODUCT_PRICE;
  if (!valid(draft.buyPrice) || !valid(draft.sellPrice)) return corrections;

  if (stored) {
    for (const field of ["buyPrice", "sellPrice"] as const) {
      const amount = stored[field];
      if (
        valid(amount) &&
        (draft[field] === amount * 10 || draft[field] * 10 === amount)
      ) {
        corrections.push({ field, amount });
      }
    }
  } else {
    // A new SKU has no baseline. Only offer removing a single zero if the
    // resulting sale price covers the purchase price and is at most double it.
    const amount = draft.sellPrice / 10;
    if (
      valid(amount) &&
      amount >= draft.buyPrice &&
      amount <= 2 * draft.buyPrice
    )
      corrections.push({ field: "sellPrice", amount });
  }
  return corrections;
}
