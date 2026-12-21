"""Dasbor penjualan dan persediaan Bengkel Terus Jaya Motor."""
from collections import Counter
from datetime import date, datetime, timedelta
from importlib import reload
from itertools import combinations
from time import monotonic
from zoneinfo import ZoneInfo

import pandas as pd
import streamlit as st
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from streamlit.errors import StreamlitAPIException, StreamlitSecretNotFoundError

from dashboard_theme import theme_picker
from report_access import request_ticket, verified_email
import report_charts
import report_navigation

# Community Cloud can rerun app.py in a worker that still holds the previous
# helper modules. Refresh only those old modules, never the DB or auth state.
if not hasattr(report_charts, "source_totals"):
    reload(report_charts)
if not hasattr(report_navigation, "show_workshop_only"):
    reload(report_navigation)

from report_charts import apply_brand, archive_summary, number, rupiah, sales_panels, source_totals
from report_navigation import (
    login_navigation, public_app_url, report_help, report_period, report_query, sales_option,
    sales_shortcuts, show_all_in_period, show_matching_day, show_matching_statuses, show_workshop_only,
)

st.set_page_config(page_title="Kinerja Bengkel Terus Jaya", page_icon=":material/garage:", layout="wide")
apply_brand()
login_status = getattr(st.user, "is_logged_in", None)
embedded = st.context.is_embedded
has_report = "laporan" in st.query_params
theme_slot = st.sidebar.container()
st.title("Kinerja Bengkel Terus Jaya")


def show_navigation(selected=None):
    """Notify the parent as soon as filters are known, before rendering charts."""
    with theme_slot:
        theme_picker(login_navigation(report, login_status, has_report, selected))


def require_workshop_login(report):
    if embedded:
        ticket = request_ticket()
        if ticket is None:
            st.caption("Memeriksa akses Pemilik…")
        elif verified_email(ticket):
            return ticket
        else:
            st.info("Sesi Pemilik belum terhubung. Buka kembali dasbor dari Analisis atau masuk di tab baru.")
            st.link_button("Buka laporan di tab baru", f"{public_app_url()}?{report_query(report)}")
    elif login_status is None:
        st.error("Konfigurasi masuk Google belum tersedia. Hubungi pengelola dasbor.")
    elif not login_status:
        st.write("Masuk dengan akun Google yang terdaftar di bengkel.")
        if st.button("Masuk dengan Google"):
            st.login()
    elif not st.user.get("email") or st.user.get("email_verified") is not True:
        st.error("Alamat email akun harus terverifikasi.")
    else:
        return None
    show_navigation()
    st.stop()

def item_catalog(items):
    """Keep one label and unit total per stable item ID, even across renames."""
    catalog = (items.sort_values(["last_day", "name"])
               .drop_duplicates("item_id", keep="last")
               .set_index("item_id")[["name", "category"]])
    catalog["units"] = items.groupby("item_id")["units"].sum()
    catalog["label"] = catalog["name"]
    twins = catalog["name"].duplicated(keep=False)
    for item_id in catalog.index[twins]:
        catalog.at[item_id, "label"] = f"{catalog.at[item_id, 'name']} ({item_id})"
    return catalog.sort_index().sort_values("units", ascending=False, kind="stable")


def matrix_items(catalog, strongest_pairs):
    candidates = [item for pair in strongest_pairs for item in pair]
    selected = list(dict.fromkeys(candidates + catalog.index.tolist()))[:12]
    return sorted(selected, key=lambda item: (catalog.at[item, "label"].casefold(), item))


def make_matrix(catalog, selected, pairs):
    labels = catalog.loc[selected, "label"].tolist()
    matrix = pd.DataFrame(0, index=labels, columns=labels, dtype="Int64")
    for label in labels:
        matrix.at[label, label] = pd.NA
    for first, second, count in pairs:
        a, b = catalog.at[first, "label"], catalog.at[second, "label"]
        matrix.at[a, b] = matrix.at[b, a] = int(count)
    return matrix


