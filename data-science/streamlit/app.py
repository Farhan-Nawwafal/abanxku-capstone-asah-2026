import streamlit as st
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from itertools import combinations
from collections import Counter
from datetime import datetime
from zoneinfo import ZoneInfo
from sqlalchemy import create_engine

# 1. Konfigurasi Halaman
st.set_page_config(
    page_title="Dasbor Kinerja Bengkel — Bengkel Terus Jaya Motor",
    page_icon="🔧",
    layout="wide",
    initial_sidebar_state="expanded"
)
st.markdown(
    """
    <style>
    [data-testid="stSidebar"],
    [data-testid="stSidebar"] > div:first-child {
    background-color: #F1E5F5 !important;
    }
    div[data-testid="stMetric"] {
        background: linear-gradient(135deg, #F7EFFA 0%, #FFF5EB 100%);
        border: 1.5px solid #D9B6E8;
        border-left: 4px solid #73008C;
        padding: 12px 10px;
        border-radius: 12px;
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
    }
    div[data-testid="stMetricValue"] > div {
        font-size: 1.15rem !important;
        white-space: nowrap;
    }
    div[data-testid="stMetricLabel"] > div {
        font-size: 0.85rem !important;
    }
    </style>
    """,
    unsafe_allow_html=True,
)

# 2. CSS Kustom: Nuansa Pastel Cerah & Batas Kotak (Card Style ala Data Studio)
st.markdown("""
<style>
    .block-container {
        padding-top: 1.4rem;
        padding-bottom: 2rem;
    }
    div[data-testid="metric-container"] {
        background-color: #F7EFFA;
        border: 1.5px solid #CFA8E0;
        border-radius: 14px;
        padding: 14px 18px;
        box-shadow: 0 4px 10px rgba(115, 0, 140, 0.08);
    }
    div[data-testid="stVerticalBlockBorderWrapper"] {
        background-color: #F7EFFA;
        border: 1.5px solid #CFA8E0 !important;
        border-radius: 16px !important;
        padding: 18px !important;
        box-shadow: 0 4px 12px rgba(115, 0, 140, 0.07);
    }
    div[data-testid="stMetricLabel"] p {
        font-weight: 600;
        color: #5A3B63;
        font-size: 0.85rem;
    }
    div[data-testid="stMetricValue"] div {
        font-weight: 700;
        color: #40005C;
        font-size: 1.32rem;
    }
</style>
""", unsafe_allow_html=True)

# 3. Fungsi Pemformatan Angka & Mata Uang (Sesuai EYD V)
def format_rupiah(nominal):
    if pd.isna(nominal):
        return "Rp0"
    tanda = "-" if nominal < 0 else ""
    angka = f"{abs(int(round(nominal))):,}".replace(",", ".")
    return f"{tanda}Rp{angka}"

def format_ribuan(angka):
    if pd.isna(angka):
        return "0"
    return f"{int(round(angka)):,}".replace(",", ".")

# 4. Memuat Dataset Bersih
@st.cache_data
def muat_data():
    df_master = pd.read_csv("df_master_bengkel.csv", sep=";")
    df_master["tanggal"] = pd.to_datetime(df_master["tanggal"])

    df_trx = pd.read_csv("transaksi_clean.csv")
    df_trx["tanggal"] = pd.to_datetime(df_trx["tanggal"])
    df_trx["created_at"] = pd.to_datetime(df_trx["created_at"])

    df_keluar = pd.read_csv("pengeluaran_clean.csv")
    df_keluar["tanggal"] = pd.to_datetime(df_keluar["tanggal"])

    df_beli = pd.read_csv("pembelian_stok_clean.csv")
    df_beli["tanggal"] = pd.to_datetime(df_beli["tanggal"])

    df_gaji = pd.read_csv("penggajian_montir_clean.csv")
    df_gaji["tanggal"] = pd.to_datetime(df_gaji["tanggal"])

    df_barang = pd.read_csv("barang_clean.csv")
    df_stok = pd.read_csv("pergerakan_stok_clean.csv")

    return df_master, df_trx, df_keluar, df_beli, df_gaji, df_barang, df_stok

df, df_trx, df_pengeluaran, df_pembelian, df_gaji_montir, df_barang, df_stok = muat_data()

# 4b. Data Baru dari Database Web (PostgreSQL)
INTERVAL_CEK = "5s"  # seberapa sering dasbor memeriksa data baru

