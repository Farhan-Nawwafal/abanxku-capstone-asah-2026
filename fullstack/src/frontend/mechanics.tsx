"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { availability, workLabels, type WorkStage } from "@/lib/service-work";
import { matchesWorkload } from "@/lib/workshop-handoff";
import { compareAssignments } from "@/lib/counter-review";
import { paymentSlip, payrollNeighbors } from "@/lib/workday";
import styles from "./workshop-handoff.module.css";
import { useRef, useState } from "react";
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
  Modal,
} from "./ui";
import { money, initials, dateLabel, timeLabel } from "@/lib/format";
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
  const [load, setLoad] = useState("all");
  const [active, setActive] = useState("active");
  const requested = useSearchParams().get("montir");
  const [selection, setSelection] = useState({
    requested,
    id: requested ?? "",
  });
  const selected =
    selection.requested === requested ? selection.id : (requested ?? "");
  const [mobile, setMobile] = useState(Boolean(requested));
  const canReadPay = user.role !== "CASHIER";
  const mechanics = data.mechanics.filter(
    (m) =>
      `${m.name} ${m.specialty}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (load === "all" || (m.active && matchesWorkload(m.workload, load))) &&
      (cycle === "all" || m.payCycle === cycle) &&
      (active === "all" || m.active === (active === "active")),
  );
  const mechanic = mechanics.find((m) => m.id === selected) ?? mechanics[0];
  const activeTeam = mechanics.filter((member) => member.active);
  const suggested =
    activeTeam.length > 1 ? activeTeam.sort(compareAssignments)[0] : undefined;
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
      <div className={`filter-bar ${styles.teamFilters}`}>
        <div className="filter-label">Daftar montir</div>
        <div className="search-box">
          <Search size={16} />
          <input
            aria-label="Cari montir"
            placeholder="Cari nama atau keahlian"
            value={query}
            maxLength={80}
            onChange={(e) => {
              setQuery(e.target.value);
              setMobile(false);
            }}
          />
        </div>
        <div className="filter-control">
          <select
            aria-label="Beban kerja montir"
            value={load}
            disabled={active === "inactive"}
            onChange={(e) => {
              setLoad(e.target.value);
              setMobile(false);
            }}
          >
            <option value="all">Semua beban kerja</option>
            <option value="available">Tersedia</option>
            <option value="waiting">Ada antrean</option>
            <option value="working">Sedang bekerja</option>
            <option value="finishing">Hampir selesai</option>
          </select>
        </div>
        {canReadPay && (
          <div className="filter-control">
            <select
              aria-label="Siklus ongkos"
              value={cycle}
              onChange={(e) => {
                setCycle(e.target.value);
                setMobile(false);
              }}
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
              onChange={(e) => {
                setActive(e.target.value);
                if (e.target.value === "inactive") setLoad("all");
                setMobile(false);
              }}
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
            setLoad("all");
            setMobile(false);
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
          {suggested ? (
            <button
              type="button"
              className="small min-h-11 text-left wrap-anywhere font-semibold text-white underline underline-offset-4"
              onClick={() => {
                setSelection({ requested, id: suggested.id });
                setMobile(true);
              }}
            >
              Beban teringan di daftar · {suggested.name}
            </button>
          ) : (
            <span className="small text-white/70">Profil & pekerjaan</span>
          )}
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
                      {m.specialty}
                      {m.active && ` · ${availability(m.workload)}`}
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
  const canAdvance = user.role !== "CASHIER";
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("all");
  const [invoice, setInvoice] = useState("");
  const [oldest, setOldest] = useState(false);
  const params = new URLSearchParams({ page: String(page) });
  if (stage !== "all") params.set("stage", stage);
  if (invoice) params.set("invoice", invoice);
  if (search.trim()) params.set("query", search.trim());
  if (oldest) params.set("order", "oldest");
  const result = useQuery<
    Serialized<Awaited<ReturnType<typeof openServiceWork>>>
  >(`mechanics/${mechanic.id}/work?${params}`, revision, search);
  const jobs = result.data?.rows ?? [];
  const invoices = new Map(jobs.map((job) => [job.sale.id, job.sale.number]));
  const filtered = Boolean(search.trim() || invoice) || stage !== "all";
  const pages = result.data?.pages ?? 1;
  const current = result.data?.page ?? page;
  const waiting = jobs.filter((job) => job.progress === "PENDING");
  const oldestWaiting = oldest ? waiting[0] : waiting.at(-1);
  const waitingRow = useRef<HTMLDivElement>(null);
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
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="min-w-0 wrap-anywhere">
          <h2>Pekerjaan servis {mechanic.name}</h2>
          <p className="small muted mt-1">
            {mechanic.workload.waiting} menunggu · {mechanic.workload.working}{" "}
            dikerjakan · {mechanic.workload.finishing} hampir selesai
          </p>
        </div>
        {mechanic.active && user.role !== "MECHANIC" && (
          <Link
            href={`/kasir?buat=1&montir=${encodeURIComponent(mechanic.id)}`}
            className="button secondary"
          >
            <Wrench size={15} />
            Buat nota servis
          </Link>
        )}
      </div>
      <FormError error={error || result.error || ""} />
      {result.loading && <p role="status">Memuat pekerjaan servis…</p>}
      {(jobs.length > 1 ||
        filtered ||
        oldest ||
        page > 1 ||
        result.loading ||
        result.error) && (
        <div className={styles.queueTools}>
          <div className="search-box">
            <Search size={16} aria-hidden />
            <input
              aria-label="Cari pekerjaan di seluruh antrean montir"
              type="search"
              placeholder="Jasa, nota, atau nomor kendaraan"
              maxLength={120}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <select
            aria-label="Status pekerjaan di seluruh antrean"
            value={stage}
            onChange={(e) => {
              setStage(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">Semua status</option>
            <option value="unfinished">Belum selesai</option>
            {Object.entries(workLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Urutan antrean servis"
            value={oldest ? "oldest" : "newest"}
            onChange={(e) => {
              setOldest(e.target.value === "oldest");
              setPage(1);
            }}
          >
            <option value="newest">Nota terbaru dahulu</option>
            <option value="oldest">Nota tertua dahulu</option>
          </select>
          {(invoice || (invoices.size > 1 && jobs.length > invoices.size)) && (
            <select
              aria-label="Fokus pada nota"
              value={invoice}
              onChange={(event) => {
                setInvoice(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua nota</option>
              {invoice && !invoices.has(invoice) && (
                <option value={invoice}>Nota terpilih</option>
              )}
              {[...invoices].map(([id, number]) => (
                <option key={id} value={id}>
                  {number}
                </option>
              ))}
            </select>
          )}
          {filtered && (
            <Button
              onClick={() => {
                setSearch("");
                setStage("all");
                setInvoice("");
                setPage(1);
              }}
            >
              Hapus filter
            </Button>
          )}
          {result.data && (filtered || result.data.count > 10) && (
            <small role="status" className="muted">
              {result.data.count} pekerjaan{" "}
              {filtered ? "sesuai filter" : "di seluruh antrean"}.
              {filtered &&
                !jobs.length &&
                " Hapus filter untuk melihat semua pekerjaan."}
            </small>
          )}
          {oldestWaiting && jobs.length > 1 && (
            <button
              type="button"
              className={`text-link ${styles.queueJump}`}
              onClick={() => {
                waitingRow.current?.focus({ preventScroll: true });
                waitingRow.current?.scrollIntoView({ block: "center" });
              }}
            >
              Ke nota tertua yang menunggu di halaman ini
            </button>
          )}
          {pages > 2 && (
            <button
              type="button"
              className={`text-link ${styles.queueJump}`}
              disabled={result.loading}
              onClick={() => {
                setPage(current === pages ? 1 : pages);
              }}
            >
              {current === pages ? "Ke halaman pertama" : "Ke halaman terakhir"}
            </button>
          )}
        </div>
      )}
      {result.data && !filtered && !jobs.length && (
        <p>Antrean kosong. Tugas baru dari kasir akan muncul di sini.</p>
      )}
      {jobs.map((job) => (
        <div
          className={`row space-between flex-wrap ${styles.task}`}
          key={job.id}
          ref={job === oldestWaiting ? waitingRow : undefined}
          tabIndex={-1}
        >
          <div className="min-w-0 wrap-anywhere">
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
              {job.progress ? workLabels[job.progress] : "Menunggu pemeriksaan"}
            </p>
            {job.sale.createdAt && (
              <p className="small muted">
                Nota dibuat {dateLabel(job.sale.createdAt)} ·{" "}
                {timeLabel(job.sale.createdAt)} WIB
              </p>
            )}
          </div>
          {job.progress === null && (
            <p className="small" role="status">
              Status servis belum tercatat. Periksa nota ini sebelum
              melanjutkan.
            </p>
          )}
          {canAdvance && job.progress && job.progress !== "DONE" && (
            <div className={`button-row ${styles.workActions}`}>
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
      {result.data && pages > 1 && (
        <Pagination
          page={current}
          pages={pages}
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
  const neighbors = quote && payrollNeighbors(quote.period, data.today);
  function selectDate(value: string) {
    setDate(value);
    setWorkPage(1);
  }
  return (
    <>
      <Field label="Tanggal dalam periode kerja">
        <DateInput
          value={date}
          max={data.today}
          required
          onChange={(e) => selectDate(e.target.value)}
        />
      </Field>
      <div className="button-row mt-3 flex-wrap">
        <Button
          variant="ghost"
          disabled={!neighbors}
          onClick={() => neighbors && selectDate(neighbors.previous)}
        >
          Periode sebelumnya
        </Button>
        <Button
          variant="ghost"
          disabled={!neighbors?.next}
          onClick={() => neighbors?.next && selectDate(neighbors.next)}
        >
          Periode berikutnya
        </Button>
        {date !== data.today && (
          <Button variant="ghost" onClick={() => selectDate(data.today)}>
            Hari ini
          </Button>
        )}
      </div>
      <FormError error={result.error ?? ""} />
      {result.loading && (
        <p role="status" className="small py-5">
          Memuat rekap ongkos…
        </p>
      )}
      {quote && (
        <>
          <p className="small mt-3" role="status">
            {cycleLabels[quote.cycle]} · {dateLabel(quote.period.from)} -{" "}
            {dateLabel(quote.period.to)}
          </p>
          {quote.pending > 0 && (
            <p className="small mt-2">
              {quote.pending} pekerjaan di nota belum lunas dari semua tanggal
              belum masuk perhitungan ongkos.
            </p>
          )}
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
                        {l.sale.paidAt && ` · ${dateLabel(l.sale.paidAt)}`}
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
  const { data, user, revision, notify } = useWorkshop();
  const [slip, setSlip] = useState("");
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
                  <button
                    className="text-link block py-2"
                    aria-label={`Lihat slip ${w.mechanic.name} hingga ${dateLabel(w.date)}`}
                    onClick={() => setSlip(paymentSlip(w))}
                  >
                    Lihat slip
                  </button>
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
      {slip && (
        <Modal
          title="Slip pembayaran ongkos"
          onClose={() => setSlip("")}
          description="Periksa nama dan periode sebelum menyerahkan slip kepada montir."
        >
          <p className="small whitespace-pre-wrap wrap-anywhere leading-7">
            {slip}
          </p>
          <div className="modal-footer">
            <Button onClick={() => setSlip("")}>Kembali</Button>
            <Button
              variant="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(slip);
                  notify("Slip ongkos disalin.");
                } catch {
                  notify("Pilih dan salin teks slip secara manual.", true);
                }
              }}
            >
              Salin slip
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