def basket_matrix(db, params, catalog):
    query = """
        SELECT first_id, second_id, sum(receipts) AS receipts
        FROM workshop_reporting.basket_pair_ids
        WHERE day BETWEEN :start AND :end
    """
    strongest = pd.read_sql_query(text(query + """
        GROUP BY first_id, second_id
        ORDER BY receipts DESC, first_id, second_id LIMIT 12
    """), db, params=params)
    selected = matrix_items(catalog, strongest[["first_id", "second_id"]].itertuples(index=False, name=None))
    pairs = []
    if len(selected) > 1:
        # Include weaker pairs between these items too; there are at most 66 pairs.
        pair_totals = pd.read_sql_query(text(query + """
            AND first_id = ANY(CAST(:ids AS text[]))
            AND second_id = ANY(CAST(:ids AS text[]))
            GROUP BY first_id, second_id
        """), db, params={**params, "ids": selected})
        pairs = pair_totals[["first_id", "second_id", "receipts"]].itertuples(index=False, name=None)
    return make_matrix(catalog, selected, pairs)


def read_report(load):
    """Check the viewer and read the report in a single PostgreSQL snapshot."""
    email = verified_email(report_ticket) if embedded else st.user.email
    if not email:
        # Clear all previously rendered panels if a fragment loses its session.
        st.rerun()
    try:
        conn = st.connection("workshop", type="sql")
    except (StreamlitAPIException, StreamlitSecretNotFoundError, SQLAlchemyError):
        st.error("Koneksi laporan belum tersedia. Hubungi pengelola dasbor.")
        return
    try:
        with conn.engine.connect().execution_options(isolation_level="REPEATABLE READ") as db:
            with db.begin():
                allowed = db.scalar(text("SELECT workshop_reporting.can_view(:email)"),
                                    {"email": email})
                if not allowed:
                    st.error("Dasbor tersedia untuk pemilik bengkel yang aktif.")
                    return

                return load(db)
    except SQLAlchemyError:
        st.error("Data bengkel belum dapat dimuat. Dasbor mencoba lagi secara berkala.")
        return


def clear_stock_filters():
    st.session_state.update(stock_query="", stock_condition="Semua kondisi",
                            stock_location=None, stock_category=None)


def choose_attention():
    st.session_state.stock_condition = "Habis dan menipis"


def inventory_options(values, key):
    # A category change or rack move during refresh must never widen the user's selection.
    options = set(values)
    previous = st.session_state.get(key)
    if previous:
        options.add(previous)
    return sorted(options, key=lambda value: (value.casefold(), value))


def filter_inventory(stock):
    search, group, rack, condition = st.columns([1.5, 1, 1, 1])
    keyword = search.text_input("Cari barang", key="stock_query", max_chars=100,
                                placeholder="Kode, nama, kategori, atau rak").strip().casefold()
    category = group.selectbox("Kategori barang", inventory_options(stock.category, "stock_category"), index=None,
                               placeholder="Semua kategori", key="stock_category")
    location = rack.selectbox("Lokasi penyimpanan", inventory_options(stock.location, "stock_location"), index=None,
                              placeholder="Semua lokasi", key="stock_location")
    selected = condition.selectbox("Kondisi stok", ["Semua kondisi", "Habis dan menipis", "Habis", "Menipis", "Aman"],
                                   key="stock_condition")
    if category is not None:
        stock = stock.loc[stock.category.eq(category)]
    if location is not None:
        stock = stock.loc[stock.location.eq(location)]
    if keyword:
        terms = set(keyword.split())
        text = (stock.sku + " " + stock.name + " " + stock.category + " " + stock.location).str.casefold()
        stock = stock.loc[text.map(lambda line: all(term in line for term in terms)).astype(bool)]
    with st.container(horizontal=True, vertical_alignment="center"):
        if selected != "Habis dan menipis":
            st.button("Lihat stok habis dan menipis", key="stock_attention", on_click=choose_attention)
        if keyword or category is not None or location is not None or selected != "Semua kondisi":
            st.button("Atur ulang filter", key="reset_inventory", on_click=clear_stock_filters)
        st.toggle("Ringkasan per lokasi", key="stock_by_rack")
    matches = len(stock)
    if selected == "Habis dan menipis":
        stock = stock.loc[stock.stock.le(stock.minimum)]
    elif selected != "Semua kondisi":
        stock = stock.loc[stock.status.eq(selected)]
    if stock.empty and matches:
        st.button(f"Lihat {number(matches)} jenis barang pada semua kondisi", key="clear_stock_condition",
                  on_click=st.session_state.update, kwargs={"stock_condition": "Semua kondisi"})
    return stock.copy()