@st.cache_resource
def koneksi_db():
    # URL disimpan di Secrets Streamlit; parameter ?schema=... milik Prisma dibuang
    url = st.secrets["DATABASE_URL"].split("?schema=")[0]
    url = url.replace("postgres://", "postgresql://", 1)
    return create_engine(url, pool_pre_ping=True)

def sidik_data():
    # Ringkasan kecil; nilainya berubah jika ada input, pembayaran, atau perubahan stok
    q = """
    SELECT
      (SELECT CONCAT(COUNT(*), '-', SUM(total), '-', MAX("paidAt")) FROM "Sale" WHERE status = 'PAID') AS jual,
      (SELECT CONCAT(COUNT(*), '-', SUM(amount)) FROM "CashEntry") AS kas,
      (SELECT CONCAT(COUNT(*), '-', SUM(stock), '-', SUM("minStock")) FROM "Product" WHERE active) AS stok
    """
    return "|".join(str(v) for v in pd.read_sql(q, koneksi_db()).iloc[0])

@st.cache_data(max_entries=3)
def muat_data_live(sidik):
    jual = pd.read_sql("""
        SELECT s.id AS transaksi_id, s."paidAt" AS waktu,
               s.subtotal AS total_kotor, s.discount AS diskon,
               l.name AS nama_item, l.category AS kategori,
               l.quantity AS jumlah, l.subtotal AS subtotal_baris, l.cost AS modal
        FROM "Sale" s JOIN "SaleLine" l ON l."saleId" = s.id
        WHERE s.status = 'PAID'
    """, koneksi_db())
    kas = pd.read_sql(
        """SELECT date AS tanggal, amount AS nominal FROM "CashEntry" WHERE kind = 'EXPENSE'""",
        koneksi_db())
    produk = pd.read_sql(
        """SELECT stock, "minStock" AS stok_minimum FROM "Product" WHERE active""",
        koneksi_db())
    return jual, kas, produk

sidik = sidik_data()
jual, kas, produk = muat_data_live(sidik)

# Data CSV = riwayat lama. Dari database hanya diambil yang lebih baru agar tidak dobel.
batas_csv = df["tanggal"].max().normalize()
df["transaksi_id"] = df["transaksi_id"].astype(str)
df_trx["id"] = df_trx["id"].astype(str)

if not jual.empty:
    waktu = pd.to_datetime(jual["waktu"], utc=True).dt.tz_convert("Asia/Jakarta").dt.tz_localize(None)
    jual["created_at"] = waktu
    jual["tanggal"] = waktu.dt.normalize()
    jual = jual[jual["tanggal"] > batas_csv].copy()
    jual["transaksi_id"] = jual["transaksi_id"].astype(str)
    porsi_diskon = (jual["diskon"] * jual["subtotal_baris"] / jual["total_kotor"].replace(0, 1))
    jual["subtotal"] = jual["subtotal_baris"] - porsi_diskon
    jual["estimasi_profit_kotor"] = jual["subtotal"] - jual["jumlah"] * jual["modal"]

    kolom = ["transaksi_id", "tanggal", "kategori", "nama_item", "jumlah", "subtotal", "estimasi_profit_kotor"]
    df = pd.concat([df, jual[kolom]], ignore_index=True)
    trx_baru = jual[["transaksi_id", "tanggal", "created_at"]].drop_duplicates("transaksi_id")
    df_trx = pd.concat([df_trx, trx_baru.rename(columns={"transaksi_id": "id"})], ignore_index=True)

# Di web, belanja stok, operasional, dan gaji semuanya tercatat di CashEntry
if not kas.empty:
    kas["tanggal"] = pd.to_datetime(kas["tanggal"])
    df_pengeluaran = pd.concat([df_pengeluaran, kas[kas["tanggal"] > batas_csv]], ignore_index=True)

@st.fragment(run_every=INTERVAL_CEK)
def pantau_data(sidik_tampil):
    if sidik_data() != sidik_tampil:
        st.rerun(scope="app")

pantau_data(sidik)

