"""Keep report filters consistent across Streamlit, the web modal and OIDC."""
from datetime import date, timedelta
from urllib.parse import urlencode, urlsplit, urlunsplit

import streamlit as st


REPORT_FILTERS = {
    "Kinerja penjualan": ("sales_period",),
    "Arsip dan penjualan baru": ("combined_period", "kategori", "status", "barang"),
    "Persediaan saat ini": (),
}
ARCHIVE_FILTERS = ("archive_period", "kategori", "status", "barang")


def report_help(report):
    """Keep instructions next to the active report, including on narrow screens."""
    with st.expander("Cara menggunakan dasbor dan filter"):
        st.markdown("Pilih **Laporan** di panel kiri. Di layar kecil, ketuk panah di kiri atas "
                    "untuk membuka panel. Hasil berubah setiap kali Anda memilih filter.")
        if report == "Persediaan saat ini":
            st.markdown(
                "1. Ketik satu atau beberapa kata di **Cari barang**, misalnya `busi rak 2`. "
                "Setiap kata harus cocok dengan kode, nama, kategori, atau rak. "
                "Pilih **Kategori barang** untuk melihat satu kategori saja. "
                "Kosongkan pencarian bila ingin melihat semua jenis barang di kategori itu.\n"
                "2. Klik **Lihat stok habis dan menipis** untuk memeriksa kedua kondisi sekaligus. "
                "Pilih **Lokasi penyimpanan** untuk memeriksa satu rak. Kosongkan lokasi untuk memeriksa semua rak. "
                "Gunakan **Kondisi stok** untuk memilih satu kondisi. *Menipis* berarti stok positif "
                "dan tidak melebihi batas minimum. *Habis* berarti stok nol.\n"
                "3. Aktifkan **Ringkasan per lokasi**. Periksa rak dengan barang habis terlebih dahulu. "
                "Kolom **Tambah** dihitung per barang. Jika stok 2 dan batas minimum 3, "
                "tambahan 2 membuat stok menjadi 4. **Estimasi biaya** mengalikan jumlah tambahan "
                "dengan harga beli di katalog. Pilih satu rak untuk menaksir belanja di rak itu saja.\n"
                "4. Buka **Salin daftar belanja per rak** dan ketuk ikon salin. Daftar hanya memuat "
                "barang habis atau menipis sesuai filter, tanpa harga.\n"
                "5. Periksa jumlah dan nilai stok hasil pencarian. Klik **Atur ulang filter** "
                "untuk melihat semua barang aktif yang lolos pemeriksaan."
            )
            st.markdown("Data diperbarui setiap **2 detik**. Pencarian hanya berlaku di tampilan ini. "
                        "Tanggal penjualan tidak mengubah persediaan saat ini.")
            return

        st.markdown("Pilih **tanggal awal**, lalu **tanggal akhir**. Kedua tanggal ikut dihitung "
                    "dalam WIB. Untuk melihat satu hari, pilih tanggal yang sama dua kali. "
                    "Tombol periode di panel kiri langsung mengganti tanggal.")
        if report == "Kinerja penjualan":
            st.markdown("Laporan ini memuat **nota lunas** berdasarkan waktu pembayaran. "
                        "Untuk meninjau transaksi lama berdasarkan kategori, pilih **Arsip penjualan**.")
        else:
            st.markdown("Pilih **Status nota**, lalu **Kategori** agar daftar **Barang atau jasa** "
                        "lebih singkat. Angka penjualan hanya mencakup baris yang cocok. "
                        "Satu nota yang memuat beberapa barang tetap dihitung satu kali. "
                        "Jika status tidak cocok, pilih salah satu status yang tersedia di bawah "
                        "pesan hasil kosong. Tanggal, kategori, dan barang tetap sama.")
            if report == "Arsip penjualan":
                st.markdown("Sebagai contoh, pilih 1 sampai 31 Januari 2024, **Menunggu**, lalu **Oli**. "
                            "Dengan semua barang dan jasa, hasilnya **21 nota** dari arsip sintetis.")
                st.button("Coba contoh filter oli", key="example_oil", on_click=_set_sales,
                          args=("archive_period", (date(2024, 1, 1), date(2024, 1, 31)), "Menunggu", "Oli"))
                st.markdown("Buka **Bandingkan dan salin ringkasan arsip** untuk melihat selisih terhadap "
                            "periode sebelumnya dengan jumlah hari dan filter yang sama. Gunakan ikon salin "
                            "di pojok ringkasan untuk menyalin hasilnya.")
            else:
                st.markdown("Arsip sintetis berakhir pada **31 Desember 2025**. Mulai **1 Januari 2026**, "
                            "hanya nota lunas bengkel yang masuk. Pilih **Lunas** saat membandingkan "
                            "kedua periode. Pilihan **Menunggu** dan **Selesai** hanya berlaku pada arsip.")
                st.markdown("Buka **Cocokkan nota arsip dan nota bengkel** untuk memisahkan jumlah dan nilai "
                            "nota per sumber dan status. Jika periode melintasi akhir arsip, klik "
                            "**Lihat semua nota bengkel** untuk menampilkan transaksi aplikasi saja.")
        if report != "Arsip penjualan":
            st.markdown("Saat dasbor dibuka dari Analisis, perubahan dari bengkel memicu pembacaan baru. "
                        "Dasbor juga memeriksa perubahan setiap 15 detik. Klik **Perbarui sekarang** "
                        "untuk membaca ulang data tanpa mengganti filter.")
        st.markdown("Arahkan penunjuk atau ketuk grafik untuk melihat nilai. Buka **Rincian per bulan** "
                    "di bawah grafik penjualan untuk membaca nominal dan jumlah nota. Pengeluaran mengikuti "
                    "periode seluruh bengkel. Klik **Atur ulang filter** untuk kembali ke pilihan awal laporan.")