def inventory_review(stock):
    """Use only the already authorized, filtered snapshot. Count SKUs, never mixed units."""
    counts = stock.groupby(["location", "status"]).size().unstack(fill_value=0)
    counts = counts.reindex(columns=["Habis", "Menipis", "Aman"], fill_value=0)
    counts["Jenis barang"] = counts.sum(axis=1)
    counts = counts.sort_values(["Habis", "Menipis"], ascending=False, kind="stable")
    st.markdown("**Prioritas pemeriksaan rak**")
    st.caption("Jumlah jenis barang sesuai filter, diurutkan dari lokasi dengan jenis barang habis terbanyak.")
    st.dataframe(counts.rename_axis("Lokasi").reset_index(), hide_index=True)
    needs = stock.loc[stock.stock.le(stock.minimum), ["location", "sku", "name", "stock", "minimum", "unit"]].copy()
    if needs.empty:
        st.caption("Semua barang yang ditampilkan masih di atas batas minimum.")
        return
    needs["Tambah"] = needs.minimum - needs.stock + 1
    needs = needs.sort_values(["location", "stock", "sku"])
    # Use Python integers before multiplying or adding across many high-value SKUs.
    estimates = [int(quantity) * int(price) for quantity, price in
                 zip(needs.Tambah, stock.loc[needs.index, "buy_price"])]
    needs["Estimasi biaya"] = [rupiah(cost) for cost in estimates]
    st.markdown("**Jumlah tambahan per barang**")
    st.markdown(f"Estimasi belanja **{rupiah(sum(estimates))}** untuk {number(len(needs))} jenis barang.")
    st.caption("Kolom Tambah menunjukkan jumlah agar stok satu satuan di atas batas minimum. "
               "Biaya memakai harga beli di katalog saat ini. Harga pemasok dapat berbeda. "
               "Cocokkan dengan Hitung stok fisik di peta rak YONK JAYA sebelum memesan. "
               "Laporan ini tidak mengubah stok atau mengirim pesanan.")
    st.dataframe(needs.rename(columns={
        "location": "Lokasi", "sku": "SKU", "name": "Nama barang", "stock": "Stok",
        "minimum": "Batas minimum", "unit": "Satuan",
    }), hide_index=True)
    with st.expander("Salin daftar belanja per rak"):
        st.caption(f"Gunakan ikon salin untuk menyalin {len(needs)} jenis barang sesuai filter, tanpa harga.")
        racks = []
        for location, items in needs.groupby("location", sort=False):
            lines = [location]
            for item in items.itertuples(index=False):
                lines.append(f"• {item.sku} · {item.name} · {location} | Sisa {item.stock} · "
                             f"Minimum {item.minimum} | Tambah {item.Tambah} {item.unit}")
            racks.append("\n".join(lines))
        st.code("\n\n".join(racks), language=None, wrap_lines=True)