# 5. Bilah Sisi (Sidebar) — Panel Filter Bertingkat
with st.sidebar:
    st.markdown("### 🎛️ Panel Filter Data")
    st.caption("Saring data berdasarkan rentang tanggal, kategori, hingga per barang.")
    st.divider()

    tgl_min = df["tanggal"].min().date()
    hari_ini = datetime.now(ZoneInfo("Asia/Jakarta")).date()
    tgl_max = max(df["tanggal"].max().date(), hari_ini)
    rentang_tanggal = st.date_input(
        "Rentang Tanggal Transaksi",
        value=(tgl_min, tgl_max),
        min_value=tgl_min,
        max_value=tgl_max,
        key="rentang_tanggal"
    )

    daftar_kategori = ["Semua Kategori"] + sorted(df["kategori"].dropna().unique().tolist())
    pilihan_kategori = st.selectbox("Kategori Suku Cadang & Jasa", daftar_kategori, key="kategori")

    if pilihan_kategori == "Semua Kategori":
        sumber_item = df["nama_item"].dropna().unique().tolist()
    else:
        sumber_item = df[df["kategori"] == pilihan_kategori]["nama_item"].dropna().unique().tolist()

    daftar_item = ["Semua Barang & Jasa"] + sorted(sumber_item)
    pilihan_item = st.selectbox("Nama Barang atau Layanan", daftar_item, key="item")

    st.divider()
    st.info("💡 **Petunjuk:** Pilih **Semua Kategori** dan **Semua Barang & Jasa** untuk melihat rekapitulasi menyeluruh bengkel.")

# 6. Logika Penerapan Filter
if len(rentang_tanggal) == 2:
    tgl_awal, tgl_akhir = rentang_tanggal
else:
    tgl_awal, tgl_akhir = tgl_min, tgl_max

df_f = df[(df["tanggal"].dt.date >= tgl_awal) & (df["tanggal"].dt.date <= tgl_akhir)].copy()
if pilihan_kategori != "Semua Kategori":
    df_f = df_f[df_f["kategori"] == pilihan_kategori]
if pilihan_item != "Semua Barang & Jasa":
    df_f = df_f[df_f["nama_item"] == pilihan_item]

trx_ids_aktif = set(df_f["transaksi_id"].unique())
trx_f = df_trx[df_trx["id"].isin(trx_ids_aktif)].copy()

keluar_f = df_pengeluaran[(df_pengeluaran["tanggal"].dt.date >= tgl_awal) & (df_pengeluaran["tanggal"].dt.date <= tgl_akhir)]
beli_f = df_pembelian[(df_pembelian["tanggal"].dt.date >= tgl_awal) & (df_pembelian["tanggal"].dt.date <= tgl_akhir)]
gaji_f = df_gaji_montir[(df_gaji_montir["tanggal"].dt.date >= tgl_awal) & (df_gaji_montir["tanggal"].dt.
date <= tgl_akhir)]

# 7. Judul Utama Dasbor
st.markdown("## 🔧 Dasbor Kinerja Operasional & Keuangan")
st.markdown(
    f"**Bengkel Terus Jaya Motor** · Periode: **{tgl_awal.strftime('%d/%m/%Y')}** s.d. **{tgl_akhir.strftime('%d/%m/%Y')}** · "
    f"Filter Aktif: `{pilihan_kategori}` → `{pilihan_item}`"
)
st.write("")

# 8. Kartu Ringkasan Utama (6 KPI Scorecards)
total_pendapatan = df_f["subtotal"].sum()
total_profit = df_f["estimasi_profit_kotor"].sum()
total_transaksi = df_f["transaksi_id"].nunique()
total_unit = df_f["jumlah"].sum()
margin_profit = (total_profit / total_pendapatan * 100) if total_pendapatan > 0 else 0
rata_transaksi = (total_pendapatan / total_transaksi) if total_transaksi > 0 else 0

kpi1, kpi2, kpi3, kpi4, kpi5, kpi6 = st.columns(6)
with kpi1:
    st.metric("Total Pendapatan", format_rupiah(total_pendapatan))
with kpi2:
    st.metric("Estimasi Laba Kotor", format_rupiah(total_profit))
with kpi3:
    st.metric("Total Transaksi", f"{format_ribuan(total_transaksi)} nota")
with kpi4:
    st.metric("Total Unit Terjual", f"{format_ribuan(total_unit)} unit")
with kpi5:
    st.metric("Margin Laba", f"{margin_profit:.2f}%".replace(".", ","))
with kpi6:
    st.metric("Rata-Rata Transaksi", format_rupiah(rata_transaksi))

st.write("")

# ==============================================================================
# BARIS 1: GRAFIK 1 & GRAFIK 2
# ==============================================================================
b1_kiri, b1_kanan = st.columns([1.15, 1])