def sales_option(label, options, key):
    """A stale link or a changed catalog must never silently select every receipt."""
    previous = st.session_state.get(key, st.query_params.get(key))
    choices = options if previous is None or previous in options else [*options, previous]
    selected = st.sidebar.selectbox(label, choices, key=key, bind="query-params")
    if selected in options:
        return selected
    st.warning(f"Pilihan **{label}** tidak tersedia untuk filter ini. "
               "Pilih nilai lain di panel kiri atau klik Atur ulang filter.")
    return None


def _set_period(period_key, period):
    # Remount the range picker with its new bounds. Setting both its widget
    # value and initial range would leave two competing defaults.
    st.session_state["_period_reset"] = st.session_state.get("_period_reset", 0) + 1
    st.query_params[period_key] = [day.isoformat() for day in period]


def _set_sales(period_key, period, status="Semua status", category="Semua kategori"):
    _set_period(period_key, period)
    if period_key != "sales_period":
        st.session_state.update(status=status, kategori=category, barang="Semua barang dan jasa")


def sales_shortcuts(period_key, default):
    """The last seven days include today. A period shortcut only changes dates."""
    last = default[1]
    if period_key == "archive_period":
        options = [(str(year), (date(year, 1, 1), date(year, 12, 31))) for year in (2024, 2025)]
    else:
        options = [("7 hari terakhir", (last - timedelta(days=6), last)),
                   ("30 hari terakhir", (last - timedelta(days=29), last))]
    for column, (label, dates) in zip(st.sidebar.columns(2, gap="small"), options):
        column.button(label, key=f"period_{period_key}_{dates[0]}", width="stretch",
                      on_click=_set_period, args=(period_key, dates))
    st.sidebar.button("Atur ulang filter", key="reset_sales", width="stretch",
                      on_click=_set_sales, args=(period_key, default))


def show_all_in_period(period_key, period):
    st.button("Lihat semua nota pada periode ini", key="clear_sales_filters",
              on_click=_set_sales, args=(period_key, period))


def show_workshop_only(period):
    st.caption(f"Tombol ini memilih Lunas, semua kategori, serta semua barang dan jasa "
               f"dari {period[0]:%d/%m/%Y} sampai {period[1]:%d/%m/%Y}.")
    st.button("Lihat semua nota bengkel", key="workshop_only", on_click=_set_sales,
              args=("combined_period", period, "Lunas"))