@st.fragment(run_every="2s")
def inventory():
    stock = read_report(lambda db: pd.read_sql_query(text("""
        SELECT sku, name, category, location, stock, unit, minimum, status,
               buy_price, sell_price, stock_value
        FROM workshop_reporting.inventory ORDER BY updated_at DESC, sku
    """), db))
    if stock is None:
        return
    total = len(stock)
    if total:
        stock.loc[stock.stock.eq(0), "status"] = "Habis"
        stock.loc[stock.stock.gt(0) & stock.stock.le(stock.minimum), "status"] = "Menipis"
        stock = filter_inventory(stock)
    totals = st.columns(2)
    totals[0].metric("Jenis barang aktif" if len(stock) == total else "Jenis barang terpilih", len(stock))
    totals[1].metric("Nilai stok (harga beli)", rupiah(sum(map(int, stock.stock_value))))
    checked_at = datetime.now(ZoneInfo("Asia/Jakarta")).strftime("%H.%M.%S WIB")
    st.caption(f"Menampilkan {len(stock)} dari {total} jenis barang. Nilai stok mengikuti filter. "
               f"Diperbarui pukul {checked_at}.")
    if stock.empty:
        st.info("Tidak ada barang yang cocok. Periksa kata kunci, kategori, lokasi, atau kondisi stok. "
                "Klik Atur ulang filter untuk melihat seluruh persediaan."
                if total else "Belum ada barang aktif dalam persediaan.")
        return
    if st.session_state.stock_by_rack:
        inventory_review(stock)
    st.markdown("**Rincian stok menurut perubahan terbaru**")
    for field in ("buy_price", "sell_price", "stock_value"):
        stock[field] = stock[field].map(rupiah)
    st.dataframe(stock.rename(columns={
        "sku": "SKU", "name": "Nama barang", "category": "Kategori", "location": "Lokasi",
        "stock": "Stok", "unit": "Satuan", "minimum": "Batas minimum", "status": "Status",
        "buy_price": "Harga beli", "sell_price": "Harga jual", "stock_value": "Nilai stok",
    }), hide_index=True)


def dashboard(period):
    params = {"start": period[0], "end": period[1]}
    where = " WHERE day BETWEEN :start AND :end"

    def load(db):
        def query(sql):
            return pd.read_sql_query(text(sql), db, params=params)

        hourly = query("SELECT * FROM workshop_reporting.sales_hourly" + where)
        items = query("SELECT item_id, name, category, sum(units) AS units, "
                      "sum(revenue) AS revenue, max(day) AS last_day "
                      "FROM workshop_reporting.item_daily" + where + " GROUP BY item_id, name, category")
        catalog = item_catalog(items)
        matrix = basket_matrix(db, params, catalog)
        stock = query("SELECT status, products FROM workshop_reporting.stock_status")
        expense = query("SELECT day, expense FROM workshop_reporting.expense_daily" + where)
        return (hourly, items, catalog, matrix, stock, expense), revision(db, params)

    result = read_report(load)
    watch_sales(params, result[1] if result else None, monotonic())
    if result is not None:
        days = (period[1] - period[0]).days + 1
        st.caption(f"{period[0]:%d/%m/%Y} sampai {period[1]:%d/%m/%Y} WIB · {days} hari · "
                   "Nota lunas menurut tanggal pembayaran")
        sales_panels(result[0], "live", period)


@st.cache_data(show_spinner=False)
def history_tables():
    from historical_data import load_history

    return load_history()


ARCHIVE_START = date(2024, 1, 1)
ARCHIVE_END = date(2025, 12, 31)


def revision(db, params):
    # Committed sales and expense records are immutable. Stock changes also
    # carry an update timestamp, even when total quantities stay the same.
    return tuple(db.execute(text("""
        SELECT (SELECT ROW(count(*), sum(receipts), sum(units), sum(revenue), sum(cogs))::text
                FROM workshop_reporting.sales_hourly WHERE day BETWEEN :start AND :end),
               (SELECT ROW(count(*), sum(expense))::text FROM workshop_reporting.expense_daily
                WHERE day BETWEEN :start AND :end),
               (SELECT ROW(count(*), max(updated_at))::text FROM workshop_reporting.inventory)
    """), params).one())


