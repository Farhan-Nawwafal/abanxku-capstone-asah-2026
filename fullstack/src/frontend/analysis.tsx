"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PeriodComparison } from "./period-comparison";
import { LoadingRows } from "./loading-rows";
import { useReadPool } from "./workspace-queries";
import Link from "next/link";
import {
  archiveEnd,
  archiveOverlap,
  archiveStart,
  type AnalysisSelection,
} from "@/lib/streamlit";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  LabelList,
} from "recharts";
import {
  Sparkles,
  PackagePlus,
  Package,
  ArrowLeft,
  ArrowUpRight,
  RefreshCw,
  Link2,
  Info,
  TrendingUp,
  Wallet,
  Boxes,
} from "lucide-react";
import type { KeyInsight } from "@/backend/key-insights";
import type { Analytics } from "@/backend/analytics";
import { api } from "@/lib/client";
import { money, compact, number, dateLabel, chartOpacity } from "@/lib/format";
import { useWorkshop } from "./workshop";
import { DateInput, Kpi, Badge, Button, Field, FormError, Empty } from "./ui";
function magnitudeCells<T extends { name: string }>(
  rows: T[],
  measure: (row: T) => number,
) {
  const max = Math.max(0, ...rows.map(measure));
  return rows.map((row) => (
    <Cell key={row.name} fillOpacity={chartOpacity(measure(row), max)} />
  ));
}
function magnitudeDots(max: number, color: string) {
  return function MagnitudeDot({
    cx,
    cy,
    value,
    index,
  }: {
    cx?: number;
    cy?: number;
    value?: number | string | (number | string)[];
    index?: number;
  }) {
    return (
      <circle
        key={index}
        cx={cx}
        cy={cy}
        r={3.4}
        fill={color}
        fillOpacity={chartOpacity(Number(value), max)}
        stroke={color}
        strokeWidth={0.8}
      />
    );
  };
}
const COLORS = [
  "var(--chart-blue)",
  "#a99aee",
  "#68b9ca",
  "#e2ac7c",
  "#d287b0",
];
const tooltipStyle = {
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--glass-solid)",
  color: "var(--text)",
  fontSize: 11,
};
// Line charts use the observed range, as in the supplied dashboard. Bars retain
// a zero baseline. Padding keeps the line away from the chart's outer edges.
const lineDomain = ([minimum, maximum]: readonly [number, number]): [
  number,
  number,
] => {
  const padding = Math.max(1, (maximum - minimum) * 0.15);
  return [
    Math.max(0, Math.floor(minimum - padding)),
    Math.ceil(maximum + padding),
  ];
};
function SalesInsight({ data }: { data: Analytics }) {
  const period =
    data.from === data.to
      ? `pada ${dateLabel(data.from)}`
      : `selama periode ${dateLabel(data.from)} hingga ${dateLabel(data.to)}`;
  const live = data.source === "live";
  if (!data.transactions)
    return (
      <>
        <strong>Belum ada transaksi</strong> yang sesuai dengan filter {period}.
        Pilih rentang tanggal atau kategori lain untuk melihat pendapatan, laba
        kotor, dan pola pembelian.
      </>
    );

  const category = data.categoryRevenue[0];
  const item = data.topItems[0];
  const pair = data.topPairs[0];
  const peak = data.hours.reduce(
    (best, hour) => (hour.value > best.value ? hour : best),
    { name: "", value: 0 },
  );
  const low = data.stock.find((group) => group.name === "Kritis")?.value ?? 0;
  return (
    <>
      {live ? "Penjualan bengkel" : "Arsip penjualan"} {period} mencatat{" "}
      {number(data.transactions)} nota{live ? " lunas" : ""} dengan total{" "}
      {number(data.units)} unit barang dan jasa.{" "}
      <strong>Pendapatan mencapai {money(data.revenue)}</strong> dengan
      rata-rata {money(data.aov)} per nota. Setelah dikurangi harga pokok
      sebesar {money(data.cogs)},{" "}
      <strong>
        {data.grossProfit < 0 ? "rugi" : "laba"} kotor mencapai{" "}
        {money(Math.abs(data.grossProfit))}
      </strong>
      {data.revenue > 0 &&
        ` (margin ${number(Number(data.margin.toFixed(2)))}%)`}
      . Perhitungan ini belum mencakup ongkos montir dan biaya operasional.
      {category && (
        <>
          {" "}
          <strong>
            Kategori {category.name} menyumbang pendapatan terbesar
          </strong>
          , yaitu {money(category.value)}.
        </>
      )}
      {item && (
        <>
          {" "}
          {item.name} mencatat penjualan terbanyak dengan {number(item.units)}{" "}
          unit.
        </>
      )}
      {peak.value > 0 && (
        <>
          {" "}
          Waktu tersibuk tercatat pada pukul {peak.name} hingga{" "}
          {peak.name.slice(0, 2)}.59 WIB dengan {number(peak.value)} nota.
        </>
      )}
      {pair && (
        <>
          {" "}
          {pair.a.name} dan {pair.b.name} dibeli bersama pada{" "}
          {number(pair.count)} nota.
          {pair.count > 1 &&
            " Keduanya dapat dipertimbangkan untuk penawaran paket."}
        </>
      )}
      {data.negativeStock > 0 ? (
        <>
          {" "}
          Dalam rekonstruksi stok per {dateLabel(data.stockAsOf)},{" "}
          <strong>
            saldo {number(data.negativeStock)} jenis barang bernilai negatif
          </strong>
          . Periksa riwayat pergerakan stok sebelum merencanakan pembelian.
        </>
      ) : (
        low > 0 && (
          <>
            {" "}
            Pada {dateLabel(data.stockAsOf)},{" "}
            <strong>
              stok {number(low)} jenis barang mencapai atau berada di bawah
              batas minimum
            </strong>
            . Periksa jumlah fisiknya sebelum memesan kembali.
          </>
        )
      )}
    </>
  );
}

