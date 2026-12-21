"use client";
import { useState, useEffect } from "react";
import type { vehicleHistory } from "@/backend/service-lookup";
import type { Serialized } from "@/lib/types";
import { api } from "@/lib/client";
import { dateLabel, money } from "@/lib/format";
import { useWorkshop } from "./workshop";
import { Button, Pagination } from "./ui";

type Result = Serialized<Awaited<ReturnType<typeof vehicleHistory>>>;

// The recent snapshot is enough for most checkouts. Load older receipts
// only on demand and discard the result when the registration changes.
export function VehicleHistory({
  plate,
  onName,
}: {
  plate: string;
  onName?: (name: string) => void;
}) {
  const { open, revision } = useWorkshop();
  const [request, setRequest] = useState({ page: 0, revision });
  const { page } = request;
  const [response, setResponse] = useState<{
    data?: Result;
  }>();
  useEffect(() => {
    if (!page) return;
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    void api<Result>(
      "sales/vehicle",
      "POST",
      { plate, page },
      controller.signal,
    )
      .then((data) => {
        if (active) setResponse({ data });
      })
      .catch(() => {
        if (active) setResponse({});
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [page, plate, request]);
  // A payment on a different till invalidates the balance and printable copy.
  const stale = request.revision !== revision;
  const result = stale ? undefined : response?.data;
  function show(next: number) {
    setResponse(undefined);
    setRequest({ page: next, revision });
  }
  return (
    <div className="small min-w-0 wrap-anywhere">
      <button
        type="button"
        className="text-link py-2"
        aria-expanded={page > 0}
        onClick={() => show(page ? 0 : 1)}
      >
        {page ? "Tutup riwayat kendaraan" : "Periksa seluruh riwayat kendaraan"}
      </button>
      {page > 0 && (
        <div className="stack">
          <p role="status">
            {stale
              ? "Data bengkel berubah. Perbarui riwayat sebelum memeriksa atau mencetak nota."
              : !response
                ? "Mencari nota di semua tanggal…"
                : !result
                  ? "Riwayat belum dapat dimuat. Periksa koneksi dan coba lagi."
                  : !result.count
                    ? "Belum ada nota aktif atau lunas dengan nomor kendaraan ini."
                    : `${result.count} nota · ${result.unpaid} belum lunas. Nota batal tidak ditampilkan.`}
          </p>
          {(stale || (response && !result)) && (
            <Button type="button" onClick={() => show(page)}>
              {stale ? "Perbarui riwayat" : "Coba lagi"}
            </Button>
          )}
          {result && result.items.length > 0 && (
            <>
              <p className="muted">
                Nota belum lunas ditampilkan lebih dahulu. Cocokkan nama
                pelanggan sebelum menggunakan data lama.
              </p>
              <ul className="grid gap-2 max-h-56 overflow-y-auto p-1">
                {result.items.map((sale) => (
                  <li key={sale.id} className="min-w-0">
                    <button
                      className="text-link py-2"
                      type="button"
                      onClick={() => open({ kind: "receipt", sale })}
                    >
                      Lihat nota {sale.number}
                    </button>
                    <p>
                      {sale.customer} · {sale.plate} · {money(sale.total)}
                    </p>
                    <p className="muted">
                      {dateLabel(sale.createdAt)} ·{" "}
                      {sale.status === "PAID"
                        ? "Lunas"
                        : sale.status === "COMPLETED"
                          ? "Servis selesai, belum lunas"
                          : "Draf, belum lunas"}
                    </p>
                    {onName && sale.customer.trim() && (
                      <Button
                        type="button"
                        className="max-w-full whitespace-normal wrap-anywhere"
                        onClick={() => onName(sale.customer)}
                      >
                        Pakai nama {sale.customer}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {result.pages > 1 && (
                <Pagination
                  page={result.page}
                  pages={result.pages}
                  count={result.count}
                  onChange={show}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
