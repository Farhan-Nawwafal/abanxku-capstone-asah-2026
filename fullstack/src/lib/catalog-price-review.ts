import { AppError } from "./errors";
import { money } from "./format";

type Prices = { buyPrice: number; sellPrice: number };
type CatalogItem = Prices & { sku: string; category: string; unit: string };
export type PriceReview = { key: string; messages: string[] };
export const MIN_PRICE_PEERS = 5;

const differentMagnitude = (a: number, b: number) =>
  Math.max(a, b) >= 8 * Math.min(a, b);

function zeroHint(entered: number, reference: number) {
  if (entered === 10 * reference)
    return " Periksa apakah ada satu nol berlebih.";
  if (entered * 10 === reference)
    return " Periksa apakah ada satu nol yang terlewat.";
  return "";
}

export function peerMedian(prices: Prices[]): Prices | undefined {
  if (prices.length < MIN_PRICE_PEERS) return;
  function median(field: keyof Prices) {
    const values = prices.map((item) => item[field]).sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    return values.length % 2
      ? values[middle]
      : Math.round((values[middle - 1] + values[middle]) / 2);
  }
  return { buyPrice: median("buyPrice"), sellPrice: median("sellPrice") };
}

function review(
  identity: (string | number)[],
  messages: string[],
): PriceReview | undefined {
  if (messages.length) return { key: JSON.stringify(identity), messages };
}

export function catalogPriceReview(
  item: CatalogItem,
  previous?: Prices,
  peers?: Prices,
) {
  const { buyPrice, sellPrice } = item;
  if (previous?.buyPrice === buyPrice && previous.sellPrice === sellPrice)
    return;
  const messages: string[] = [];
  const reference = previous ?? peers;
  if (reference) {
    const source = previous
      ? "harga tersimpan untuk barang ini"
      : `median kategori ${item.category} per ${item.unit}`;
    for (const field of ["buyPrice", "sellPrice"] as const) {
      if (differentMagnitude(item[field], reference[field])) {
        const label = field === "buyPrice" ? "Harga beli" : "Harga jual";
        messages.push(
          `${label} ${money(item[field])}, sedangkan ${source} ${money(reference[field])}.${zeroHint(item[field], reference[field])}`,
        );
      }
    }
  }
  if (sellPrice < buyPrice) {
    messages.push(
      `Harga jual ${money(sellPrice)} lebih rendah dari harga beli ${money(buyPrice)}.${zeroHint(sellPrice, buyPrice)}`,
    );
  } else if (differentMagnitude(sellPrice, buyPrice)) {
    messages.push(
      `Harga jual ${money(sellPrice)} mencapai sedikitnya 8 kali harga beli ${money(buyPrice)}.${zeroHint(sellPrice, buyPrice)}`,
    );
  }
  return review(
    [
      "katalog",
      item.sku,
      item.category,
      item.unit,
      buyPrice,
      sellPrice,
      previous ? "stored" : peers ? "median" : "pair",
      reference?.buyPrice ?? 0,
      reference?.sellPrice ?? 0,
    ],
    messages,
  );
}

export function receiptPriceReview(
  item: Prices & { sku: string },
  cost: number,
) {
  if (cost === item.buyPrice) return;
  const messages: string[] = [];
  if (differentMagnitude(cost, item.buyPrice)) {
    messages.push(
      `Harga penerimaan ${money(cost)} per unit, sedangkan harga beli rata-rata barang ini ${money(item.buyPrice)}.${zeroHint(cost, item.buyPrice)}`,
    );
  }
  if (cost > item.sellPrice) {
    messages.push(
      `Harga penerimaan ${money(cost)} melebihi harga jual ${money(item.sellPrice)} per unit.`,
    );
  }
  return review(
    ["penerimaan", item.sku, cost, item.buyPrice, item.sellPrice],
    messages,
  );
}

export class PriceReviewRequired extends AppError {
  constructor(public review: PriceReview) {
    super("Periksa nominal harga dan konfirmasikan sebelum menyimpan.", 409);
  }
}

export function requirePriceConfirmation(
  check: PriceReview | undefined,
  confirmation?: string,
) {
  if (check && confirmation !== check.key) throw new PriceReviewRequired(check);
}