function subscribeMotion(callback: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
export function Analysis({
  selection,
  onChange,
}: {
  selection: AnalysisSelection;
  onChange: (next: AnalysisSelection) => void;
}) {
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => true,
  );
  const { data, open, revision, syncStatus } = useWorkshop();
  const { tab, source, from, to, category, status } = selection;
  const pool = useReadPool();
  const [version, setVersion] = useState(0);
  const liveRevision = source === "live" ? revision : 0;
  const needsReport = tab !== "restock";
  const query = new URLSearchParams({
    source,
    from,
    to,
    category,
    status,
  }).toString();
  const [report, setReport] = useState<{
    query: string;
    version: number;
    data?: Analytics;
    updatedAt?: string;
    error?: string;
  }>();
  const current = report?.query === query ? report : undefined;
  const updatedAt = needsReport && current?.updatedAt;
  // A live event may refresh the same figures. Only manual reloads and
  // changes to the selected period or filters should interrupt the display.
  const busy = needsReport && current?.version !== version;
  const error = busy ? "" : (current?.error ?? "");
  // Keep the chart layout while filters change, without mixing archive and live data.
  const analytics =
    current?.data ??
    (busy && report?.data?.source === source ? report.data : undefined);
  const overlap = archiveOverlap(from, to);
  const outsideArchive =
    source === "historical" && (from < archiveStart || to > archiveEnd);
  const filterError =
    !from || !to
      ? "Lengkapi tanggal awal dan akhir."
      : from > to
        ? "Tanggal akhir tidak boleh mendahului tanggal awal."
        : outsideArchive
          ? "Arsip tersedia dari 1 Januari 2024 sampai 31 Desember 2025. Pilih tanggal dalam periode tersebut."
          : "";

  type InsightResult = {
    paragraf: string;
    sumber_teks: "gemini" | "fallback";
    peringatan?: string | null;
  };
  const [insight, setInsight] = useState<
    (InsightResult & { key: string }) | null
  >(null);
  const [insightBusy, setInsightBusy] = useState(false);
  const [insightError, setInsightError] = useState("");
  const filterKey = [source, from, to, category, status, version].join("|");

  async function createInsight() {
    const key = filterKey;
    setInsightBusy(true);
    setInsightError("");
    try {
      const q = new URLSearchParams({ source, from, to, category, status });
      const result = await api<InsightResult>(`analytics/insight?${q}`, "POST");
      setInsight({ ...result, key });
    } catch (e) {
      setInsightError((e as Error).message);
    } finally {
      setInsightBusy(false);
    }
  }
  const shownInsight = insight?.key === filterKey ? insight : null;

  useEffect(() => {
    if (filterError || !needsReport) return;
    let active = true;
    const request = pool.acquire<Analytics>(
      "analytics?" + query,
      liveRevision,
      version > 0,
    );
    async function load() {
      try {
        const data = await request.promise;
        if (active) {
          setReport({
            data,
            query,
            version,
            updatedAt: new Date().toLocaleTimeString("id-ID", {
              timeZone: "Asia/Jakarta",
            }),
          });
        }
      } catch (e) {
        if (active) setReport({ query, version, error: (e as Error).message });
      }
    }
    void load();
    return () => {
      active = false;
      request.release();
    };
  }, [pool, query, version, liveRevision, filterError, needsReport]);
  return (
    <>
      <p className="small muted mb-4" role="status">
        {source === "live"
          ? syncStatus
          : "Arsip sintetis · referensi tetap 2024–2025"}
        {updatedAt ? ` · Dihitung ${updatedAt} WIB` : ""}
      </p>
      <div className="analysis-tabs row space-between flex-wrap">
        <div className="tabs">
          {[
            ["performance", "Kinerja bengkel"],
            ["restock", "Rekomendasi stok"],
            ["bundling", "Bundling"],
          ].map(([id, label]) => (
            <button
              key={id}
              className={tab === id ? "active" : ""}
              onClick={() => onChange({ ...selection, tab: id })}
            >
              {label}
            </button>
          ))}
        </div>
        <Button onClick={() => open({ kind: "assistant" })}>
          <Sparkles size={15} />
          Asisten bengkel
        </Button>
      </div>
      {tab === "restock" ? (
        <Restock />
      ) : (
        <>
          <div className="analytics-filters glass">
            <Field label="Sumber data">
              <select
                value={source}
                onChange={(e) => {
                  const next = e.target.value;
                  onChange({
                    ...selection,
                    source: next,
                    from:
                      next === "historical"
                        ? (overlap?.from ?? archiveStart)
                        : data.today.slice(0, 7) + "-01",
                    to:
                      next === "historical"
                        ? (overlap?.to ?? archiveEnd)
                        : data.today,
                    category: "",
                    status: "all",
                  });
                }}
              >
                <option value="historical">Arsip penjualan · 2024–2025</option>
                <option value="live">Operasional aplikasi</option>
              </select>
            </Field>
            <Field label="Dari tanggal">
              <DateInput
                value={from}
                min={source === "historical" ? archiveStart : undefined}
                max={
                  source === "historical" && (!to || to > archiveEnd)
                    ? archiveEnd
                    : to
                }
                onChange={(e) =>
                  onChange({ ...selection, from: e.target.value })
                }
              />
            </Field>
            <Field label="Sampai tanggal">
              <DateInput
                value={to}
                min={
                  source === "historical" && (!from || from < archiveStart)
                    ? archiveStart
                    : from
                }
                max={source === "historical" ? archiveEnd : undefined}
                onChange={(e) => onChange({ ...selection, to: e.target.value })}
              />
            </Field>
            <Field label="Kategori">
              <select
                value={category}
                onChange={(e) =>
                  onChange({ ...selection, category: e.target.value })
                }
              >
                <option value="">Semua kategori</option>
                {analytics?.categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            {source === "historical" && (
              <Field label="Status transaksi">
                <select
                  value={status}
                  onChange={(e) =>
                    onChange({ ...selection, status: e.target.value })
                  }
                >
                  <option value="all">
                    Semua status · sesuai referensi DS
                  </option>
                  <option value="lunas">Lunas saja</option>
                  <option value="selesai">Selesai saja</option>
                  <option value="pending">Menunggu saja</option>
                </select>
              </Field>
            )}
            <button
              className="icon-button"
              aria-label="Muat ulang analisis"
              disabled={Boolean(filterError) || busy}
              aria-busy={!filterError && busy}
              onClick={() => setVersion((v) => v + 1)}
            >
              <RefreshCw
                size={16}
                className={!filterError && busy ? "spin" : ""}
              />
            </button>
          </div>
          <FormError error={filterError || error} />
          {overlap && (source === "live" || outsideArchive) && (
            <div className="archive-suggestion glass">
              <p>
                {source === "live" &&
                  "Laporan ini hanya memuat nota lunas dari aplikasi. "}
                Arsip sintetis tim DS tersedia untuk {dateLabel(overlap.from)}
                {overlap.from !== overlap.to &&
                  ` sampai ${dateLabel(overlap.to)}`}
                .
              </p>
              <Button
                onClick={() =>
                  onChange({
                    ...selection,
                    source: "historical",
                    ...overlap,
                    category: "",
                    status: "all",
                  })
                }
              >
                Lihat arsip penjualan
              </Button>
            </div>
          )}
          {busy && !filterError && !analytics && (
            <LoadingRows label="Menghitung analisis sesuai filter…" />
          )}
          {busy && !filterError && analytics && (
            <p role="status" className="small muted mb-4">
              Menghitung analisis sesuai filter…
            </p>
          )}
          {analytics && !error && !filterError ? (
            <div
              aria-busy={busy}
              inert={busy}
              style={{ opacity: busy ? 0.55 : 1 }}
            >
              {tab === "bundling" ? (
                <Bundling analytics={analytics} />
              ) : (
                <>
                  <div className="analytics-kpis">
                    {[
                      [
                        "Total pendapatan",
                        money(analytics.revenue),
                        source === "live"
                          ? "Penjualan setelah diskon"
                          : "Subtotal detail arsip",
                      ],
                      [
                        "Total transaksi",
                        number(analytics.transactions),
                        "Nota unik",
                      ],
                      [
                        "Total unit terjual",
                        number(analytics.units),
                        "Jumlah barang & jasa",
                      ],
                      [
                        "Estimasi profit kotor",
                        money(analytics.grossProfit),
                        "Pendapatan − HPP",
                      ],
                      [
                        "Profit margin",
                        `${analytics.margin.toFixed(2).replace(".", ",")}%`,
                        "Profit kotor / pendapatan",
                      ],
                      [
                        "Rata-rata nilai transaksi",
                        money(analytics.aov),
                        "Pendapatan / jumlah nota",
                      ],
                    ].map(([label, value, caption]) => (
                      <article className="glass analytics-kpi" key={label}>
                        <p>{label}</p>
                        <strong title={value}>{value}</strong>
                        <small>{caption}</small>
                      </article>
                    ))}
                  </div>
                  <div className="row space-between small muted flex-wrap">
                    <span>
                      {source === "historical"
                        ? "DATA SINTETIS TIM DS"
                        : "DATA OPERASIONAL APLIKASI"}{" "}
                      · {dateLabel(from)} – {dateLabel(to)}
                    </span>
                    <span>
                      {analytics.transactions} nota unik · filter diterapkan ke
                      metrik penjualan
                    </span>
                  </div>
                  {!busy && (
                    <PeriodComparison
                      current={analytics}
                      query={query}
                      revision={liveRevision}
                    />
                  )}
                  {!analytics.transactions && (
                    <Empty
                      title="Tidak ada transaksi pada periode ini"
                      text={
                        source === "historical"
                          ? "Coba tanggal lain atau pilih semua kategori dan status nota."
                          : "Periksa tanggal pembayaran dan kategori nota yang sudah lunas."
                      }
                    />
                  )}
                  <div className="chart-grid">
                    <ChartCard
                      title="Pendapatan berdasarkan kategori"
                      subtitle="Total subtotal penjualan (Rp)"
                    >
                      <div className="chart tall">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={analytics.categoryRevenue}
                            layout="vertical"
                            margin={{ left: 0, right: 46, top: 10 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 5"
                              horizontal={false}
                              stroke="var(--chart-grid)"
                            />
                            <XAxis
                              type="number"
                              tickFormatter={compact}
                              tick={{ fontSize: 9 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              type="category"
                              dataKey="name"
                              width={95}
                              tick={{ fontSize: 9 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={tooltipStyle}
                              formatter={(v) => money(Number(v))}
                            />
                            <Bar
                              isAnimationActive={!reducedMotion}
                              animationDuration={350}
                              dataKey="value"
                              name="Pendapatan"
                              fill={COLORS[0]}
                              radius={[0, 3, 3, 0]}
                              maxBarSize={16}
                            >
                              {magnitudeCells(
                                analytics.categoryRevenue,
                                (row) => row.value,
                              )}
                              <LabelList
                                dataKey="value"
                                position="right"
                                formatter={(v) => compact(Number(v))}
                                className="chart-value-label"
                              />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </ChartCard>
                    <ChartCard
                      title="Top 10 fast-moving items"
                      subtitle="Peringkat berdasarkan jumlah unit, digabung menurut ID barang"
                    >
                      <div className="chart tall">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={analytics.topItems}
                            layout="vertical"
                            margin={{ right: 38, top: 10 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 5"
                              horizontal={false}
                              stroke="var(--chart-grid)"
                            />
                            <XAxis
                              type="number"
                              tick={{ fontSize: 9 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              type="category"
                              dataKey="name"
                              width={105}
                              tick={{ fontSize: 9 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip contentStyle={tooltipStyle} />
                            <Bar
                              isAnimationActive={!reducedMotion}
                              animationDuration={350}
                              dataKey="units"
                              name="Unit"
                              fill={COLORS[0]}
                              radius={[0, 3, 3, 0]}
                              maxBarSize={16}
                            >
                              {magnitudeCells(
                                analytics.topItems,
                                (row) => row.units,
                              )}
                              <LabelList
                                dataKey="units"
                                position="right"
                                formatter={(v) => number(Number(v))}
                                className="chart-value-label"
                              />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </ChartCard>
                    <ChartCard
                      title="Proporsi status stok gudang"
                      subtitle={`Posisi stok per ${dateLabel(analytics.stockAsOf)} · tidak mengikuti filter tanggal`}
                    >
                      <div className="chart stock-donut">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              isAnimationActive={!reducedMotion}
                              animationDuration={350}
                              data={analytics.stock}
                              dataKey="value"
                              nameKey="name"
                              innerRadius="62%"
                              outerRadius="88%"
                              paddingAngle={1}
                              stroke="none"
                            >
                              {analytics.stock.map((s, i) => (
                                <Cell
                                  key={s.name}
                                  fillOpacity={chartOpacity(
                                    s.value,
                                    Math.max(
                                      ...analytics.stock.map(
                                        (row) => row.value,
                                      ),
                                    ),
                                  )}
                                  fill={
                                    i === 0
                                      ? "var(--chart-orange)"
                                      : "var(--chart-blue)"
                                  }
                                />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={tooltipStyle} />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="donut-center">
                          <strong>
                            {(
                              (analytics.stock[0].value /
                                (analytics.stock.reduce(
                                  (sum, item) => sum + item.value,
                                  0,
                                ) || 1)) *
                              100
                            ).toLocaleString("id-ID", {
                              maximumFractionDigits: 1,
                            })}
                            %
                          </strong>
                          <small>stok kritis</small>
                        </div>
                      </div>
                      <div className="chart-key justify-center">
                        {analytics.stock.map((s, i) => (
                          <span key={s.name}>
                            <i
                              style={{
                                background:
                                  i === 0
                                    ? "var(--chart-orange)"
                                    : "var(--chart-blue)",
                              }}
                            />
                            {s.name}: {s.value}
                          </span>
                        ))}
                      </div>
                      {analytics.negativeStock > 0 && (
                        <p className="chart-summary">
                          {analytics.negativeStock} saldo historis negatif.
                          Tidak dipakai sebagai stok operasional.
                        </p>
                      )}
                    </ChartCard>
                    <ChartCard
                      title="Tren pemasukan dan pengeluaran bulanan"
                      subtitle="Pengeluaran mencakup operasional, ongkos, dan pembelian stok"
                    >
                      <div className="chart-key">
                        <span>
                          <i style={{ background: COLORS[0] }} />
                          Pemasukan penjualan
                        </span>
                        <span>
                          <i style={{ background: "var(--chart-orange)" }} />
                          Pengeluaran
                        </span>
                      </div>
                      <div className="chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart
                            data={analytics.months}
                            margin={{ left: -20, right: 6 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 5"
                              vertical={false}
                              stroke="var(--chart-grid)"
                            />
                            <XAxis
                              dataKey="name"
                              tick={{ fontSize: 8 }}
                              tickFormatter={(m) =>
                                new Date(
                                  String(m) + "-01T12:00:00Z",
                                ).toLocaleDateString("id-ID", {
                                  month: "short",
                                  year: "2-digit",
                                  timeZone: "Asia/Jakarta",
                                })
                              }
                              axisLine={false}
                              tickLine={false}
                              minTickGap={14}
                              angle={-35}
                              textAnchor="end"
                              height={48}
                            />
                            <YAxis
                              tickFormatter={compact}
                              domain={lineDomain}
                              tick={{ fontSize: 9 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={tooltipStyle}
                              formatter={(v) => money(Number(v))}
                            />
                            <Line
                              isAnimationActive={!reducedMotion}
                              animationDuration={350}
                              type="linear"
                              dataKey="income"
                              name="Pemasukan"
                              stroke={COLORS[0]}
                              strokeWidth={2}
                              dot={magnitudeDots(
                                Math.max(
                                  0,
                                  ...analytics.months.flatMap((m) => [
                                    m.income,
                                    m.expense,
                                  ]),
                                ),
                                COLORS[0],
                              )}
                            />
                            <Line
                              isAnimationActive={!reducedMotion}
                              animationDuration={350}
                              type="linear"
                              dataKey="expense"
                              name="Pengeluaran"
                              stroke="var(--chart-orange)"
                              strokeWidth={2}
                              dot={magnitudeDots(
                                Math.max(
                                  0,
                                  ...analytics.months.flatMap((m) => [
                                    m.income,
                                    m.expense,
                                  ]),
                                ),
                                "var(--chart-orange)",
                              )}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                      <p className="chart-summary">{analytics.expenseScope}</p>
                    </ChartCard>
                    <ChartCard
                      title="Jumlah transaksi per hari operasional"
                      subtitle="Jumlah nota unik menurut hari dalam minggu"
                    >
                      <div className="chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={analytics.weekdays.filter(
                              (d, i) => i < 6 || d.value,
                            )}
                            margin={{ left: -20, top: 20, right: 6 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 5"
                              vertical={false}
                              stroke="var(--chart-grid)"
                            />
                            <XAxis
                              dataKey="name"
                              tickFormatter={(v) => String(v).slice(0, 3)}
                              tick={{ fontSize: 10 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              tick={{ fontSize: 9 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip contentStyle={tooltipStyle} />
                            <Bar
                              isAnimationActive={!reducedMotion}
                              animationDuration={350}
                              dataKey="value"
                              name="Nota"
                              fill={COLORS[0]}
                              radius={[4, 4, 0, 0]}
                              maxBarSize={32}
                            >
                              {magnitudeCells(
                                analytics.weekdays.filter(
                                  (d, i) => i < 6 || d.value,
                                ),
                                (row) => row.value,
                              )}
                              <LabelList
                                dataKey="value"
                                position="top"
                                className="chart-value-label"
                              />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </ChartCard>
                    <ChartCard
                      title="Pola kesibukan bengkel berdasarkan jam"
                      subtitle="Waktu transaksi dalam WIB"
                    >
                      <div className="chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart
                            data={analytics.hours}
                            margin={{ left: -22, right: 8 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 5"
                              vertical={false}
                              stroke="var(--chart-grid)"
                            />
                            <XAxis
                              dataKey="name"
                              tick={{ fontSize: 9 }}
                              axisLine={false}
                              tickLine={false}
                              minTickGap={22}
                            />
                            <YAxis
                              tick={{ fontSize: 9 }}
                              axisLine={false}
                              tickLine={false}
                              domain={lineDomain}
                            />
                            <Tooltip contentStyle={tooltipStyle} />
                            <Line
                              isAnimationActive={!reducedMotion}
                              animationDuration={350}
                              dataKey="value"
                              name="Nota"
                              stroke="var(--chart-orange)"
                              strokeWidth={2}
                              dot={magnitudeDots(
                                Math.max(
                                  0,
                                  ...analytics.hours.map((h) => h.value),
                                ),
                                "var(--chart-orange)",
                              )}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </ChartCard>
                    <ChartCard
                      title="Matriks pembelian bersama barang dan jasa"
                      subtitle="Item dari pasangan terkuat · jumlah nota bersama · diagonal dikosongkan"
                      wide
                    >
                      <Heatmap analytics={analytics} />
                    </ChartCard>
                    <article className="glass insight-card">
                      <h3>
                        <Sparkles size={17} className="text-accent" />
                        Key Insight
                      </h3>
                      <InsightSummary
                        key={JSON.stringify([
                          source,
                          from,
                          to,
                          category,
                          status,
                          version,
                          liveRevision,
                        ])}
                        analytics={analytics}
                        query={
                          new URLSearchParams({
                            source,
                            from,
                            to,
                            category,
                            status,
                          })
                        }
                      />
                      <Button
                        className="mt-3 full"
                        onClick={() => open({ kind: "assistant" })}
                      >
                        <Sparkles size={15} />
                        Tanyakan ke asisten
                      </Button>
                    </article>
                  </div>
                  <details className="glass p-5 data-note">
                    <summary>Lihat angka grafik dalam tabel</summary>
                    <div
                      className="table-wrapper"
                      tabIndex={0}
                      aria-label="Tabel dapat digeser horizontal"
                    >
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Bulan</th>
                            <th className="numeric">Pemasukan</th>
                            <th className="numeric">Pengeluaran</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.months.map((m) => (
                            <tr key={m.name}>
                              <td>{m.name}</td>
                              <td className="numeric">{money(m.income)}</td>
                              <td className="numeric">{money(m.expense)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {[
                      {
                        title: "Pendapatan kategori (Rp)",
                        rows: analytics.categoryRevenue.map((r) => [
                          r.name,
                          money(r.value),
                        ]),
                      },
                      {
                        title: "Top 10 barang / jasa (unit)",
                        rows: analytics.topItems.map((r) => [
                          r.name,
                          number(r.units),
                        ]),
                      },
                      {
                        title: "Status stok (barang)",
                        rows: analytics.stock.map((r) => [
                          r.name,
                          number(r.value),
                        ]),
                      },
                      {
                        title: "Hari operasional (nota)",
                        rows: analytics.weekdays.map((r) => [
                          r.name,
                          number(r.value),
                        ]),
                      },
                      {
                        title: "Jam operasional WIB (nota)",
                        rows: analytics.hours.map((r) => [
                          r.name,
                          number(r.value),
                        ]),
                      },
                    ].map((group) => (
                      <div
                        key={group.title}
                        className="table-wrapper mt-5"
                        tabIndex={0}
                        aria-label={group.title}
                      >
                        <table className="data-table">
                          <caption className="align-left">
                            {group.title}
                          </caption>
                          <thead>
                            <tr>
                              <th>Kategori</th>
                              <th className="numeric">Nilai</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.rows.map(([label, value]) => (
                              <tr key={label}>
                                <td>{label}</td>
                                <td className="numeric">{value}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </details>
                </>
              )}
              <details className="data-note" open>
                <summary>Sumber, definisi, dan batasan perhitungan</summary>
                <ul>
                  {analytics.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                  <li>
                    Warna yang lebih pekat menunjukkan nilai yang lebih tinggi
                    pada grafik yang sama. Angka tepat tersedia di tabel data.
                  </li>
                  <li>
                    Stok menunjukkan posisi terkini. Filter kategori berlaku
                    pada stok, sedangkan filter tanggal berlaku pada transaksi.
                  </li>
                  <li>
                    Bundling memakai kemunculan bersama per nota. Satu item
                    dihitung maksimal sekali dalam satu pasangan.
                  </li>
                </ul>
              </details>
            </div>
          ) : (
            !busy &&
            !filterError &&
            !error && (
              <Empty
                title="Analisis belum tersedia"
                text="Muat ulang untuk mencoba kembali."
              />
            )
          )}
        </>
      )}
    </>
  );
}
function InsightSummary({
  analytics,
  query,
}: {
  analytics: Analytics;
  query: URLSearchParams;
}) {
  const [result, setResult] = useState<KeyInsight | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    setBusy(true);
    setError("");
    try {
      setResult(await api<KeyInsight>(`analytics/insight?${query}`, "POST"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="insight-summary" aria-live="polite">
        {result?.paragraf ? (
          result.paragraf
            .replace(/Rp\s+(?=\d)/g, "Rp")
            .split(/\*\*(.+?)\*\*/g)
            .map((part, index) =>
              index % 2 ? <strong key={index}>{part}</strong> : part,
            )
        ) : (
          <SalesInsight data={analytics} />
        )}
      </p>
      {result && (
        <small className="muted">
          {result.sumber_teks === "gemini"
            ? "Ringkasan AI"
            : "Ringkasan otomatis"}
          {result.peringatan ? " · " + result.peringatan : ""}
        </small>
      )}
      <FormError error={error} />
      <Button
        className="mt-6 full"
        disabled={!analytics.transactions}
        busy={busy}
        onClick={generate}
      >
        <Sparkles size={15} />
        {busy ? "Menyusun ringkasan…" : "Buat ringkasan dengan AI"}
      </Button>
    </>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
  wide,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <section
      className={`glass chart-card ${wide ? "wide" : ""}`}
      aria-label={title}
    >
      <h3>{title}</h3>
      <p className="chart-subtitle">{subtitle}</p>
      {children}
    </section>
  );
}

function BoldText({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\*\*(.+?)\*\*/g)
        .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
    </>
  );
}

function Heatmap({ analytics }: { analytics: Analytics }) {
  const max = Math.max(
    1,
    ...analytics.matrix.flatMap((r) =>
      r.cells.filter((_, i) => analytics.matrix[i]?.name !== r.name),
    ),
  );
  return (
    <div
      className="table-wrapper"
      tabIndex={0}
      aria-label="Tabel dapat digeser horizontal"
    >
      <table className="heatmap">
        <caption className="heatmap-caption">
          Top {analytics.matrix.length} item · jumlah nota pasangan item
        </caption>
        <thead>
          <tr>
            <th>Item</th>
            {analytics.matrix.map((r, i) => (
              <th className="top-label" key={i} title={r.name}>
                {r.name.slice(0, 20)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {analytics.matrix.map((r, i) => (
            <tr key={i}>
              <th>{r.name}</th>
              {r.cells.map((v, j) => (
                <td
                  key={j}
                  title={`${r.name} + ${analytics.matrix[j].name}: ${v} nota`}
                  style={{
                    background:
                      i === j
                        ? "#b9b0cf33"
                        : `rgba(211, 115, 87, ${v ? 0.14 + Math.min(1, v / max) * 0.55 : 0.04})`,
                  }}
                >
                  {v || "–"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Restock() {
  const { data, open } = useWorkshop();
  const items = data.products
    .filter((p) => p.stock <= p.minStock)
    .sort((a, b) => a.stock - b.stock);
  const [selected, setSelected] = useState("");
  const [mobile, setMobile] = useState(false);
  const item = items.find((p) => p.id === selected) ?? items[0];
  const need = (stock: number, min: number) => Math.max(1, min * 2 - stock);
  return (
    <>
      <div
        className="kpi-grid"
        tabIndex={0}
        aria-label="Ringkasan indikator, geser untuk melihat semua"
      >
        <Kpi
          label="Perlu pengadaan"
          value={items.length}
          caption="Barang di bawah / sama dengan minimum"
          icon={<Boxes size={16} />}
        />
        <Kpi
          label="Stok sudah habis"
          value={items.filter((p) => !p.stock).length}
          caption="Prioritaskan pemeriksaan fisik"
          icon={<Package size={16} />}
        />
        <Kpi
          label="Estimasi biaya beli"
          value={money(
            items.reduce(
              (n, p) => n + need(p.stock, p.minStock) * p.buyPrice,
              0,
            ),
          )}
          caption="Harga beli terakhir / rata-rata"
          icon={<Wallet size={16} />}
        />
        <Kpi
          label="Metode rekomendasi"
          value="Aturan stok"
          caption="Target = 2 × stok minimum"
          icon={<TrendingUp size={16} />}
        />
      </div>
      <div className="info-box mt-6 mb-5">
        <Info size={18} />
        <p>
          Rekomendasi ini memakai batas minimum stok operasional, bukan model
          prediksi. Konfirmasi stok fisik dan harga supplier sebelum mencatat
          barang masuk.
        </p>
      </div>
      <section className="ink-panel workspace-panel">
        <div className="panel-topline">
          <h2>Prioritas pengadaan stok</h2>
          <Badge tone="inverse">Dihitung dari data aplikasi</Badge>
        </div>
        {item ? (
          <div className={`master-detail ${mobile ? "has-selection" : ""}`}>
            <div className="master-list">
              {items.map((p) => (
                <button
                  key={p.id}
                  className={`master-row ${p.id === item.id ? "active" : ""}`}
                  onClick={() => {
                    setSelected(p.id);
                    setMobile(true);
                  }}
                >
                  <span className="product-icon">
                    <Package size={19} />
                  </span>
                  <div className="grow">
                    <strong>{p.name}</strong>
                    <small>
                      {p.location} · minimum {p.minStock}
                    </small>
                  </div>
                  <Badge tone={p.stock ? "warning" : "danger"}>
                    {p.stock ? `Sisa ${p.stock}` : "Habis"}
                  </Badge>
                </button>
              ))}
            </div>
            <article className="violet-panel detail-panel">
              <button
                className="mobile-detail-back"
                onClick={() => setMobile(false)}
              >
                <ArrowLeft size={14} />
                Kembali ke rekomendasi
              </button>
              <span className="eyebrow">
                REKOMENDASI BERBASIS BATAS MINIMUM
              </span>
              <h2 className="mt-3">{item.name}</h2>
              <p className="text-white/70 small mt-2">
                {item.sku} · {item.category} · {item.location}
              </p>
              <div className="detail-cards">
                <div className="detail-card">
                  <strong>{item.stock}</strong>
                  <small>Stok tersedia</small>
                </div>
                <div className="detail-card">
                  <strong>{need(item.stock, item.minStock)}</strong>
                  <small>Saran pembelian (unit)</small>
                </div>
                <div className="detail-card">
                  <strong>
                    {item.stock + need(item.stock, item.minStock)}
                  </strong>
                  <small>Stok setelah pembelian</small>
                </div>
              </div>
              <p className="small text-white/80 leading-7">
                Target persediaan adalah dua kali batas minimum. Jumlah dapat
                disesuaikan saat mencatat barang yang benar-benar diterima dari
                supplier.
              </p>
              <div className="detail-bottom">
                <div className="detail-total">
                  <small>Estimasi biaya pengadaan</small>
                  <strong>
                    {money(need(item.stock, item.minStock) * item.buyPrice)}
                  </strong>
                </div>
                <Button
                  variant="light"
                  onClick={() => open({ kind: "receive", product: item })}
                >
                  <PackagePlus size={16} />
                  Catat barang masuk
                </Button>
              </div>
            </article>
          </div>
        ) : (
          <Empty
            title="Stok berada di atas batas minimum"
            text="Rekomendasi baru muncul saat persediaan perlu ditambah."
          />
        )}
      </section>
    </>
  );
}
function Bundling({ analytics }: { analytics: Analytics }) {
  const { data } = useWorkshop();
  const [selected, setSelected] = useState(0);
  const [mobile, setMobile] = useState(false);
  const pair = analytics.topPairs[selected] ?? analytics.topPairs[0];
  if (!pair)
    return (
      <Empty
        title="Belum ada pasangan item"
        text="Bundling membutuhkan nota yang memuat minimal dua item berbeda."
      />
    );
  const purchasable = data.products.filter((p) =>
    [pair.a.id, pair.b.id].includes(p.id),
  );
  return (
    <>
      <section className="ink-panel workspace-panel">
        <div className="panel-topline">
          <h2>Peluang bundling barang</h2>
          <Badge tone="inverse">Frekuensi pembelian bersama</Badge>
        </div>
        <div className={`master-detail ${mobile ? "has-selection" : ""}`}>
          <div className="master-list">
            {analytics.topPairs.map((p, i) => (
              <button
                key={`${p.a.id}-${p.b.id}`}
                className={`master-row ${pair === p ? "active" : ""}`}
                onClick={() => {
                  setSelected(i);
                  setMobile(true);
                }}
              >
                <span className="product-icon">
                  <Link2 size={19} />
                </span>
                <div className="grow">
                  <strong>{p.a.name}</strong>
                  <small>+ {p.b.name}</small>
                </div>
                <Badge tone="inverse">{p.count} nota</Badge>
              </button>
            ))}
          </div>
          <article className="violet-panel detail-panel">
            <button
              className="mobile-detail-back"
              onClick={() => setMobile(false)}
            >
              <ArrowLeft size={14} />
              Kembali ke pasangan
            </button>
            <span className="eyebrow">ITEM YANG SERING DIBELI BERSAMA</span>
            <h2 className="mt-3">
              {pair.a.name}
              <span className="text-white/50 mx-2">+</span>
              {pair.b.name}
            </h2>
            <div className="detail-cards">
              <div className="detail-card">
                <strong>{pair.count}</strong>
                <small>Nota berisi kedua item</small>
              </div>
              <div className="detail-card">
                <strong>{pair.confidence.toFixed(1).replace(".", ",")}%</strong>
                <small>Confidence A → B</small>
              </div>
              <div className="detail-card">
                <strong>{pair.support.toFixed(2).replace(".", ",")}%</strong>
                <small>Persentase seluruh nota</small>
              </div>
            </div>
            <p className="small text-white/80 leading-7">
              Peluang ini menunjukkan proporsi nota yang membeli item A dan juga
              item B. Gunakan sebagai petunjuk penawaran, bukan jaminan hasil
              penjualan.
            </p>
            <div className="detail-bottom">
              <p className="small text-white/80">
                Harga mengikuti katalog saat ini.
                <br />
                Diskon paket diatur pada nota.
              </p>
              {purchasable.length === 2 ? (
                <Link
                  className="button light"
                  href={`/kasir?buat=1&bundle=${pair.a.id},${pair.b.id}`}
                >
                  Buat nota paket <ArrowUpRight size={15} />
                </Link>
              ) : (
                <Badge tone="inverse">Pasangan belum lengkap di katalog</Badge>
              )}
            </div>
          </article>
        </div>
      </section>
      <div className="glass chart-card mt-6">
        <h3>Matriks keterkaitan item</h3>
        <p className="chart-subtitle">
          Pasangan 12 item teratas sesuai filter aktif
        </p>
        <Heatmap analytics={analytics} />
      </div>
    </>
  );
}