with b1_kiri:
    with st.container(border=True):
        st.markdown("#### 📊 1. Pendapatan Berdasarkan Kategori")
        st.caption("Kontribusi total omzet per kelompok suku cadang dan jasa servis.")
        if not df_f.empty:
            kat_df = (
                df_f.groupby("kategori", as_index=False)["subtotal"]
                .sum()
                .sort_values("subtotal", ascending=True)
            )
            kat_df["label_rp"] = kat_df["subtotal"].apply(format_rupiah)
            fig1 = px.bar(
                kat_df,
                x="subtotal",
                y="kategori",
                orientation="h",
                text="label_rp",
                color="subtotal",
                color_continuous_scale=["#E8D5F0", "#AB27C9", "#40005C"]
            )
            fig1.update_traces(textposition="outside", cliponaxis=False)
            fig1.update_layout(
                height=380,
                margin=dict(l=10, r=105, t=10, b=10),
                xaxis_title="Total Pendapatan (Rupiah)",
                yaxis_title="",
                coloraxis_showscale=False,
                plot_bgcolor="rgba(0,0,0,0)",
                paper_bgcolor="rgba(0,0,0,0)"
            )
            st.plotly_chart(fig1, use_container_width=True)
        else:
            st.warning("Tidak ada data untuk kombinasi filter yang dipilih.")

with b1_kanan:
    with st.container(border=True):
        st.markdown("#### 🏆 2. 10 Barang & Layanan Terlaris")
        st.caption("Peringkat item berdasarkan kuantitas unit terjual.")
        if not df_f.empty:
            top10_df = (
                df_f.groupby("nama_item", as_index=False)["jumlah"]
                .sum()
                .sort_values("jumlah", ascending=True)
                .tail(10)
            )
            fig2 = px.bar(
                top10_df,
                x="jumlah",
                y="nama_item",
                orientation="h",
                text="jumlah",
                color="jumlah",
                color_continuous_scale=["#FCA160", "#EF8B10", "#C96A00"]
            )
            fig2.update_traces(texttemplate="%{text} unit", textposition="outside", cliponaxis=False)
            fig2.update_layout(
                height=380,
                margin=dict(l=10, r=75, t=10, b=10),
                xaxis_title="Jumlah Terjual (Unit)",
                yaxis_title="",
                coloraxis_showscale=False,
                plot_bgcolor="rgba(0,0,0,0)",
                paper_bgcolor="rgba(0,0,0,0)"
            )
            st.plotly_chart(fig2, use_container_width=True)
        else:
            st.warning("Tidak ada data item untuk ditampilkan.")

st.write("")

# ==============================================================================
# BARIS 2: GRAFIK 3 & GRAFIK 4
# ==============================================================================
b2_kiri, b2_kanan = st.columns([0.95, 1.15])

with b2_kiri:
    with st.container(border=True):
        st.markdown("#### 📦 3. Proporsi Status Persediaan Gudang")
        st.caption("Perbandingan item berstatus aman terhadap stok kritis (pesan ulang).")
        # Stok terkini langsung dari tabel Product milik web
        cek_stok = produk.copy()
        cek_stok["status"] = cek_stok.apply(
            lambda r: "Kritis (Pesan Ulang)" if r["stock"] <= r["stok_minimum"] else "Stok Aman", axis=1
        )
        ringkas_stok = cek_stok["status"].value_counts().reset_index()
        ringkas_stok.columns = ["Status", "Jumlah"]

        fig3 = px.pie(
            ringkas_stok,
            names="Status",
            values="Jumlah",
            hole=0.5,
            color="Status",
            color_discrete_map={"Kritis (Pesan Ulang)": "#EF8B10", "Stok Aman": "#73008C"}
        )
        fig3.update_traces(textinfo="percent+label", textposition="inside")
        fig3.update_layout(
            height=340,
            margin=dict(l=10, r=10, t=10, b=10),
            showlegend=False,
            plot_bgcolor="rgba(0,0,0,0)",
            paper_bgcolor="rgba(0,0,0,0)"
        )
        st.plotly_chart(fig3, use_container_width=True)

