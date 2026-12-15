"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { availability, workLabels, type WorkStage } from "@/lib/service-work";
import { useState } from "react";
import {
  Wrench,
  UsersRound,
  CalendarDays,
  Search,
  ArrowLeft,
  Banknote,
  Pencil,
} from "lucide-react";
import { useWorkshop } from "./workshop";
import {
  DateInput,
  Kpi,
  Badge,
  Button,
  Empty,
  FormError,
  Pagination,
  Field,
} from "./ui";
import { money, initials, dateLabel } from "@/lib/format";
import { cycleLabels } from "@/lib/payroll";
import type { Mechanic, Serialized } from "@/lib/types";
import type { payrollQuote, payrollHistory } from "@/backend/payroll-query";
import { useQuery } from "./use-query";
import { api } from "@/lib/client";
import type { openServiceWork } from "@/backend/services";
export function Mechanics() {
  const { data, user, open } = useWorkshop();
  const [query, setQuery] = useState("");
  const [cycle, setCycle] = useState("all");
  const [active, setActive] = useState("active");
  const requested = useSearchParams().get("montir");
  const [selection, setSelection] = useState({
    requested,
    id: requested ?? "",
  });
  const selected =
    selection.requested === requested ? selection.id : (requested ?? "");
  const [mobile, setMobile] = useState(false);
  const canReadPay = user.role !== "CASHIER";
  const mechanics = data.mechanics.filter(
    (m) =>
      m.name.toLowerCase().includes(query.toLowerCase()) &&
      (cycle === "all" || m.payCycle === cycle) &&
      (active === "all" || m.active === (active === "active")),
  );
  const mechanic = mechanics.find((m) => m.id === selected) ?? mechanics[0];
  if (user.role === "MECHANIC") {
    const profile = data.mechanics[0];
    if (!profile)
      return (
        <Empty
          title="Profil montir belum dihubungkan"
          text="Hubungi pemilik agar akun Anda terhubung dengan profil pekerjaan."
        />
      );
    return (
      <>
        <ServiceWork mechanic={profile} />
        <section id="ongkos" className="ink-panel workspace-panel">
          <div className="panel-topline">
            <h2>Ongkos saya</h2>
            <span>{profile.name}</span>
          </div>
          <article className="violet-panel detail-panel">
            <PayrollDetail mechanic={profile} />
          </article>
        </section>
        <PayrollLedger />
      </>
    );
  }
  return (
    <>
      <div
        className="kpi-grid"
        tabIndex={0}
        aria-label="Ringkasan montir, geser untuk melihat semua"
      >
        <Kpi
          label="Tim montir aktif"
          value={data.mechanics.filter((m) => m.active).length}
          caption="Profil kerja terdaftar"
          icon={<UsersRound size={16} />}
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
          label="Pekerjaan pada nota lunas"
          value={data.mechanics.reduce((n, m) => n + m.lines.length, 0)}
          caption={`Hari ini · ${dateLabel(data.today)}`}
          icon={<Wrench size={16} />}
        />
        <Kpi
          label="Profil dalam daftar"
          value={mechanics.length}
          caption="Mengikuti pencarian dan filter"
          icon={<UsersRound size={16} />}
        />
        <Kpi
          label={canReadPay ? "Siklus pembayaran" : "Tanggal operasional"}
          value={
            canReadPay ? "Harian / Mingguan / Bulanan" : dateLabel(data.today)
          }
          caption={
            canReadPay
              ? "Minimum disepakati per profil"
              : "Pemilik mengelola pembayaran ongkos"
          }
          icon={<CalendarDays size={16} />}
        />
      </div>
      <div className="filter-bar">
        <div className="filter-label">Daftar montir</div>
        <div className="search-box">
          <Search size={16} />
          <input
            aria-label="Cari montir"
            placeholder="Cari nama montir"
            value={query}
            maxLength={80}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {canReadPay && (
          <div className="filter-control">
            <select
              aria-label="Siklus ongkos"
              value={cycle}
              onChange={(e) => setCycle(e.target.value)}
            >
              <option value="all">Semua siklus</option>
              {Object.entries(cycleLabels).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        )}
        {user.role === "OWNER" && (
          <div className="filter-control">
            <select
              aria-label="Status profil montir"
              value={active}
              onChange={(e) => setActive(e.target.value)}
            >
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
              <option value="all">Semua profil</option>
            </select>
          </div>
        )}
        <Button
          onClick={() => {
            setQuery("");
            setCycle("all");
            setActive("active");
            setSelection({ requested, id: "" });
          }}
        >
          Atur ulang
        </Button>
      </div>
      <section className="ink-panel workspace-panel">
        <div className="panel-topline">
          <h2>Tim bengkel · {mechanics.length} montir</h2>
          <span className="small text-white/70">Profil & pekerjaan</span>
        </div>
        {mechanic ? (
          <div className={`master-detail ${mobile ? "has-selection" : ""}`}>
            <div className="master-list">
              {mechanics.map((m) => (
                <button
                  className={`master-row ${mechanic.id === m.id ? "active" : ""}`}
                  key={m.id}
                  onClick={() => {
                    setSelection({ requested, id: m.id });
                    setMobile(true);
                  }}
                >
                  <span className="avatar">{initials(m.name)}</span>
                  <div className="grow">
                    <strong>{m.name}</strong>
                    <small>
                      {m.specialty} · {availability(m.workload)}
                    </small>
                  </div>
                  <Badge tone={m.active ? "info" : "warning"}>
                    {m.active
                      ? canReadPay
                        ? cycleLabels[m.payCycle]
                        : "Aktif"
                      : "Nonaktif"}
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
                Kembali ke daftar montir
              </button>
              <div className="mechanic-profile">
                <span className="avatar large">{initials(mechanic.name)}</span>
                <div>
                  <span className="eyebrow">PROFIL MONTIR</span>
                  <h2>{mechanic.name}</h2>
                  <p>{mechanic.specialty}</p>
                </div>
                {user.role === "OWNER" && (
                  <Button
                    variant="light"
                    onClick={() => open({ kind: "mechanic", mechanic })}
                  >
                    <Pencil size={14} />
                    Ubah profil
                  </Button>
                )}
              </div>
              {canReadPay ? (
                <PayrollDetail key={mechanic.id} mechanic={mechanic} />
              ) : (
                <>
                  <h3>Pekerjaan pada nota lunas hari ini</h3>
                  <div className="timeline-list">
                    {mechanic.lines.map((l) => (
                      <div key={l.id} className="timeline-entry">
                        <strong>{l.name}</strong>
                        <p>
                          {l.sale.number} · {l.difficulty}
                        </p>
                      </div>
                    ))}
                  </div>
                  {!mechanic.lines.length && (
                    <p className="small">
                      Belum ada pekerjaan pada nota lunas hari ini.
                    </p>
                  )}
                </>
              )}
            </article>
          </div>
        ) : (
          <Empty
            title="Tidak ada montir pada filter ini"
            text="Ubah pencarian atau status untuk melihat profil lain."
          />
        )}
      </section>
      {mechanic && <ServiceWork key={mechanic.id} mechanic={mechanic} />}
      {canReadPay && <PayrollLedger />}
    </>
  );
}
export function ServiceWork({ mechanic }: { mechanic: Mechanic }) {
  const { revision, refreshAfterSave, user } = useWorkshop();
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const result = useQuery<Awaited<ReturnType<typeof openServiceWork>>>(
    `mechanics/${mechanic.id}/work?page=${page}`,
    revision,
  );
  async function advance(id: string, progress: WorkStage) {
    setPending(true);
    setError("");
    try {
      await api(`work/${id}`, "PATCH", { progress });
      await refreshAfterSave();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <section
      id="pekerjaan"
      className="glass p-5 stack service-queue"
      aria-label="Pekerjaan servis"
    >
      <h2>Pekerjaan servis {mechanic.name}</h2>
      <FormError error={error || result.error || ""} />
      {result.loading && <p role="status">Memuat pekerjaan servis…</p>}
      {result.data && !result.data.rows.length && (
        <p>
          {page === 1
            ? "Antrean kosong. Tugas baru dari kasir akan muncul di sini."
            : "Belum ada pekerjaan pada halaman ini."}
        </p>
      )}
      {result.data?.rows.map((job) => (
        <div className="row space-between flex-wrap gap-2" key={job.id}>
          <div>
            <strong>{job.name}</strong>
            <p className="small muted">
              {user.role === "MECHANIC" ? (
                job.sale.number
              ) : (
                <Link className="text-link" href={"/kasir?nota=" + job.sale.id}>
                  {job.sale.number}
                </Link>
              )}{" "}
              · {job.sale.plate || "Nomor kendaraan belum dicatat"} ·{" "}
              {workLabels[job.progress ?? "PENDING"]}
            </p>
          </div>
          {user.role !== "CASHIER" && job.progress !== "DONE" && (
            <div className="button-row">
              {job.progress === "PENDING" ? (
                <Button
                  variant="primary"
                  disabled={pending}
                  onClick={() => advance(job.id, "IN_PROGRESS")}
                >
                  Mulai pekerjaan
                </Button>
              ) : (
                <>
                  {job.progress === "IN_PROGRESS" && (
                    <Button
                      disabled={pending}
                      onClick={() => advance(job.id, "FINISHING")}
                    >
                      Tandai hampir selesai
                    </Button>
                  )}
                  <Button
                    disabled={pending}
                    onClick={() => advance(job.id, "PENDING")}
                  >
                    Tunda pekerjaan
                  </Button>
                  <Button
                    variant="primary"
                    disabled={pending}
                    onClick={() => advance(job.id, "DONE")}
                  >
                    Selesaikan pekerjaan
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      ))}
      {result.data && (page > 1 || result.data.count > 10) && (
        <Pagination
          page={page}
          pages={Math.max(1, Math.ceil(result.data.count / 10))}
          count={result.data.count}
          onChange={setPage}
        />
      )}
    </section>
  );
}
function PayrollDetail({ mechanic }: { mechanic: Mechanic }) {
  const { data, user, revision, open } = useWorkshop();
  const [date, setDate] = useState(data.today);
  const [workPage, setWorkPage] = useState(1);
  const result = useQuery<Serialized<Awaited<ReturnType<typeof payrollQuote>>>>(
    `mechanics/${mechanic.id}/quote?${new URLSearchParams({ date, workPage: String(workPage) })}`,
    revision,
  );
  const quote = result.data;
  return (
    <>
      <Field label="Tanggal dalam periode kerja">
        <DateInput
          value={date}
          max={data.today}
          required
          onChange={(e) => {
            setDate(e.target.value);
            setWorkPage(1);
          }}
        />
      </Field>
      <FormError error={result.error ?? ""} />
      {result.loading && (
        <p role="status" className="small py-5">
          Memuat rekap ongkos…
        </p>
      )}
      {quote && (
        <>
          <p className="small mt-3">
            {cycleLabels[quote.cycle]} · {dateLabel(quote.period.from)} -{" "}
            {dateLabel(quote.period.to)}
          </p>
          <div className="detail-cards">
            <div className="detail-card">
              <strong>{quote.workCount}</strong>
              <small>Pekerjaan pada nota lunas</small>
            </div>
            <div className="detail-card">
              <strong>{money(quote.earned)}</strong>
              <small>Total ongkos pekerjaan</small>
            </div>
            <div className="detail-card">
              <strong>{money(quote.adjustment)}</strong>
              <small>Penyesuaian minimum</small>
            </div>
          </div>
          <h3 className="text-xs">Rincian pekerjaan periode</h3>
          <div
            className="table-wrapper"
            tabIndex={0}
            aria-label="Tabel pekerjaan dapat digeser horizontal"
          >
            <table className="detail-table">
              <thead>
                <tr>
                  <th>Pekerjaan / nota</th>
                  <th>Tingkat</th>
                  <th>Ongkos</th>
                </tr>
              </thead>
              <tbody>
                {quote.work.map((l) => (
                  <tr key={l.id}>
                    <td>
                      {l.name}
                      <small className="block text-white/70">
                        {l.sale.number}
                      </small>
                    </td>
                    <td>{l.difficulty ?? "-"}</td>
                    <td>{money(l.wage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!quote.workCount && (
            <p className="small py-5">
              Belum ada pekerjaan pada nota lunas dalam periode ini.
            </p>
          )}
          <Pagination
            page={quote.workPage}
            pages={quote.workPages}
            count={quote.workCount}
            onChange={setWorkPage}
          />
          <div className="detail-bottom">
            <div className="detail-total">
              <small>
                {quote.payment
                  ? "Pembayaran tercatat pada periode ini"
                  : "Ongkos sebelum bonus"}
              </small>
              <strong>{money(quote.payment?.total ?? quote.total)}</strong>
            </div>
            {quote.payment ? (
              <Badge tone="success">Sudah dibayar</Badge>
            ) : user.role === "OWNER" ? (
              <Button
                variant="light"
                disabled={!quote.payable}
                onClick={() => open({ kind: "wage", mechanic, date })}
              >
                <Banknote size={17} />
                Bayar ongkos
              </Button>
            ) : (
              <p className="small">Pembayaran dilakukan oleh pemilik.</p>
            )}
          </div>
          {quote.reason && <p className="small mt-3">{quote.reason}</p>}
          {quote.payment &&
            (quote.payment.periodStart !== quote.period.from ||
              quote.payment.date !== quote.period.to) && (
              <p className="small mt-3">
                Terdapat pembayaran periode{" "}
                {dateLabel(quote.payment.periodStart)} -{" "}
                {dateLabel(quote.payment.date)}. Periksa riwayat sebelum
                mengganti siklus.
              </p>
            )}
        </>
      )}
    </>
  );
}
function PayrollLedger() {
  const { data, user, revision } = useWorkshop();
  const [mechanicId, setMechanicId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page) });
  if (mechanicId) params.set("mechanicId", mechanicId);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const result = useQuery<
    Serialized<Awaited<ReturnType<typeof payrollHistory>>>
  >(`payroll/history?${params}`, revision);
  return (
    <section className="glass table-card">
      <div className="panel-topline">
        <h2>Riwayat pembayaran ongkos</h2>
        <span className="muted small">
          Semua periode, 20 pembayaran per halaman
        </span>
      </div>
      <div className="filter-bar">
        {user.role === "OWNER" && (
          <select
            aria-label="Montir dalam riwayat"
            value={mechanicId}
            onChange={(e) => {
              setMechanicId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua montir</option>
            {data.mechanics.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
        <DateInput
          aria-label="Akhir periode kerja mulai tanggal"
          value={from}
          max={to || undefined}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
        />
        <DateInput
          aria-label="Akhir periode kerja sampai tanggal"
          value={to}
          min={from || undefined}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
        />
        <Button
          onClick={() => {
            setMechanicId("");
            setFrom("");
            setTo("");
            setPage(1);
          }}
        >
          Atur ulang
        </Button>
      </div>
      <FormError error={result.error ?? ""} />
      {result.loading && (
        <p role="status" className="small muted">
          Memuat pembayaran…
        </p>
      )}
      <div
        className="table-wrapper"
        tabIndex={0}
        aria-label="Tabel pembayaran dapat digeser horizontal"
      >
        <table className="data-table">
          <thead>
            <tr>
              <th>Periode kerja</th>
              <th>Montir</th>
              <th>Siklus</th>
              <th className="numeric">Ongkos kerja</th>
              <th className="numeric">Minimum</th>
              <th className="numeric">Bonus</th>
              <th className="numeric">Total dibayar</th>
              <th>Tanggal bayar</th>
            </tr>
          </thead>
          <tbody>
            {result.data?.items.map((w) => (
              <tr key={w.id}>
                <td>
                  {dateLabel(w.periodStart)} - {dateLabel(w.date)}
                </td>
                <td>{w.mechanic.name}</td>
                <td>{cycleLabels[w.cycle]}</td>
                <td className="numeric">{money(w.earned)}</td>
                <td className="numeric">{money(w.minimum)}</td>
                <td className="numeric">{money(w.bonus)}</td>
                <td className="numeric">{money(w.total)}</td>
                <td>{dateLabel(w.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!result.loading && !result.error && !result.data?.count && (
        <Empty
          title="Belum ada pembayaran ongkos"
          text="Pembayaran yang dikonfirmasi pemilik akan tampil di sini. Ubah filter untuk melihat periode lain."
        />
      )}
      <Pagination
        page={result.data?.page ?? 1}
        pages={result.data?.pages ?? 1}
        count={result.data?.count ?? 0}
        onChange={setPage}
        disabled={result.loading}
      />
    </section>
  );
}
