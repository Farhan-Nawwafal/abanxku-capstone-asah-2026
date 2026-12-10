"use client";

import { useState } from "react";
import { stockState } from "@/lib/business";
import { Badge, Button } from "./ui";
import { useWorkshop } from "./workshop";

export function StockAttention() {
  const { data } = useWorkshop();
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(3);
  const stock = data.products
    .filter((p) => stockState(p.stock, p.minStock) !== "Aman")
    .sort((a, b) => a.stock - b.stock || a.sku.localeCompare(b.sku, "id"));
  const empty = stock.filter((p) => p.stock === 0).length;
  const rows = stock.filter(
    (p) => filter === "all" || stockState(p.stock, p.minStock) === filter,
  );
  return (
    <section
      aria-label="Stok perlu perhatian"
      className="rounded-xl border border-current/15 p-3"
    >
      <h3 className="text-sm font-bold">Stok perlu perhatian</h3>
      {stock.length === 0 ? (
        <p className="small muted mt-1">
          Stok semua barang aktif di atas batas minimum.
        </p>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="small">
              {empty} habis · {stock.length - empty} menipis
            </span>
            <select
              aria-label="Status stok yang perlu perhatian"
              className="w-auto! min-h-11"
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
                setLimit(3);
              }}
            >
              <option value="all">Semua status</option>
              <option value="Habis">Habis</option>
              <option value="Menipis">Menipis</option>
            </select>
          </div>
          {rows.length === 0 ? (
            <p className="small muted mt-2">
              Tidak ada barang dengan status ini.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-current/10">
              {rows.slice(0, limit).map((p) => (
                <li
                  key={p.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-2"
                >
                  <div className="min-w-0 break-words">
                    <strong className="block text-sm">{p.name}</strong>
                    <span className="small muted block">
                      {p.sku} · {p.location}
                    </span>
                    <span className="small">
                      Sisa {p.stock} {p.unit} · Minimum {p.minStock} {p.unit}
                    </span>
                  </div>
                  <Badge tone={p.stock === 0 ? "danger" : "warning"}>
                    {stockState(p.stock, p.minStock)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {rows.length > limit && (
            <Button onClick={() => setLimit(limit + 10)}>
              Lihat lebih banyak ({rows.length - limit})
            </Button>
          )}
        </>
      )}
    </section>
  );
}