with b2_kanan:
    with st.container(border=True):
        st.markdown("#### 📅 4. Jumlah Transaksi per Hari Operasional")
        st.caption("Distribusi kunjungan pelanggan dari Senin hingga Sabtu (Minggu libur).")
        if not trx_f.empty:
            nama_hari_id = {
                "Monday": "Senin", "Tuesday": "Selasa", "Wednesday": "Rabu",
                "Thursday": "Kamis", "Friday": "Jumat", "Saturday": "Sabtu"
            }
            urutan_hari = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]
            trx_f["hari"] = trx_f["created_at"].dt.day_name().map(nama_hari_id)
            hari_df = (
                trx_f.groupby("hari", as_index=False)["id"]
                .count()
                .rename(columns={"id": "jumlah_transaksi"})
            )
            hari_df["hari"] = pd.Categorical(hari_df["hari"], categories=urutan_hari, ordered=True)
            hari_df = hari_df.sort_values("hari").dropna(subset=["hari"])

            fig4 = px.bar(
                hari_df,
                x="hari",
                y="jumlah_transaksi",
                text="jumlah_transaksi",
                color="jumlah_transaksi",
                color_continuous_scale=["#AB27C9", "#40005C"]
            )
            fig4.update_traces(texttemplate="%{text:,} nota", textposition="outside", cliponaxis=False)
            fig4.update_layout(
                height=340,
                margin=dict(l=10, r=10, t=25, b=10),
                xaxis_title="Hari Operasional",
                yaxis_title="Jumlah Transaksi",
                coloraxis_showscale=False,
                plot_bgcolor="rgba(0,0,0,0)",
                paper_bgcolor="rgba(0,0,0,0)"
            )
            st.plotly_chart(fig4, use_container_width=True)
        else:
            st.warning("Tidak ada data transaksi harian pada filter aktif.")

st.write("")

# ==============================================================================
# BARIS 3: GRAFIK 5 & GRAFIK 6
# ==============================================================================
b3_kiri, b3_kanan = st.columns(2)

with b3_kiri:
    with st.container(border=True):
        st.markdown("#### 📈 5. Tren Pemasukan vs. Total Pengeluaran Bulanan")
        st.caption("Perbandingan pemasukan penjualan terhadap belanja stok, operasional, dan gaji montir.")
        masuk_bln = df_f.set_index("tanggal").resample("ME")["subtotal"].sum().rename("Pemasukan")
        beli_bln = beli_f.set_index("tanggal").resample("ME")["total_pembelian"].sum()
        ops_bln = keluar_f.set_index("tanggal").resample("ME")["nominal"].sum()
        gaji_bln = gaji_f.set_index("tanggal").resample("ME")["total_bayar"].sum()

        kas_df = pd.concat([masuk_bln, beli_bln, ops_bln, gaji_bln], axis=1).fillna(0)
        kas_df["Pengeluaran"] = kas_df["total_pembelian"] + kas_df["nominal"] + kas_df["total_bayar"]
        kas_df = kas_df.reset_index()

        if not kas_df.empty:
            fig5 = go.Figure()
            fig5.add_trace(go.Scatter(
                x=kas_df["tanggal"], y=kas_df["Pemasukan"],
                mode="lines+markers", name="Pemasukan Penjualan",
                line=dict(color="#73008C", width=3), marker=dict(size=6)
            ))
            fig5.add_trace(go.Scatter(
                x=kas_df["tanggal"], y=kas_df["Pengeluaran"],
                mode="lines+markers", name="Total Pengeluaran",
                line=dict(color="#EF8B10", width=3), marker=dict(size=6)
            ))
            fig5.update_layout(
                height=350,
                margin=dict(l=10, r=10, t=10, b=10),
                xaxis_title="Bulan",
                yaxis_title="Nominal (Rupiah)",
                legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="right", x=1),
                plot_bgcolor="rgba(0,0,0,0)",
                paper_bgcolor="rgba(0,0,0,0)"
            )
            st.plotly_chart(fig5, use_container_width=True)
        else:
            st.warning("Tidak ada data arus kas pada rentang tanggal ini.")

