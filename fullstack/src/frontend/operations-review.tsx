"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, ListChecks } from "lucide-react";
import type { DailyReview } from "@/backend/operations";
import { dateLabel, money, number } from "@/lib/format";
import { cashLimit, denominations, drawerTotal } from "@/lib/cash-tools";
import { movementDays, reorderDays, type StockSignal } from "@/lib/operations";
import { useWorkshop } from "./workshop";
import { Field, Pagination } from "./ui";
import { useQuery } from "./use-query";
import styles from "./operations-review.module.css";

function useReview<T>(path: string) {
  const { revision } = useWorkshop();
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useQuery<T>(path, revision + attempt);
  return {
    data,
    feedback: error ? (
      <p role="alert">
        {error}{" "}
        <button
          type="button"
          className="text-link"
          onClick={() => setAttempt((n) => n + 1)}
        >
          Coba lagi
        </button>
      </p>
    ) : (
      <p role="status">Memeriksa catatan bengkel…</p>
    ),
  };
}

function followUp(review: DailyReview) {
  const items = [
    review.discrepancies &&
      `${review.discrepancies} pembayaran perlu dicocokkan`,
    review.unpaid && `${review.unpaid} nota belum lunas`,
    review.overdue && `${review.overdue} draf dari hari sebelumnya`,
    review.drafts > review.overdue &&
      `${review.drafts - review.overdue} draf hari ini`,
  ];
  return items.filter(Boolean).join(" · ") || "Tidak ada nota tertunda";
}

function DailyPanel({ review }: { review: DailyReview }) {
  const { data, user } = useWorkshop();
  const owner = user.role === "OWNER";
  const [stockOpen, setStockOpen] = useState(false);
  return (
    <div className={styles.content}>
      <div>
        <h3>
          {owner ? "Arus kas bengkel" : "Kas yang saya catat"} ·{" "}
          {dateLabel(data.today)}
        </h3>
        <p className="small muted">
          Semua metode pembayaran, termasuk transaksi nontunai.
        </p>
        <dl className={styles.metrics}>
          <div>
            <dt>Masuk</dt>
            <dd>{money(review.income)}</dd>
          </div>
          <div>
            <dt>Keluar</dt>
            <dd>{money(review.expense)}</dd>
          </div>
          <div>
            <dt>Arus kas bersih</dt>
            <dd>{money(review.income - review.expense)}</dd>
          </div>
        </dl>
      </div>
      {owner &&
        (review.discrepancies > 0 ? (
          <div>
            <h3>Periksa pencatatan kas hari ini</h3>
            <p className="small muted">
              Bandingkan tanggal, nominal, dan metode dengan pemasukan kas.
              Maksimal lima nota ditampilkan.
            </p>
            {review.flagged.map((item) => (
              <Link
                className={styles.row}
                href={"/kasir?nota=" + item.id}
                key={item.id}
              >
                {item.number}
                <ArrowUpRight size={16} />
              </Link>
            ))}
          </div>
        ) : (
          <p className="small muted">
            Tidak ada selisih antara nota yang dilunasi hari ini dan entri kas
            terkait.
          </p>
        ))}
      {review.queue.length > 0 && (
        <div>
          <h3>Nota yang perlu ditindaklanjuti</h3>
          <p className="small muted">
            Nota dari hari sebelumnya ditampilkan lebih dahulu.
          </p>
          {review.queue.map((item) => (
            <Link
              className={styles.row}
              key={item.id}
              href={"/kasir?nota=" + item.id}
            >
              <span>
                <strong>{item.number}</strong> · {dateLabel(item.date)}
              </span>
              <span>
                {item.status === "COMPLETED" ? "Belum lunas" : "Draf"}{" "}
                <ArrowUpRight size={16} />
              </span>
            </Link>
          ))}
          {review.queue.length < review.unpaid + review.drafts && (
            <div className="button-row">
              {review.unpaid > 0 && (
                <Link className="text-link" href="/kasir?status=COMPLETED">
                  Lihat {review.unpaid} nota belum lunas
                </Link>
              )}
              {review.drafts > 0 && (
                <Link className="text-link" href="/kasir?status=DRAFT">
                  Lihat {review.drafts} draf
                </Link>
              )}
            </div>
          )}
        </div>
      )}
      {owner && (
        <div>
          <button
            type="button"
            className={styles.row}
            aria-expanded={stockOpen}
            onClick={() => setStockOpen(!stockOpen)}
          >
            <strong>Periksa kualitas data dan kecukupan stok</strong>
            <ChevronDown size={17} />
          </button>
          {stockOpen && <StockPanel />}
        </div>
      )}
    </div>
  );
}