def load_fresh(db, params):
    def query(sql):
        return pd.read_sql_query(text(sql), db, params=params)

    lines = query("""
        SELECT sale_id, day AS date, hour, 'lunas' AS status, item_id, name AS item,
               category, units AS quantity, revenue, cogs
        FROM workshop_reporting.paid_item_lines WHERE day BETWEEN :start AND :end
    """)
    expense = query("SELECT day AS date, expense FROM workshop_reporting.expense_daily WHERE day BETWEEN :start AND :end")
    stock = query("SELECT category, stock, minimum, sku FROM workshop_reporting.inventory")
    lines["date"] = pd.to_datetime(lines.date)
    expense["date"] = pd.to_datetime(expense.date)
    return lines, expense, stock, revision(db, params)


@st.fragment(run_every="15s")
def watch_sales(params, rendered_revision, loaded_at):
    """Recheck access on each tick. Leave unchanged graphs and filters in place."""
    if monotonic() - loaded_at >= 1:
        current = read_report(lambda db: revision(db, params))
        if current != rendered_revision:
            # Losing access must clear the entire report, including the sidebar.
            st.rerun()
    if rendered_revision is not None:
        st.caption("Data diperiksa pukul " + datetime.now(ZoneInfo("Asia/Jakarta")).strftime("%H.%M.%S WIB"))


