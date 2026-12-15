"use client";

import { useMemo, useState } from "react";
import { ClipboardCheck, Copy, MapPin } from "lucide-react";
import { countSheet, groupRacks } from "@/lib/stock-locations";
import { enterCount, type Counts } from "@/lib/stocktake";
import { rackRestock } from "@/lib/workshop-handoff";
import { number } from "@/lib/format";
import { useWorkshop } from "./workshop";
import { Button, Field } from "./ui";
import { CountField, CountReview } from "./rack-count";
import styles from "./rack-map.module.css";

export function RackMap({
  initial,
  itemId,
}: {
  initial?: string;
  itemId?: string;
}) {
  const { data, open, user, notify } = useWorkshop();
  const [selected, setSelected] = useState(initial);
  const [query, setQuery] = useState("");
  const [condition, setCondition] = useState("all");
  const [limit, setLimit] = useState(20);
  const [counting, setCounting] = useState(false);
  const [counts, setCounts] = useState<Counts>(() => new Map());
  const racks = useMemo(
    () => groupRacks(data.products, query, condition),
    [data.products, query, condition],
  );
  const current = racks.find((rack) => rack.location === selected) ?? racks[0];
  const items = useMemo(() => {
    const rows = current?.items ?? [];
    if (!itemId) return rows;
    const chosen = rows.find((item) => item.id === itemId);
    return chosen
      ? [chosen, ...rows.filter((item) => item.id !== itemId)]
      : rows;
  }, [current, itemId]);
  const writable = user.role !== "MECHANIC";
  const filtered = Boolean(query.trim()) || condition !== "all";

  function reset() {
    setQuery("");
    setCondition("all");
    setLimit(20);
  }

  async function copyList(restock = false) {
    try {
      const text = restock ? rackRestock(items) : countSheet(items);
      if (!text) return;
      await navigator.clipboard.writeText(text);
      notify(
        restock
          ? "Daftar restok sesuai filter rak disalin."
          : `Daftar cek untuk ${number(items.length)} barang disalin.`,
      );
    } catch {
      notify(
        "Daftar belum tersalin. Izinkan akses papan klip di peramban.",
        true,
      );
    }
  }

  return (
    <div className={styles.map}>
      <div className={styles.filters}>
        <Field label="Cari barang atau lokasi">
          <input
            type="search"
            value={query}
            placeholder="Nama, kode, atau rak"
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(20);
            }}
          />
        </Field>
        <Field label="Kondisi stok">
          <select
            value={condition}
            onChange={(event) => {
              setCondition(event.target.value);
              setLimit(20);
            }}
          >
            <option value="all">Semua kondisi</option>
            <option value="attention">Menipis dan habis</option>
            <option value="empty">Habis</option>
          </select>
        </Field>
      </div>
      <div className={styles.row}>
        <p role="status" className="small muted">
          {current
            ? `${number(racks.length)} lokasi · ${number(racks.reduce((sum, rack) => sum + rack.items.length, 0))} jenis barang`
            : !data.products.length
              ? "Lokasi akan muncul setelah barang pertama disimpan."
              : "Tidak ada barang yang sesuai dengan filter ini."}
        </p>
        {filtered && <Button onClick={reset}>Atur ulang filter</Button>}
        {writable && (data.products.length > 0 || counting) && (
          <Button
            aria-pressed={counting}
            variant={counting ? "primary" : "secondary"}
            onClick={() => setCounting(!counting)}
          >
            <ClipboardCheck size={16} aria-hidden />
            {counting
              ? "Tutup hitungan"
              : counts.size
                ? "Lanjutkan hitungan"
                : "Hitung stok fisik"}
          </Button>
        )}
      </div>
      {writable && counting && (
        <CountReview counts={counts} setCounts={setCounts} />
      )}
      {current && (
        <>
          <div
            className={`ink-panel rack-grid ${styles.grid}`}
            role="group"
            aria-label="Lokasi penyimpanan"
          >
            {racks.map(({ location, items, attention }) => (
              <button
                key={location}
                className={`rack ${current.location === location ? "active" : ""}`}
                aria-pressed={current.location === location}
                onClick={() => {
                  setSelected(location);
                  setLimit(20);
                }}
              >
                <MapPin size={16} aria-hidden />
                <strong>{location}</strong>
                <small>
                  {number(items.length)} jenis
                  {attention > 0 && ` · ${number(attention)} perlu dicek`}
                </small>
              </button>
            ))}
          </div>
          <section
            className={`violet-panel ${styles.detail}`}
            aria-label={`Isi ${current.location}`}
          >
            <div className={styles.row}>
              <div aria-live="polite">
                <h3>{current.location}</h3>
                <small>
                  {number(current.items.length)} jenis barang
                  {filtered && " sesuai filter"}
                </small>
              </div>
              {writable && !counting && (
                <Button variant="ghost" onClick={() => copyList()}>
                  <Copy size={15} aria-hidden /> Salin daftar cek
                </Button>
              )}
            </div>
            {writable && !counting && current.attention > 0 && (
              <div className={`${styles.row} mt-3`}>
                <div>
                  <small>
                    Tambahan untuk {number(current.attention)} jenis barang agar
                    stok mencapai satu unit di atas batas minimum.
                  </small>
                </div>
                <Button variant="ghost" onClick={() => copyList(true)}>
                  <Copy size={15} aria-hidden /> Salin daftar restok
                </Button>
              </div>
            )}
            <ul>
              {items.slice(0, limit).map((item) => (
                <li key={item.id} className={styles.row}>
                  <div>
                    <small>
                      {item.sku}
                      {item.id === itemId && " · Barang dipilih"}
                    </small>
                    <strong className="small block">{item.name}</strong>
                    <small>
                      Sisa {number(item.stock)} {item.unit} · Minimum{" "}
                      {number(item.minStock)}
                      {item.stock === 0
                        ? " · Habis"
                        : item.stock <= item.minStock
                          ? " · Menipis"
                          : ""}
                      {writable &&
                        !counting &&
                        item.stock <= item.minStock &&
                        ` · Tambah ${number(item.minStock - item.stock + 1)} ${item.unit}`}
                    </small>
                  </div>
                  {writable && counting && (
                    <CountField
                      item={item}
                      count={counts.get(item.id)}
                      change={(value) =>
                        setCounts((previous) =>
                          enterCount(previous, item, value),
                        )
                      }
                    />
                  )}
                  {writable && !counting && (
                    <Button
                      variant="ghost"
                      aria-label={`Pindahkan ${item.name} (${item.sku})`}
                      onClick={() => open({ kind: "move", product: item })}
                    >
                      Pindahkan
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {current.items.length > limit && (
              <Button variant="ghost" onClick={() => setLimit(limit + 20)}>
                Lihat {Math.min(current.items.length - limit, 20)} barang lagi
              </Button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
