"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Boxes,
  TrendingUp,
  ReceiptText,
  Wallet,
  Search,
  ArrowUpRight,
  Printer,
  Copy,
  ArrowLeft,
  CreditCard,
  Trash2,
  Plus,
} from "lucide-react";
import { useWorkshop } from "./workshop";
import { Kpi, Badge, Button, Empty, Pagination, FormError } from "./ui";
import { NotchedPanel } from "./notched-panel";
import {
  money,
  compact,
  initials,
  dateLabel,
  timeLabel,
  chartOpacity,
} from "@/lib/format";
import type { Sale, Serialized } from "@/lib/types";
import type { saleHistory } from "@/backend/history";
import { useQuery } from "./use-query";
export function OperatingKpis() {
  const { data, open } = useWorkshop();
  const todaySummary = data.dailySales.find((s) => s.date === data.today);
  const revenue = todaySummary?.revenue ?? 0;
  const count = todaySummary?.count ?? 0;
  const balance = data.cashSummary.balance;
  const low = data.products.filter((p) => p.stock <= p.minStock).length;
  const history = data.dailySales.map((s) => s.revenue);
  const max = Math.max(...history, 1);
  const counts = data.dailySales.map((day) => day.count);
  const maxCount = Math.max(...counts, 1);
  return (
    <div
      className="kpi-grid"
      tabIndex={0}
      aria-label="Ringkasan indikator, geser untuk melihat semua"
    >
      <Kpi
        label="Stok perlu perhatian"
        value={
          <>
            {low} <span className="text-base font-medium">barang</span>
          </>
        }
        caption={`Dari ${data.products.length} barang aktif`}
        icon={<Boxes size={16} />}
        onClick={() => open({ kind: "notifications" })}
      >
        <img
          className="kpi-art"
          src="/hero-dashboard.png"
          alt=""
          width={500}
          height={500}
        />
      </Kpi>
      <Kpi
        label="Pendapatan hari ini"
        value={money(revenue)}
        caption="Dari nota yang sudah dibayar"
        icon={<TrendingUp size={16} />}
      >
        <div className="mini-bars" aria-label="Penjualan tujuh hari terakhir">
          {history.map((h, i) => (
            <span
              className="mini-bar"
              key={i}
              style={{
                height: `${Math.max(3, (h / max) * 53)}px`,
                opacity: chartOpacity(h, max),
              }}
              title={money(h)}
            />
          ))}
        </div>
      </Kpi>
      <Kpi
        label="Transaksi hari ini"
        value={
          <>
            {count} <span className="text-base font-medium">nota</span>
          </>
        }
        caption={`Rata-rata ${money(count ? revenue / count : 0)}`}
        icon={<ReceiptText size={16} />}
      >
        <svg
          className="sparkline"
          viewBox="0 0 200 50"
          role="img"
          aria-label="Jumlah nota lunas tujuh hari terakhir"
        >
          <polyline
            points={counts
              .map((h, i) => `${i * 32 + 4},${47 - (h / maxCount) * 40}`)
              .join(" ")}
            fill="none"
            stroke="#8a78e3"
            strokeWidth="2"
          />
          {counts.map((h, i) => (
            <circle
              key={i}
              cx={i * 32 + 4}
              cy={47 - (h / maxCount) * 40}
              r="3"
              fill="#7665cf"
              fillOpacity={chartOpacity(h, maxCount)}
              stroke="#7665cf"
              strokeWidth="1.5"
            >
              <title>{`${data.dailySales[i].date}: ${h} nota`}</title>
            </circle>
          ))}
        </svg>
      </Kpi>
      <Kpi
        label="Saldo arus kas tercatat"
        value={money(balance)}
        caption="Akumulasi pemasukan − pengeluaran"
        icon={<Wallet size={16} />}
      >
        <div className="wallet-display">
          <div className="wallet-block">
            <b>Tunai</b>Kas
          </div>
          <div className="wallet-block highlight">
            <b>Rekap</b>Terpusat
          </div>
          <div className="wallet-block">
            <b>Digital</b>Transfer
          </div>
        </div>
      </Kpi>
    </div>
  );
}
export function Overview() {
  return (
    <>
      <OperatingKpis />
      <InvoiceList dashboard />
    </>
  );
}
export function InvoiceList({ dashboard = false }: { dashboard?: boolean }) {
  const { data, revision, open, notify } = useWorkshop();
  const params = useSearchParams();
  const [page, setPage] = useState(1);
  const [query, setQueryValue] = useState("");
  const [status, setStatusValue] = useState("all");
  const [period, setPeriodValue] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const setQuery = (value: string) => {
    setQueryValue(value);
    setPage(1);
  };
  const setStatus = (value: string) => {
    setStatusValue(value);
    setPage(1);
  };
  const setPeriod = (value: string) => {
    setPeriodValue(value);
    setPage(1);
  };

  const [selected, setSelected] = useState(params.get("nota") ?? "");
  const [mobileDetail, setMobileDetail] = useState(Boolean(params.get("nota")));
  const search = new URLSearchParams({ query, status, page: String(page) });
  if (period === "today") {
    search.set("from", data.today);
    search.set("to", data.today);
  }
  if (period === "custom") {
    if (from) search.set("from", from);
    if (to) search.set("to", to);
  }
  if (!query && status === "all" && period === "all" && params.get("nota"))
    search.set("id", params.get("nota")!);
  const result = useQuery<Serialized<Awaited<ReturnType<typeof saleHistory>>>>(
    `sales?${search}`,
    revision,
  );
  const filtered = result.data?.items ?? [];
  const sale =
    filtered.find((s) => s.id === selected) ??
    result.data?.selected ??
    filtered[0];
  const select = (s: Sale) => {
    setSelected(s.id);
    setMobileDetail(true);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${location.origin}/kasir?nota=${sale.id}`,
      );
      notify("Tautan nota disalin. Akses tetap memerlukan login.");
    } catch {
      notify("Peramban tidak mengizinkan penyalinan tautan.", true);
    }
  };
  return (
    <>
      <FormError error={result.error ?? ""} />
      <div className="filter-bar">
        <div className="filter-label">
          Filter aktif{" "}
          <span className="filter-count">
            {[query, status !== "all", period !== "all"].filter(Boolean).length}
          </span>
        </div>
        <div className="filter-control">
          <select
            aria-label="Status nota"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">Semua status</option>
            <option value="DRAFT">Draf / belum dibayar</option>
            <option value="COMPLETED">Pekerjaan selesai / belum dibayar</option>
            <option value="PAID">Lunas</option>
            <option value="VOID">Dibatalkan</option>
          </select>
        </div>
        <div className="filter-control">
          <select
            aria-label="Periode nota"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value="all">Semua tanggal</option>
            <option value="custom">Rentang tanggal</option>
            <option value="custom">Rentang tanggal</option>
            <option value="today">Hari ini · {dateLabel(data.today)}</option>
          </select>
        </div>
        {period === "custom" && (
          <>
            <input
              type="date"
              aria-label="Awal periode nota"
              value={from}
              max={to || undefined}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
            <input
              type="date"
              aria-label="Akhir periode nota"
              value={to}
              min={from || undefined}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </>
        )}
        <div className="search-box">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nomor nota / pelanggan"
            aria-label="Cari nota"
          />
        </div>
        <Button
          onClick={() => {
            setQuery("");
            setStatus("all");
            setPeriod("all");
            setFrom("");
            setTo("");
          }}
        >
          Atur ulang filter
        </Button>
      </div>
      <NotchedPanel>
        <div className="panel-topline">
          <h2>
            {dashboard ? "Aktivitas bengkel" : "Daftar nota"}{" "}
            <span className="ml-2 text-white/50">
              {result.data?.count ?? 0}
            </span>
          </h2>
          <div className="tabs" aria-label="Tampilan nota">
            <button
              className={status === "all" ? "active" : ""}
              aria-pressed={status === "all"}
              onClick={() => setStatus("all")}
            >
              Semua nota
            </button>
            <button
              className={status === "DRAFT" ? "active" : ""}
              aria-pressed={status === "DRAFT"}
              onClick={() => setStatus("DRAFT")}
            >
              Draf{" "}
              <span className="tab-count">
                {result.data?.counts.DRAFT ?? 0}
              </span>
            </button>
            <button
              className={status === "PAID" ? "active" : ""}
              aria-pressed={status === "PAID"}
              onClick={() => setStatus("PAID")}
            >
              Lunas{" "}
              <span className="tab-count">{result.data?.counts.PAID ?? 0}</span>
            </button>
          </div>
          <ReceiptText size={17} className="text-white/50 hidden sm:block" />
        </div>
        {sale ? (
          <div
            className={`master-detail ${mobileDetail ? "has-selection" : ""}`}
          >
            <div className="master-list">
              {filtered.map((s) => (
                <button
                  key={s.id}
                  className={`master-row ${s.id === sale.id ? "active" : ""}`}
                  onClick={() => select(s)}
                >
                  <span className="avatar">{initials(s.customer)}</span>
                  <span className="grow">
                    <strong>{s.customer}</strong>
                    <small>
                      {s.number.slice(-8)} · {timeLabel(s.createdAt)}
                    </small>
                  </span>
                  <Badge
                    tone={
                      s.status === "PAID"
                        ? "success"
                        : s.status === "VOID"
                          ? "danger"
                          : "warning"
                    }
                  >
                    {s.status === "PAID"
                      ? "Lunas"
                      : s.status === "COMPLETED"
                        ? "Selesai"
                        : s.status === "VOID"
                          ? "Batal"
                          : "Draf"}
                  </Badge>
                  <span className="amount">Rp{compact(s.total)}</span>
                </button>
              ))}
            </div>
            <article className="violet-panel detail-panel">
              <button
                className="mobile-detail-back"
                onClick={() => setMobileDetail(false)}
              >
                <ArrowLeft size={14} />
                Kembali ke daftar nota
              </button>
              <div className="detail-top">
                <div>
                  <span className="eyebrow">RINCIAN NOTA</span>
                  <h2>#{sale.number.slice(-8)}</h2>
                  <Badge tone="inverse">
                    {sale.status === "PAID"
                      ? "Pembayaran selesai"
                      : sale.status === "VOID"
                        ? "Nota dibatalkan"
                        : "Menunggu pembayaran"}
                  </Badge>
                </div>
                <div className="detail-meta">
                  <div>
                    <small>Bengkel</small>
                    <strong>{data.settings.name}</strong>
                  </div>
                  <div>
                    <small>Pelanggan</small>
                    <div className="row">
                      <span className="avatar">{initials(sale.customer)}</span>
                      <span>
                        <strong>{sale.customer}</strong>
                        <small>{sale.plate || "Pembelian langsung"}</small>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="progress-steps">
                <span>✓ Nota dibuat</span>
                <i />
                <span>
                  {sale.status === "PAID"
                    ? "✓ Stok diperbarui"
                    : "Stok belum dikurangi"}
                </span>
                <i />
                <span>
                  {sale.status === "PAID" ? "✓ Lunas" : "Belum dibayar"}
                </span>
              </div>
              <div className="detail-cards">
                <div className="detail-card">
                  <ArrowUpRight className="arrow" size={15} />
                  <strong>
                    {money(
                      sale.lines
                        .filter((l) => l.kind === "product")
                        .reduce((n, l) => n + l.subtotal, 0),
                    )}
                  </strong>
                  <small>
                    Sparepart ·{" "}
                    {sale.lines.filter((l) => l.kind === "product").length}{" "}
                    jenis
                  </small>
                </div>
                <div className="detail-card">
                  <ArrowUpRight className="arrow" size={15} />
                  <strong>
                    {money(
                      sale.lines
                        .filter((l) => l.kind === "service")
                        .reduce((n, l) => n + l.subtotal, 0),
                    )}
                  </strong>
                  <small>Jasa servis</small>
                </div>
                <div className="detail-card">
                  <strong>{money(sale.discount)}</strong>
                  <small>Potongan harga</small>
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
                      <th>Barang / jasa</th>
                      <th>Jumlah</th>
                      <th>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sale.lines.map((l) => (
                      <tr key={l.id}>
                        <td>{l.name}</td>
                        <td>{l.quantity}</td>
                        <td>{money(l.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {sale.notes && (
                <p className="small text-white/80 mb-4">
                  Catatan: {sale.notes}
                </p>
              )}
              <div className="detail-bottom">
                <div className="detail-total">
                  <small>Total pembayaran</small>
                  <strong>{money(sale.total)}</strong>
                </div>
                <div className="button-row">
                  <button
                    className="icon-button"
                    title="Salin tautan nota"
                    aria-label="Salin tautan nota"
                    onClick={copy}
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    className="icon-button"
                    title="Lihat dan cetak nota"
                    aria-label="Lihat dan cetak nota"
                    onClick={() => open({ kind: "receipt", sale })}
                  >
                    <Printer size={16} />
                  </button>
                  {sale.status === "DRAFT" || sale.status === "COMPLETED" ? (
                    <>
                      {sale.status === "DRAFT" && (
                        <>
                          <Button
                            variant="light"
                            onClick={() => open({ kind: "complete", sale })}
                          >
                            Selesaikan
                          </Button>
                          <button
                            className="icon-button"
                            aria-label="Batalkan draf"
                            onClick={() => open({ kind: "discard", sale })}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                      <Button
                        variant="light"
                        onClick={() => open({ kind: "payment", sale })}
                      >
                        <CreditCard size={16} />
                        Bayar nota
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="light"
                      onClick={() => open({ kind: "receipt", sale })}
                    >
                      Lihat nota <ArrowUpRight size={15} />
                    </Button>
                  )}
                </div>
              </div>
            </article>
          </div>
        ) : result.loading ? (
          <div className="panel-empty" role="status">
            Memuat daftar nota...
          </div>
        ) : (
          <div className="panel-empty">
            <Empty
              title="Belum ada nota di sini"
              text={
                query || status !== "all"
                  ? "Coba ubah kata pencarian atau atur ulang filter."
                  : "Mulai dengan membuat nota pertama untuk pelanggan Anda."
              }
              action={
                <Link className="button primary" href="/kasir?buat=1">
                  <Plus size={16} />
                  Buat nota pertama
                </Link>
              }
            />
          </div>
        )}
      </NotchedPanel>
      {result.loading && (
        <p className="small muted" role="status">
          Memuat daftar nota...
        </p>
      )}
      <Pagination
        page={result.data?.page ?? page}
        pages={result.data?.pages ?? 1}
        count={result.data?.count ?? 0}
        onChange={setPage}
        disabled={result.loading}
      />
    </>
  );
}