def archive_report(combined=False):
    try:
        sales, expenses, stock = history_tables()
    except (OSError, ValueError, KeyError):
        st.error("Arsip penjualan belum dapat dibaca. Periksa berkas data/historical-analytics.json pada paket dasbor.")
        return show_navigation()

    today = datetime.now(ZoneInfo("Asia/Jakarta")).date()
    last_day = max(today, ARCHIVE_END) if combined else ARCHIVE_END
    period_key = "combined_period" if combined else "archive_period"
    period = report_period("Periode gabungan (WIB)" if combined else "Periode arsip (WIB)",
                           period_key, (ARCHIVE_START, last_day), ARCHIVE_START, last_day)
    if combined:
        if not period:
            sales_shortcuts(period_key, (ARCHIVE_START, last_day))
            return show_navigation()
        params = {"start": max(period[0], ARCHIVE_END + timedelta(days=1)), "end": period[1]}
        fresh = read_report(lambda db: load_fresh(db, params))
        watch_sales(params, fresh[3] if fresh else None, monotonic())
        if fresh is None:
            return show_navigation({period_key: period})
        live_sales, live_expenses, stock, _ = fresh
        if not live_sales.empty:
            sales = pd.concat([sales, live_sales], ignore_index=True)
        if not live_expenses.empty:
            expenses = pd.concat([expenses, live_expenses], ignore_index=True)
        st.caption("Arsip sintetis berakhir pada 31 Desember 2025. Penjualan sesudahnya berasal dari nota "
                   "yang telah lunas di PostgreSQL. Waktu transaksi mengikuti WIB. Perubahan diperiksa setiap 15 detik.")
    else:
        st.caption("Data sintetis bengkel tahun 2024 dan 2025. Nilai penjualan berasal dari rincian nota "
                   "yang sesuai dengan pilihan periode, kategori, barang, dan status.")
    # Count distinct receipts in the selected period before filtering its lines.
    if period:
        start, end = (pd.Timestamp(value) for value in period)
        in_range = sales.date.between(start, end)
        available = sales.loc[in_range, "sale_id"].nunique()
    status_labels = {"Semua status": None, "Lunas": "lunas", "Selesai": "selesai", "Menunggu": "pending"}
    status_label = sales_option("Status nota", list(status_labels), "status")
    status = status_labels.get(status_label)
    categories = sorted(sales.category.unique(), key=str.casefold)
    category = sales_option("Kategori", ["Semua kategori", *categories], "kategori")
    if category != "Semua kategori":
        sales = sales.loc[sales.category.eq(category)]
        if not combined:
            stock = stock.loc[stock.category.eq(category)]

    options = sales[["item_id", "item"]].drop_duplicates().sort_values(["item", "item_id"])
    repeated = options.item.duplicated(keep=False)
    labels = options.item.where(~repeated, options.item + " (" + options.item_id + ")")
    lookup = dict(zip(labels, options.item_id))
    choice = sales_option("Barang atau jasa", ["Semua barang dan jasa", *lookup], "barang")
    sales_shortcuts(period_key, (ARCHIVE_START, last_day))
    if None in (category, choice, status_label):
        # Do not carry an incomplete selection back to Analisis on close.
        return show_navigation({period_key: ()})
    if not period:
        return show_navigation()
    show_navigation({period_key: period, "kategori": category, "status": status_label, "barang": choice})
    category_lines = sales
    if choice in lookup:
        sales = sales.loc[sales.item_id.eq(lookup[choice])]
        if not combined:
            stock = stock.loc[stock.item_id.eq(lookup[choice])]
    item_lines = sales
    filtered = item_lines.loc[item_lines.status.eq(status)] if status else item_lines
    sales = filtered.loc[in_range]

    hourly = sales.groupby(["date", "hour"], as_index=False).agg(
        revenue=("revenue", "sum"), receipts=("sale_id", "nunique"),
        units=("quantity", "sum"), cogs=("cogs", "sum"),
    ).rename(columns={"date": "day"})
    items = sales.groupby(["item_id", "item", "category"], as_index=False).agg(
        units=("quantity", "sum"), revenue=("revenue", "sum"), last_day=("date", "max"),
        receipts=("sale_id", "nunique"), cogs=("cogs", "sum"),
    ).rename(columns={"item": "name"})
    catalog = item_catalog(items)
    counts = Counter()
    if len(catalog) > 1:
        baskets = sales[["sale_id", "item_id"]].drop_duplicates()
        for basket in baskets.groupby("sale_id", sort=False)["item_id"].agg(list):
            counts.update(combinations(sorted(basket), 2))
    strongest = sorted(counts, key=lambda pair: (-counts[pair], pair))[:12]
    selected = matrix_items(catalog, strongest)
    matrix = make_matrix(catalog, selected, ((a, b, counts[tuple(sorted((a, b)))])
                                              for a, b in combinations(selected, 2)))
    status_counts = pd.Series("Aman", index=stock.index, name="status")
    status_counts.loc[stock.stock.le(stock.minimum)] = "Perlu restok"
    status_counts.loc[stock.stock.lt(0)] = "Saldo arsip negatif"
    counts_frame = status_counts.value_counts().rename_axis("status").reset_index(name="products")
    expenses = expenses.loc[expenses.date.between(start, end)].rename(columns={"date": "day"})
    source = "combined" if combined else "archive"
    selected_count = sales.sale_id.nunique()
    st.caption(f"{period[0]:%d/%m/%Y} sampai {period[1]:%d/%m/%Y} WIB · {status_label} · {category} · {choice}")
    if not available:
        st.info("Tidak ada nota pada rentang tanggal ini. Perluas periode di panel kiri atau klik Atur ulang filter.")
    elif not selected_count:
        category_count = category_lines.loc[in_range, "sale_id"].nunique()
        item_count = item_lines.loc[in_range, "sale_id"].nunique()
        if not category_count:
            reason = "Belum ada penjualan dalam kategori ini. Pilih Semua kategori."
        elif not item_count:
            reason = (f"Sebanyak {number(category_count)} nota memenuhi filter kategori, tetapi tidak ada yang "
                      "memuat pilihan ini. Pilih Semua barang dan jasa.")
        elif combined and period[0] > ARCHIVE_END and status in ("selesai", "pending"):
            reason = "Periode ini hanya memuat nota lunas. Pilih Lunas atau Semua status."
        else:
            reason = (f"Sebanyak {number(item_count)} nota memenuhi filter barang dan kategori. "
                      "Tidak ada yang sesuai dengan status ini. Pilih Semua status.")
        st.info(f"Tersedia {number(available)} nota dalam periode ini. {reason}")
        if item_count:
            show_matching_statuses(status_labels, item_lines.loc[in_range].groupby("status").sale_id.nunique())
        show_all_in_period(period_key, period)
    elif selected_count != available:
        st.caption(f"Menampilkan {number(selected_count)} dari {number(available)} nota pada periode ini.")
    if status != "lunas" and period[0] <= ARCHIVE_END:
        st.caption("Nilai nota arsip yang belum lunas tidak menunjukkan uang yang sudah diterima.")
    if combined:
        with st.expander("Cocokkan nota arsip dan nota bengkel"):
            st.caption("Rincian mengikuti tanggal, status, kategori, dan barang yang dipilih. "
                       "Hanya baris Bengkel yang berasal dari transaksi aplikasi. "
                       "Untuk mencocokkan dengan Kinerja penjualan, gunakan tanggal yang sama, "
                       "Semua kategori, dan Semua barang dan jasa.")
            if sales.empty:
                st.caption("Tidak ada nota yang sesuai untuk dirinci.")
            else:
                st.dataframe(source_totals(sales, ARCHIVE_END), hide_index=True)
            if period[0] <= ARCHIVE_END < period[1]:
                show_workshop_only((ARCHIVE_END + timedelta(days=1), period[1]))
    else:
        if not selected_count and not filtered.empty:
            # All matching dates lie outside the empty interval. For equal
            # distances prefer the earlier day, preserving every other filter.
            before = filtered.loc[filtered.date.lt(start), "date"].max()
            after = filtered.loc[filtered.date.gt(end), "date"].min()
            closest = before if pd.isna(after) or (pd.notna(before) and start - before <= after - end) else after
            st.caption("Tanggal terdekat dengan hasil yang cocok tersedia. Filter lainnya akan dipertahankan.")
            show_matching_day(closest.date())
        with st.expander("Bandingkan dan salin ringkasan arsip"):
            # The selector may append internal identifiers to distinguish
            # names. Keep them out of the plain-text copy.
            item_label = item_lines.item.iloc[0] if choice in lookup else "Semua barang dan jasa"
            summary = archive_summary(filtered, sales, period, ARCHIVE_START, status_label, category, item_label)
            st.code(summary, language=None, wrap_lines=True)
    sales_panels((hourly, items, catalog, matrix, counts_frame, expenses), source, period, details=items)


st.sidebar.markdown("### Filter dasbor")
report = st.sidebar.radio("Laporan", ["Arsip penjualan", "Kinerja penjualan", "Arsip dan penjualan baru", "Persediaan saat ini"],
                          index=1 if login_status and not embedded else 0, key="laporan", bind="query-params")
report_help(report)
if report == "Arsip penjualan":
    archive_report()
    st.stop()

report_ticket = require_workshop_login(report)
if report != "Persediaan saat ini":
    st.sidebar.button("Perbarui sekarang", key="refresh_sales", width="stretch")
if report == "Persediaan saat ini":
    show_navigation()
    inventory()
elif report == "Arsip dan penjualan baru":
    archive_report(combined=True)
else:
    today = datetime.now(ZoneInfo("Asia/Jakarta")).date()
    period = report_period("Periode penjualan (WIB)", "sales_period",
                           (today.replace(day=1), today), date(2000, 1, 1), today)
    sales_shortcuts("sales_period", (today.replace(day=1), today))
    show_navigation({"sales_period": period} if period else None)
    if period:
        if (period[1] - period[0]) > timedelta(days=3660):
            st.warning("Pilih periode maksimal sepuluh tahun.")
        else:
            dashboard(period)
