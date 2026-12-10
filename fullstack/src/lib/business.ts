export type PriceLine = { quantity: number; price: number; cost?: number };
export function totals(lines: PriceLine[], discount: number) {
  const subtotal = lines.reduce(
    (sum, line) => sum + line.quantity * line.price,
    0,
  );
  if (!Number.isSafeInteger(subtotal) || subtotal > 1_000_000_000)
    throw new Error("Total nota melampaui batas Rp1 miliar.");
  if (!Number.isInteger(discount) || discount < 0 || discount > subtotal)
    throw new Error("Diskon tidak boleh melebihi subtotal.");
  return { subtotal, discount, total: subtotal - discount };
}
export function dailyWage(earned: number, minimum: number, bonus: number) {
  return { earned, minimum, bonus, total: Math.max(earned, minimum) + bonus };
}
export function stockState(stock: number, minStock: number) {
  return stock === 0 ? "Habis" : stock <= minStock ? "Menipis" : "Aman";
}
export function csvCell(value: unknown) {
  const raw = String(value ?? "");
  const safe = /^[=+@\-\t\r]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}