with b3_kanan:
    with st.container(border=True):
        st.markdown("#### ⏰ 6. Pola Kesibukan Bengkel Berdasarkan Jam")
        st.caption("Identifikasi jam puncak kunjungan (peak hours) dalam pukul WIB.")
        if not trx_f.empty:
            trx_f["jam"] = trx_f["created_at"].dt.hour
            jam_df = (
                trx_f.groupby("jam", as_index=False)["id"]
                .count()
                .rename(columns={"id": "jumlah_transaksi"})
                .sort_values("jam")
            )
            jam_df["label_jam"] = jam_df["jam"].apply(lambda h: f"{h:02d}.00")

            fig6 = px.line(
                jam_df,
                x="label_jam",
                y="jumlah_transaksi",
                markers=True
            )
            fig6.update_traces(line=dict(color="#73008C", width=3), marker=dict(size=7, color="#FCA160"))
            fig6.update_layout(
                height=350,
                margin=dict(l=10, r=10, t=10, b=10),
                xaxis_title="Jam Operasional (WIB)",
                yaxis_title="Jumlah Transaksi",
                plot_bgcolor="rgba(0,0,0,0)",
                paper_bgcolor="rgba(0,0,0,0)"
            )
            st.plotly_chart(fig6, use_container_width=True)
        else:
            st.warning("Tidak ada data jam operasional pada filter aktif.")

st.write("")

# ==============================================================================
# BARIS 4: GRAFIK 7 (BUNDLING MATRIX HEATMAP)
# ==============================================================================
with st.container(border=True):
    st.markdown("#### 🔗 7. Keterkaitan Pembelian Antar-Item & Jasa (Matriks Bundling)")
    st.caption("Frekuensi kemunculan dua item berbeda secara bersamaan dalam satu nota transaksi (12 item teratas).")
    if not df_f.empty:
        keranjang = df_f.groupby("transaksi_id")["nama_item"].apply(lambda x: sorted(set(x)))
        keranjang_multi = keranjang[keranjang.apply(len) >= 2]

        pasangan = Counter()
        for items in keranjang_multi:
            for pair in combinations(items, 2):
                pasangan[pair] += 1

        if pasangan:
            top_pairs = pasangan.most_common(12)
            top_items = sorted(list(set([item for pair, _ in top_pairs for item in pair])))[:12]
            matriks = pd.DataFrame(0, index=top_items, columns=top_items)

            for items in keranjang_multi:
                filtered_items = [i for i in items if i in top_items]
                for a, b in combinations(filtered_items, 2):
                    matriks.loc[a, b] += 1
                    matriks.loc[b, a] += 1

            fig7 = px.imshow(
                matriks,
                text_auto=True,
                aspect="auto",
                color_continuous_scale=["#F1E5F5", "#AB27C9", "#73008C", "#FCA160", "#EF8B10"],
                labels=dict(color="Jumlah Nota Bersama")
            )
            fig7.update_layout(
                height=440,
                margin=dict(l=10, r=10, t=10, b=10),
                xaxis_title="Item / Layanan Pasangan",
                yaxis_title="Item / Layanan Utama"
            )
            st.plotly_chart(fig7, use_container_width=True)
        else:
            st.info("Belum cukup kombinasi transaksi multi-item pada filter yang dipilih untuk membentuk matriks.")
    else:
        st.warning("Tidak ada data untuk menampilkan matriks bundling.")

st.write("")

# ==============================================================================
# BARIS 5: TABEL RINCIAN DATA TERFILTER
# ==============================================================================
with st.container(border=True):
    st.markdown("#### 📋 Rincian Data Penjualan & Profitabilitas per Item")
    st.caption("Rekapitulasi lengkap berdasarkan rentang tanggal, kategori, dan item yang dipilih.")
    if not df_f.empty:
        tabel_ringkas = (
            df_f.groupby(["kategori", "nama_item"], as_index=False)
            .agg(
                jumlah_transaksi=("transaksi_id", "nunique"),
                unit_terjual=("jumlah", "sum"),
                pendapatan_kotor=("subtotal", "sum"),
                estimasi_laba_kotor=("estimasi_profit_kotor", "sum")
            )
            .sort_values("pendapatan_kotor", ascending=False)
        )
        tabel_ringkas["pendapatan_kotor"] = tabel_ringkas["pendapatan_kotor"].apply(format_rupiah)
        tabel_ringkas["estimasi_laba_kotor"] = tabel_ringkas["estimasi_laba_kotor"].apply(format_rupiah)
        tabel_ringkas.columns = [
            "Kategori", "Nama Barang / Layanan", "Jumlah Transaksi",
            "Unit Terjual", "Pendapatan Kotor", "Estimasi Laba Kotor"
        ]
        st.dataframe(tabel_ringkas, use_container_width=True, hide_index=True)
    else:
        st.info("Belum ada catatan transaksi yang sesuai dengan filter.")
