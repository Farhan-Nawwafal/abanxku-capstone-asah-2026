"use client";

import { useMemo } from "react";
import { money, number } from "@/lib/format";
import { otherRackItems } from "@/lib/stock-locations";
import type { Product } from "@/lib/types";

export function OtherRacks({
  products,
  selection,
  currentId,
  reviewing = false,
}: {
  products: Product[];
  selection: Pick<Product, "name" | "unit" | "category" | "location">;
  currentId?: string;
  reviewing?: boolean;
}) {
  const alternatives = useMemo(
    () => otherRackItems(products, selection, currentId),
    [products, selection, currentId],
  );
  if (!alternatives.length) return null;
  return (
    <details className="mb-3 text-sm wrap-anywhere">
      <summary className="cursor-pointer py-2 font-semibold">
        {reviewing
          ? "Periksa barang serupa di rak lain"
          : "Cek stok di rak lain"}{" "}
        ({number(alternatives.length)} kode)
      </summary>
      <p className="muted small">
        Nama, kategori, dan satuan cocok. Pastikan kode dan tipe barang sesuai.
        Stok setiap kode dihitung terpisah.
      </p>
      <ul className="mt-1 divide-y divide-current/15">
        {alternatives.map((item) => (
          <li key={item.id} className="py-2">
            <strong>{item.location}</strong> · {item.sku}
            <span className="block">
              {item.stock === 0
                ? "Habis"
                : `Sisa ${number(item.stock)} ${item.unit}`}{" "}
              · Jual {money(item.sellPrice)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
