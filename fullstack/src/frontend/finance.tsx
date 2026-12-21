"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { largestDifference, reviewCloses } from "@/lib/workshop-handoff";
import { settlementDelta } from "@/lib/counter-review";
import { ledgerRange, outflowReview } from "@/lib/workday";
import { reportingRanges } from "@/lib/comparison";
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  ChartNoAxesCombined,
  Search,
  LockKeyhole,
  BookOpen,
  ArrowLeft,
  ArrowUpRight,
} from "lucide-react";
import { useWorkshop } from "./workshop";
import {
  DateInput,
  Kpi,
  Button,
  Badge,
  Empty,
  Modal,
  Field,
  FormError,
  Pagination,
} from "./ui";
import { money, dateLabel } from "@/lib/format";
import { LoadingRows } from "./loading-rows";
import { useQuery } from "./use-query";
import type { Serialized } from "@/lib/types";
import type { financeHistory } from "@/backend/history";

function SettlementCheck({
  income,
  method,
  from,
  to,
}: {
  income: number;
  method: string;
  from: string;
  to: string;
}) {
  const [amount, setAmount] = useState("");
  const delta = settlementDelta(income, amount);
  const label = method === "QRIS" ? "QRIS" : "transfer";
  return (
    <details className="glass mb-4 px-4 py-2">
      <summary className="cursor-pointer py-3 text-sm font-semibold">
        Cocokkan penerimaan {label} dengan laporan bank
      </summary>
      <p className="small muted mb-3">
        Pemasukan {label} di semua halaman dari {dateLabel(from)} sampai{" "}
        {dateLabel(to)} sebesar {money(income)}. Bandingkan transaksi pada
        tanggal yang sama sebelum potongan biaya. Perhitungan ini tidak mengubah
        buku kas.
      </p>
      <Field
        label="Total penerimaan menurut laporan bank (Rp)"
        error={
          amount && delta === null
            ? "Masukkan angka bulat tanpa tanda pemisah."
            : ""
        }
      >
        <input
          type="text"
          autoComplete="off"
          inputMode="numeric"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
      </Field>
      <div role="status" className="small mt-2">
        {delta !== null &&
          (delta === 0
            ? "Jumlah penerimaan sesuai dengan buku kas."
            : `Laporan bank lebih ${delta > 0 ? "besar" : "kecil"} ${money(Math.abs(delta))}. Periksa biaya dan waktu pencairan.`)}
      </div>
    </details>
  );
}