function stockDetail(row: StockSignal) {
  if (row.mismatch || row.needsReview)
    return [
      row.needsReview && "Periksa data barang",
      row.opening !== 1 && `${row.opening} catatan stok awal`,
      row.balance !== row.stock && `Saldo riwayat ${number(row.balance)}`,
    ]
      .filter(Boolean)
      .join(" · ");
  if (row.idle)
    return row.lastMove
      ? "Mutasi terakhir " + dateLabel(row.lastMove)
      : "Belum ada mutasi masuk atau keluar";
  if (row.daysLeft === null) return "Belum ada penjualan pada periode ini";
  return `Terjual ${number(row.sold)} dalam ${row.observed} hari · ${row.daysLeft ? "Cukup sekitar " + number(row.daysLeft) + " hari" : "Stok habis"}`;
}

function StockPanel() {
  const { data, reviewProducts, open } = useWorkshop();
  const { data: rows, feedback } = useReview<StockSignal[]>(
    "operations?view=stock",
  );
  const [filter, setFilter] = useState<"alerts" | "quality" | "idle" | "all">(
    "alerts",
  );
  const [page, setPage] = useState(1);
  if (!rows) return feedback;
  const products = new Map(
    [...data.products, ...reviewProducts].map((p) => [p.id, p]),
  );
  const groups = {
    alerts: rows
      .filter((row) => row.daysLeft !== null && row.daysLeft <= reorderDays)
      .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0)),
    quality: rows.filter((row) => row.mismatch || row.needsReview),
    idle: rows.filter((row) => row.idle),
    all: rows,
  };
  const filtered = groups[filter];
  const pages = Math.max(1, Math.ceil(filtered.length / 6));
  const current = Math.min(pages, page);
  return (
    <div className={styles.content}>
      <div
        className={styles.filters}
        role="group"
        aria-label="Pemeriksaan barang aktif"
      >
        {(
          [
            ["alerts", `Stok ≤ ${reorderDays} hari`],
            ["idle", `Tanpa mutasi ${movementDays} hari`],
            ["quality", "Periksa data"],
            ["all", "Semua barang"],
          ] as const
        ).map(([key, label]) => (
          <button
            type="button"
            key={key}
            aria-pressed={filter === key}
            onClick={() => {
              setFilter(key);
              setPage(1);
            }}
          >
            {label} <strong>{groups[key].length}</strong>
          </button>
        ))}
      </div>
      <p className="small muted">
        {filter === "quality"
          ? "Saldo dihitung dari stok awal ditambah barang masuk dan dikurangi barang keluar. Barang yang perlu diperiksa tidak dihitung dalam perkiraan."
          : filter === "idle"
            ? "Barang masih tersedia tanpa mutasi masuk atau keluar. Pindah rak tidak dihitung. Periksa permintaan sebelum membeli lagi."
            : "Perkiraan berdasarkan stok saat ini dan rata-rata unit terjual dari nota lunas selama 30 hari terakhir atau sejak barang dibuat. Pilih barang untuk memeriksa riwayatnya."}
      </p>
      {!filtered.length && (
        <p>Tidak ada barang yang sesuai dengan pilihan ini.</p>
      )}
      <div>
        {filtered.slice((current - 1) * 6, current * 6).map((row) => {
          const product = products.get(row.id);
          if (
            !product ||
            product.stock !== row.stock ||
            product.needsReview !== row.needsReview
          )
            return (
              <p key={row.id}>
                Data barang berubah. Segarkan dasbor untuk memeriksa kembali.
              </p>
            );
          return (
            <button
              type="button"
              key={row.id}
              className={styles.row}
              onClick={() =>
                open({ kind: row.needsReview ? "product" : "history", product })
              }
            >
              <span>
                <strong>{product.name}</strong> · {product.sku} ·{" "}
                {number(row.stock)} {product.unit}
                <span className={styles.detail}>{stockDetail(row)}</span>
              </span>
              <ArrowUpRight size={16} />
            </button>
          );
        })}
      </div>
      {pages > 1 && (
        <Pagination
          page={current}
          pages={pages}
          count={filtered.length}
          onChange={setPage}
        />
      )}
    </div>
  );
}

