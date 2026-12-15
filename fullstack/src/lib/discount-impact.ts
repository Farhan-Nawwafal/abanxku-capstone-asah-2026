// Line discounts can allocate fractions of a rupiah to the selected category.
// Keep the original allocation until display. The cash discount is always whole rupiah.
export function discountImpact(revenue: number, cost: number, input: string) {
  const discount = Number(input);
  if (
    !/^\d+$/.test(input) ||
    !Number.isSafeInteger(discount) ||
    ![revenue, cost].every(
      (n) => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER,
    ) ||
    discount > revenue
  )
    return null;
  const net = revenue - discount;
  const gross = net - cost;
  return {
    net,
    gross,
    margin: net ? Number(((gross / net) * 100).toFixed(2)) : null,
    ceiling: revenue >= cost ? Math.floor(revenue - cost) : null,
  };
}