export function Finance() {
  const { data, user, open, revision } = useWorkshop();
  const owner = user.role === "OWNER";
  const [view, setView] = useState(owner ? "summary" : "ledger");
  const [from, setFrom] = useState(data.today.slice(0, 7) + "-01");
  const [to, setTo] = useState(data.today);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [selected, setSelected] = useState("");
  const [previousReport, setPreviousReport] = useState<{
    from: string;
    to: string;
    group: string;
    query: string;
    method: string;
    kind: string;
    page: number;
  } | null>(null);
  const [mobile, setMobile] = useState(false);
  const [period, setPeriod] = useState("daily");
  const [dates, setDates] = useState(false);
  const [page, setPage] = useState(1);
  const [method, setMethod] = useState("all");
  const [closeFilter, setCloseFilter] = useState("all");
  const ledgerTitle = useRef<HTMLHeadingElement>(null);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const validRange = Boolean(from && to && from <= to);
  const params = new URLSearchParams({
    from,
    to,
    query,
    kind,
    method,
    period,
    page: String(page),
    group: view === "summary" ? selected || "auto" : "",
  });
  const result = useQuery<
    Serialized<Awaited<ReturnType<typeof financeHistory>>>
  >(validRange ? `finance/history?${params}` : null, revision, query);
  const filtered = result.data?.items ?? [];
  const income = result.data?.income ?? 0;
  const expense = result.data?.expense ?? 0;
  const groups = result.data?.groups ?? [];
  const outflow =
    owner &&
    view === "summary" &&
    !query.trim() &&
    kind === "all" &&
    method === "all"
      ? outflowReview(groups)
      : null;
  const group = groups.find(([d]) => d === selected) ?? groups[0];
  const range = group && ledgerRange(group[0], from, to);
  const rows = group ? filtered.filter((e) => e.date.startsWith(group[0])) : [];
  const closed = data.closes.some((c) => c.date === data.today);
  const totalPages = result.data?.pages ?? 1;
  const currentPage = result.data?.page ?? 1;
  function resetFilters() {
    setPreviousReport(null);
    setFrom(data.today.slice(0, 7) + "-01");
    setTo(data.today);
    setQuery("");
    setKind("all");
    setMethod("all");
    setSelected("");
    setPage(1);
  }
  function reviewCashDay(date: string) {
    setMethod("CASH");
    setQuery("");
    setKind("all");
    openLedger(date, date);
  }
  function openLedger(start: string, end: string) {
    if (view === "summary" && group)
      setPreviousReport({
        from,
        to,
        group: group[0],
        query,
        kind,
        method,
        page: currentPage,
      });
    setFrom(start);
    setTo(end);
    setSelected("");
    setPage(1);
    setView("ledger");
    requestAnimationFrame(() => {
      ledgerTitle.current?.focus({ preventScroll: true });
      ledgerTitle.current?.scrollIntoView({ block: "center" });
    });
  }
  const closes = owner ? reviewCloses(data.closes, closeFilter) : [];
  const peak = largestDifference(closes);
  return (
    <>
      <FormError
        error={
          validRange
            ? (result.error ?? "")
            : "Lengkapi tanggal awal dan akhir. Tanggal akhir tidak boleh mendahului tanggal awal."
        }
      />
      {result.loading && <LoadingRows label="Memuat laporan…" />}
      <div
        className="kpi-grid"
        aria-busy={result.loading}
        tabIndex={0}
        aria-label="Ringkasan indikator, geser untuk melihat semua"
      >
        <Kpi
          label={owner ? "Total pemasukan" : "Pemasukan saya"}
          value={result.data ? money(income) : "..."}
          caption="Sesuai periode & filter aktif"
          icon={<TrendingUp size={16} />}
        />
        <Kpi
          label={owner ? "Total pengeluaran" : "Pengeluaran saya"}
          value={result.data ? money(expense) : "..."}
          caption={
            owner
              ? "Termasuk pembelian stok & ongkos"
              : "Pengeluaran yang Anda catat"
          }
          icon={<TrendingDown size={16} />}
        />
        <Kpi
          label={owner ? "Arus kas bersih" : "Mutasi bersih saya"}
          value={result.data ? money(income - expense) : "..."}
          caption="Pemasukan dikurangi pengeluaran"
          icon={<ChartNoAxesCombined size={16} />}
        />
        <Kpi
          label="Transaksi tercatat"
          value={result.data?.total ?? "..."}
          caption={
            closed ? "Kas hari ini telah ditutup" : "Kas hari ini masih terbuka"
          }
          icon={<Wallet size={16} />}
        >
          {user.role === "OWNER" && (
            <Button
              className="mt-5"
              disabled={closed}
              onClick={() => open({ kind: "close-cash" })}
            >
              <LockKeyhole size={14} />
              {closed ? "Kas sudah ditutup" : "Tutup kas hari ini"}
            </Button>
          )}
        </Kpi>
      </div>
      <div className="filter-bar">
        <div className="filter-label">Periode laporan</div>
        <div className="filter-control">
          <DateInput
            aria-label="Awal periode keuangan"
            value={from}
            max={to}
            onChange={(e) => {
              setFrom(e.target.value);
              setSelected("");
              setPage(1);
            }}
          />
        </div>
        <div className="filter-control">
          <DateInput
            aria-label="Akhir periode keuangan"
            value={to}
            min={from}
            onChange={(e) => {
              setTo(e.target.value);
              setSelected("");
              setPage(1);
            }}
          />
        </div>
        <div className="search-box">
          <Search size={16} />
          <input
            aria-label="Cari transaksi kas"
            placeholder="Cari keterangan atau kategori"
            maxLength={120}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected("");
              setPage(1);
            }}
          />
        </div>
        <Button
          onClick={() => {
            setDraftFrom(from);
            setDraftTo(to);
            setDates(true);
          }}
        >
          Pilih rentang
        </Button>
        <div
          className={
            owner ? "finance-method-actions" : "cashier-method-actions"
          }
        >
          <select
            aria-label="Metode pembayaran laporan"
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setSelected("");
              setPage(1);
            }}
          >
            <option value="all">Semua metode</option>
            <option value="CASH">Tunai</option>
            <option value="TRANSFER">Transfer</option>
            <option value="QRIS">QRIS</option>
          </select>
          <Button onClick={resetFilters}>Atur ulang</Button>
          {owner && (
            <Button
              disabled={!validRange}
              onClick={() =>
                open({
                  kind: "export",
                  filters: { from, to, query, kind, method },
                })
              }
            >
              Unduh laporan
            </Button>
          )}
        </div>
      </div>
      <div className="row space-between mb-5 flex-wrap">
        {owner && (
          <div className="tabs">
            <button
              className={view === "summary" ? "active" : ""}
              onClick={() => {
                setPreviousReport(null);
                setPage(1);
                setView("summary");
              }}
            >
              <ChartNoAxesCombined size={14} />
              Rekap keuangan
            </button>
            <button
              className={view === "ledger" ? "active" : ""}
              onClick={() => {
                setPage(1);
                setView("ledger");
              }}
            >
              <BookOpen size={14} />
              Buku kas
            </button>
          </div>
        )}
        <select
          aria-label="Jenis arus kas"
          className="max-w-48 text-xs"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setSelected("");
            setPage(1);
          }}
        >
          <option value="all">Semua transaksi</option>
          <option value="INCOME">Pemasukan</option>
          <option value="EXPENSE">Pengeluaran</option>
        </select>
      </div>
      {view === "ledger" && previousReport && (
        <button
          type="button"
          className="text-link mb-4 py-2"
          onClick={() => {
            setFrom(previousReport.from);
            setTo(previousReport.to);
            setSelected(previousReport.group);
            setQuery(previousReport.query);
            setMethod(previousReport.method);
            setKind(previousReport.kind);
            setPage(previousReport.page);
            setView("summary");
            setPreviousReport(null);
          }}
        >
          Kembali ke rekap {dateLabel(previousReport.from)} –{" "}
          {dateLabel(previousReport.to)}
        </button>
      )}
      {owner &&
        result.data &&
        !query.trim() &&
        kind !== "EXPENSE" &&
        (method === "QRIS" || method === "TRANSFER") && (
          <SettlementCheck
            key={[method, from, to].join(":")}
            method={method}
            income={income}
            from={from}
            to={to}
          />
        )}
      {owner &&
        result.data?.methods &&
        method === "all" &&
        result.data.total > 0 && (
          <details className="data-note glass mb-4 p-4">
            <summary>Rincian tunai, transfer dan QRIS</summary>
            <p className="small muted my-3">
              Semua halaman dari {dateLabel(from)} hingga {dateLabel(to)} sesuai
              filter. Pilih metode untuk menelusuri transaksinya di buku kas.
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              {Object.entries(result.data.methods).map(([key, row]) => {
                const label =
                  key === "CASH"
                    ? "Tunai"
                    : key === "TRANSFER"
                      ? "Transfer"
                      : "QRIS";
                return (
                  <div key={key} className="small min-w-0 wrap-anywhere">
                    <strong>
                      {label} · {row.count} transaksi
                    </strong>
                    <p>Masuk {money(row.income)}</p>
                    <p>Keluar {money(row.expense)}</p>
                    <p>Bersih {money(row.income - row.expense)}</p>
                    {row.count > 0 && (
                      <button
                        type="button"
                        className="text-link min-h-11"
                        onClick={() => {
                          setMethod(key);
                          openLedger(from, to);
                        }}
                      >
                        Telusuri {label}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        )}
      {view === "summary" ? (
        <section className="ink-panel workspace-panel">
          <div className="panel-topline">
            <h2>Rekap pemasukan & pengeluaran</h2>
            <div className="tabs">
              {[
                ["daily", "Harian"],
                ["monthly", "Bulanan"],
                ["yearly", "Tahunan"],
              ].map(([id, label]) => (
                <button
                  className={period === id ? "active" : ""}
                  key={id}
                  onClick={() => {
                    setPeriod(id);
                    setSelected("");
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {outflow && (
            <p className="small mb-3 wrap-anywhere">
              Pengeluaran melebihi pemasukan pada {outflow.count} dari{" "}
              {groups.length} periode yang tercatat dalam rentang ini. Selisih
              terbesar <strong>{money(outflow.peak)}</strong>.{" "}
              <button
                type="button"
                className="py-2 font-semibold underline underline-offset-4"
                onClick={() => {
                  setSelected(outflow.date);
                  setPage(1);
                  setMobile(true);
                }}
              >
                Periksa{" "}
                {period === "daily" ? dateLabel(outflow.date) : outflow.date}
              </button>
            </p>
          )}
          {group ? (
            <div className={`master-detail ${mobile ? "has-selection" : ""}`}>
              <div className="master-list">
                {groups.map(([date, g]) => (
                  <button
                    className={`master-row ${group[0] === date ? "active" : ""}`}
                    key={date}
                    onClick={() => {
                      setSelected(date);
                      setPage(1);
                      setMobile(true);
                    }}
                  >
                    <span className="product-icon">
                      <Wallet size={18} />
                    </span>
                    <div className="grow">
                      <strong>
                        {period === "daily" ? dateLabel(date) : date}
                      </strong>
                      <small>{g.count} transaksi tercatat</small>
                    </div>
                    <span className="amount">
                      {money(g.income - g.expense)}
                    </span>
                  </button>
                ))}
              </div>
              <article className="violet-panel detail-panel">
                <button
                  className="mobile-detail-back"
                  onClick={() => setMobile(false)}
                >
                  <ArrowLeft size={14} />
                  Kembali ke periode
                </button>
                <div className="detail-top">
                  <div>
                    <span className="eyebrow">RINGKASAN PERIODE</span>
                    <h2>
                      {period === "daily" ? dateLabel(group[0]) : group[0]}
                    </h2>
                  </div>
                  <Badge tone="inverse">{group[1].count} transaksi</Badge>
                </div>
                <div className="detail-cards">
                  <div className="detail-card">
                    <ArrowUpRight className="arrow" size={14} />
                    <strong>{money(group[1].income)}</strong>
                    <small>Pemasukan</small>
                  </div>
                  <div className="detail-card">
                    <strong>{money(group[1].expense)}</strong>
                    <small>Pengeluaran</small>
                  </div>
                  <div className="detail-card">
                    <strong>{money(group[1].income - group[1].expense)}</strong>
                    <small>Arus kas bersih</small>
                  </div>
                </div>
                <div
                  className="table-wrapper"
                  tabIndex={0}
                  aria-label="Tabel dapat digeser horizontal"
                >
                  <table className="detail-table">
                    <thead>
                      <tr>
                        <th>Keterangan</th>
                        <th>Jenis</th>
                        <th>Nominal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((e) => (
                        <tr key={e.id}>
                          <td>{e.description}</td>
                          <td>{e.kind === "INCOME" ? "Masuk" : "Keluar"}</td>
                          <td>{money(e.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="detail-bottom">
                  <p className="small text-white/80">
                    Arus kas bukan laba.
                    <br />
                    Lihat profit kotor di Analisis.
                  </p>
                  <Button
                    variant="light"
                    disabled={!range}
                    onClick={() => {
                      if (range) openLedger(range.from, range.to);
                    }}
                  >
                    <BookOpen size={15} />
                    Buku kas periode ini
                  </Button>
                </div>
              </article>
            </div>
          ) : result.data ? (
            <Empty
              title="Buku kas masih kosong"
              text="Belum ada transaksi sesuai periode ini. Ubah tanggal atau catat transaksi baru."
              action={
                <Button
                  variant="primary"
                  onClick={() => open({ kind: "cash" })}
                >
                  Catat transaksi
                </Button>
              }
            />
          ) : null}
        </section>
      ) : (
        <section className="glass table-card">
          <div className="panel-topline">
            <h2 tabIndex={-1} ref={ledgerTitle}>
              {owner ? "Buku kas" : "Buku kas saya"}
            </h2>
            <span className="small muted">
              {validRange
                ? `${dateLabel(from)} - ${dateLabel(to)}`
                : "Periksa rentang tanggal"}
              {method === "CASH" && " · Tunai"}
              {method === "TRANSFER" && " · Transfer"}
              {method === "QRIS" && " · QRIS"}
            </span>
          </div>
          <div
            className="table-wrapper"
            tabIndex={0}
            aria-label="Tabel dapat digeser horizontal"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Keterangan</th>
                  <th>Kategori</th>
                  <th>Metode</th>
                  <th className="numeric">Pemasukan</th>
                  <th className="numeric">Pengeluaran</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{dateLabel(e.date)}</td>
                    <td>
                      {e.saleId ? (
                        <Link
                          className="text-link"
                          href={`/kasir?nota=${encodeURIComponent(e.saleId)}`}
                        >
                          {e.description}
                        </Link>
                      ) : (
                        e.description
                      )}
                    </td>
                    <td>{e.category}</td>
                    <td>{e.method === "CASH" ? "Tunai" : e.method}</td>
                    <td className="numeric amount-positive">
                      {e.kind === "INCOME" ? money(e.amount) : "-"}
                    </td>
                    <td className="numeric amount-negative">
                      {e.kind === "EXPENSE" ? money(e.amount) : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {result.data && !filtered.length && (
              <Empty
                title="Belum ada transaksi"
                text={
                  owner
                    ? "Ubah filter atau tanggal untuk melihat transaksi lain."
                    : "Pilih tanggal lain atau catat transaksi untuk mengisi buku kas Anda."
                }
              />
            )}
          </div>
        </section>
      )}
      <Pagination
        page={currentPage}
        pages={totalPages}
        count={result.data?.count ?? 0}
        onChange={setPage}
        disabled={result.loading}
      />
      {owner && data.closes.length > 0 && (
        <details className="data-note glass p-4">
          <summary>
            Riwayat penutupan kas ·{" "}
            {reviewCloses(data.closes, "unbalanced").length} berselisih
          </summary>
          <div className="flex flex-wrap items-center justify-between gap-3 my-4">
            <p className="small muted">
              {data.closes.length} penutupan terakhir di luar filter laporan.
              Selisih dihitung dari uang fisik dikurangi saldo tunai tercatat.
            </p>
            <select
              aria-label="Selisih penutupan kas"
              className="max-w-full sm:max-w-56 text-xs"
              value={closeFilter}
              onChange={(e) => setCloseFilter(e.target.value)}
            >
              <option value="all">Semua penutupan</option>
              <option value="unbalanced">Ada selisih</option>
              <option value="short">
                Uang fisik kurang ({reviewCloses(data.closes, "short").length})
              </option>
              <option value="over">
                Uang fisik lebih ({reviewCloses(data.closes, "over").length})
              </option>
            </select>
          </div>
          {peak && (
            <p className="small mb-3">
              Selisih terbesar pada pilihan ini{" "}
              <strong>
                {peak.difference < 0 ? "kurang" : "lebih"}{" "}
                {money(Math.abs(peak.difference))}
              </strong>{" "}
              pada {dateLabel(peak.date)}.{" "}
              <button
                className="text-link py-2"
                onClick={() => reviewCashDay(peak.date)}
              >
                Periksa transaksi hari itu
              </button>
            </p>
          )}
          <div
            className="table-wrapper"
            tabIndex={0}
            aria-label="Tabel dapat digeser horizontal"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Tercatat</th>
                  <th>Fisik</th>
                  <th>Selisih</th>
                  <th>Catatan</th>
                  <th>Rincian</th>
                </tr>
              </thead>
              <tbody>
                {closes.map((c) => (
                  <tr key={c.id}>
                    <td>{dateLabel(c.date)}</td>
                    <td>{money(c.expected)}</td>
                    <td>{money(c.counted)}</td>
                    <td>
                      {c.difference === 0
                        ? "Sesuai"
                        : `${c.difference < 0 ? "Kurang" : "Lebih"} ${money(Math.abs(c.difference))}`}
                    </td>
                    <td className="wrap-anywhere">{c.notes || "-"}</td>
                    <td>
                      <button
                        className="text-link py-2"
                        aria-label={`Telusuri kas tunai ${dateLabel(c.date)}`}
                        onClick={() => reviewCashDay(c.date)}
                      >
                        Telusuri kas
                      </button>
                    </td>
                  </tr>
                ))}
                {!closes.length && (
                  <tr>
                    <td colSpan={6}>
                      Tidak ada penutupan yang cocok dengan filter selisih.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {dates && (
        <Modal title="Pilih rentang tanggal" onClose={() => setDates(false)}>
          <div className="button-row mb-5">
            <Button
              onClick={() => {
                setDraftFrom(data.today);
                setDraftTo(data.today);
              }}
            >
              Hari ini
            </Button>
            {reportingRanges(data.today).map((range) => (
              <Button
                key={range.label}
                onClick={() => {
                  setDraftFrom(range.from);
                  setDraftTo(range.to);
                }}
              >
                {range.label === "Bulan berjalan" ? "Bulan ini" : range.label}
              </Button>
            ))}
            <Button
              onClick={() => {
                setDraftFrom(data.today.slice(0, 4) + "-01-01");
                setDraftTo(data.today);
              }}
            >
              Tahun ini
            </Button>
          </div>
          <div className="form-grid">
            <Field label="Dari tanggal">
              <DateInput
                max={draftTo}
                value={draftFrom}
                onChange={(e) => setDraftFrom(e.target.value)}
              />
            </Field>
            <Field label="Sampai tanggal">
              <DateInput
                min={draftFrom}
                value={draftTo}
                onChange={(e) => setDraftTo(e.target.value)}
              />
            </Field>
          </div>
          <div className="modal-footer">
            <Button
              variant="primary"
              disabled={draftFrom > draftTo || !draftFrom || !draftTo}
              onClick={() => {
                setFrom(draftFrom);
                setTo(draftTo);
                setSelected("");
                setPage(1);
                setDates(false);
              }}
            >
              Terapkan tanggal
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
