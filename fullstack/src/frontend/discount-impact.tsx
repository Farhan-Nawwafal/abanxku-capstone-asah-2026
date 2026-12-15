"use client";
import { useState } from "react";
import { discountImpact } from "@/lib/discount-impact";
import { money, number } from "@/lib/format";
import { Field } from "./ui";

export function DiscountImpact({
  revenue,
  cost,
}: {
  revenue: number;
  cost: number;
}) {
  const [input, setInput] = useState("0");
  const result = discountImpact(revenue, cost, input);
  return (
    <details className="discount-impact">
      <summary>Simulasikan dampak diskon pada laba kotor</summary>
      <p className="small muted mb-3">
        Coba satu potongan tambahan untuk seluruh penjualan yang tampil. Harga
        pokok tetap {money(cost)}. Simulasi ini tidak mengubah nota atau kas.
      </p>
      <Field
        label="Total diskon tambahan (Rp)"
        error={
          result
            ? ""
            : `Masukkan angka bulat dari 0 hingga ${money(Math.floor(revenue))} tanpa tanda pemisah.`
        }
      >
        <input
          inputMode="numeric"
          value={input}
          maxLength={16}
          onChange={(event) => setInput(event.target.value)}
        />
      </Field>
      <div role="status" aria-atomic="true">
        {result && (
          <>
            <dl>
              <div>
                <dt>Pendapatan setelah diskon</dt>
                <dd>{money(result.net)}</dd>
              </div>
              <div>
                <dt>{result.gross < 0 ? "Rugi" : "Laba"} kotor</dt>
                <dd>{money(Math.abs(result.gross))}</dd>
              </div>
              <div>
                <dt>Margin kotor</dt>
                <dd>
                  {result.margin === null
                    ? "Tidak terdefinisi"
                    : number(result.margin) + "%"}
                </dd>
              </div>
              <div>
                <dt>Batas diskon agar impas</dt>
                <dd>
                  {result.ceiling === null
                    ? "Sudah rugi"
                    : money(result.ceiling)}
                </dd>
              </div>
            </dl>
            <p className="small muted">
              {result.gross < 0
                ? "Pendapatan tidak menutup harga pokok."
                : result.gross === 0
                  ? "Pendapatan tepat menutup harga pokok."
                  : "Pendapatan masih menutup harga pokok."}{" "}
              Biaya operasional belum diperhitungkan.
            </p>
          </>
        )}
      </div>
    </details>
  );
}