function DeskReview() {
  const { data } = useWorkshop();
  const { data: review, feedback } = useReview<DailyReview>(
    "operations?date=" + data.today,
  );
  const [expanded, setExpanded] = useState(false);
  return (
    <section
      className={`glass ${styles.panel}`}
      aria-label="Ringkasan operasional"
    >
      {review ? (
        <>
          <button
            type="button"
            className={styles.heading}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <ListChecks size={19} />
            <strong>Tindak lanjut hari ini</strong>
            <span>{followUp(review)}</span>
            <ChevronDown size={18} />
          </button>
          {expanded && <DailyPanel review={review} />}
        </>
      ) : (
        feedback
      )}
    </section>
  );
}

export function OperationsReview() {
  const { data, user } = useWorkshop();
  if (user.role !== "MECHANIC") return <DeskReview />;
  const mine = data.mechanics[0];
  if (!mine) return null;
  const { waiting, working, finishing } = mine.workload;
  return (
    <section className={`glass ${styles.panel}`}>
      <Link
        className={styles.heading}
        href={"/montir?montir=" + mine.id + "#pekerjaan"}
      >
        <ListChecks size={19} />
        <strong>Antrean servis saya</strong>
        <span>
          {waiting} menunggu · {working} dikerjakan · {finishing} hampir selesai
        </span>
        <ArrowUpRight size={18} />
      </Link>
    </section>
  );
}

function CashCount({ onCount }: { onCount: (value: number | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const sum = drawerTotal(counts);
  function tally(unit: number, quantity: string) {
    const next = { ...counts, [unit]: quantity };
    const value = drawerTotal(next);
    setCounts(next);
    if (input.current) input.current.value = value == null ? "" : String(value);
    onCount(value ?? null);
  }
  return (
    <>
      <Field label="Jumlah uang fisik (Rp)">
        <input
          ref={input}
          required
          name="counted"
          type="number"
          min="0"
          max={cashLimit}
          placeholder="Hasil hitung uang fisik"
          onChange={(e) => {
            const field = e.currentTarget;
            setCounts({});
            onCount(field.validity.valid ? field.valueAsNumber : null);
          }}
        />
      </Field>
      <details className={styles.counter}>
        <summary>Hitung per pecahan</summary>
        <p className="small muted">
          Isi jumlah lembar atau keping. Total otomatis mengisi kolom di atas.
          Jika Anda mengetik total sendiri, rincian pecahan akan dikosongkan.
        </p>
        <div className={styles.denominations}>
          {denominations.map((unit) => (
            <label key={unit}>
              {money(unit)}
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                aria-label={`Jumlah pecahan ${money(unit)}`}
                value={counts[unit] ?? ""}
                onChange={(e) => tally(unit, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
              />
            </label>
          ))}
        </div>
        {sum === null ? (
          <p role="alert" className="error-text">
            Gunakan angka bulat tanpa tanda baca. Total maksimal Rp1 miliar.
          </p>
        ) : sum !== undefined ? (
          <strong>Total pecahan {money(sum)}</strong>
        ) : null}
      </details>
    </>
  );
}

export function CashCloseReview({
  date,
  balance,
}: {
  date: string;
  balance: number;
}) {
  const [count, setCount] = useState<{
    value: number;
    balance: number;
    date: string;
  } | null>(null);
  const { data: review, feedback } = useReview<DailyReview>(
    "operations?date=" + date,
  );
  const stale = count && (count.date !== date || count.balance !== balance);
  const delta = !count || stale ? null : count.value - count.balance;
  return (
    <>
      <input
        type="hidden"
        name="expectedCash"
        value={count?.balance ?? balance}
      />
      <CashCount
        key={date + ":" + balance}
        onCount={(value) =>
          setCount(value === null ? null : { value, balance, date })
        }
      />
      <div className={styles.check}>
        <strong aria-live="polite">
          {stale
            ? "Saldo atau tanggal berubah. Hitung kembali uang fisik dan masukkan jumlahnya."
            : delta === null
              ? "Pemeriksaan sebelum tutup kas"
              : delta === 0
                ? "Uang fisik sesuai dengan saldo"
                : `Uang fisik ${delta > 0 ? "lebih" : "kurang"} ${money(Math.abs(delta))}`}
        </strong>
        {review ? (
          <>
            <p>{followUp(review)}</p>
            {!!review.discrepancies && (
              <p>
                Periksa entri kas untuk{" "}
                {review.flagged.map((s) => s.number).join(", ")}.
              </p>
            )}
          </>
        ) : (
          feedback
        )}
      </div>
    </>
  );
}