def show_matching_statuses(labels, counts):
    st.caption("Ganti hanya status nota. Tanggal, kategori, dan barang tetap sama.")
    with st.container(horizontal=True):
        for label, status in labels.items():
            count = counts.get(status, 0)
            if count:
                st.button(f"{label} · {count} nota", key=f"matching_{status}",
                          on_click=st.session_state.update, kwargs={"status": label})


def show_matching_day(day):
    st.button(f"Lihat nota pada {day:%d/%m/%Y}", key="matching_day", on_click=_set_period,
              args=("archive_period", (day, day)))


def _linked_period(values, default, minimum, maximum):
    if not values:
        return default, ""
    bounds = f"{minimum:%d/%m/%Y} sampai {maximum:%d/%m/%Y}"
    try:
        dates = tuple(date.fromisoformat(value) for value in values)
        if len(dates) > 2 or dates[0] > dates[-1] or [d.isoformat() for d in dates] != values:
            raise ValueError
    except ValueError:
        return (), f"Periode pada tautan tidak valid. Pilih tanggal dalam rentang {bounds}."
    if dates[-1] < minimum or dates[0] > maximum:
        return (), f"Periode yang dipilih di luar rentang laporan. Pilih tanggal dari {bounds}."
    if dates[0] < minimum or dates[-1] > maximum:
        start, end = max(minimum, dates[0]), min(maximum, dates[-1])
        return (start, end), (
            f"Hanya sebagian periode yang tersedia. Laporan mencakup {start:%d/%m/%Y} sampai {end:%d/%m/%Y}."
        )
    return dates, ""


def report_period(label, key, default, minimum, maximum):
    # Native query binding deduplicates identical dates and silently restores the
    # default range for out-of-bounds links. Preserve both endpoints explicitly.
    linked = st.query_params.get_all(key)
    initial, notice = _linked_period(linked, default, minimum, maximum)
    picker_key = f"{key}_{st.session_state.get('_period_reset', 0)}"
    period = st.sidebar.date_input(label, initial, min_value=minimum, max_value=maximum,
                                   key=picker_key, format="DD/MM/YYYY")
    if period != initial:
        st.query_params[key] = [day.isoformat() for day in period] or ["-"]
    elif notice:
        # Blank query values can disappear on reload. Keep an explicit empty
        # marker so a missing endpoint cannot turn into the full default range.
        if "" in linked:
            st.query_params[key] = [value or "-" for value in linked]
        st.warning(notice)
    if len(period) != 2:
        if period or not notice:
            st.info("Pilih tanggal awal dan akhir.")
        return None
    return period


def report_query(report, selected=None):
    params = [("laporan", report)]
    filters = ARCHIVE_FILTERS if report == "Arsip penjualan" else REPORT_FILTERS[report]
    for key in (*filters, "tema"):
        values = st.query_params.get_all(key)
        # Streamlit omits default selections from the URL. The parent must
        # receive the period and filters actually shown, including resets.
        if selected and key in selected:
            value = selected[key]
            values = [day.isoformat() for day in value] if key.endswith("_period") else [value]
        params.extend((key, value) for value in values)
    return urlencode(params)


def public_app_url():
    url = urlsplit(st.context.url or "")
    path = url.path
    # Cloud can report its internal frame path with or without a trailing slash.
    if (url.hostname or "").endswith(".streamlit.app") and path.rstrip("/") == "/~/+":
        path = "/"
    return urlunsplit((url.scheme, url.netloc, path, "", ""))


def login_navigation(report, login_status, has_report, selected=None):
    """Only a fresh, signed-in landing without an explicit choice can resume a report."""
    if st.context.is_embedded:
        from report_access import WEB_ORIGIN

        return {"webOrigin": WEB_ORIGIN, "view": report_query(report, selected)}
    if login_status is False and report in REPORT_FILTERS:
        return {"pending": report_query(report)}
    if login_status and not has_report and report != "Arsip penjualan":
        return {"resume": public_app_url()}
    return {}
