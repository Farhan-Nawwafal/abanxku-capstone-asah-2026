"""Dashboard operasional untuk akun bengkel yang aktif."""
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pandas as pd
import streamlit as st
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from streamlit.errors import StreamlitAPIException, StreamlitSecretNotFoundError


st.set_page_config(page_title="Kinerja Bengkel Terus Jaya", layout="wide")
st.title("Kinerja Bengkel Terus Jaya")
login_status = getattr(st.user, "is_logged_in", None)
if login_status is None:
    st.error("Konfigurasi masuk Google belum tersedia. Hubungi pengelola dasbor.")
    st.stop()
if not login_status:
    st.write("Masuk dengan akun Google yang terdaftar di bengkel.")
    if st.button("Masuk dengan Google"):
        st.login()
    st.stop()

if not st.user.get("email") or st.user.get("email_verified") is not True:
    st.error("Alamat email akun harus terverifikasi.")
    st.stop()

def rupiah(amount):
    return "Rp" + f"{round(amount):,}".replace(",", ".")


def magnitude(field):
    return {"field": field, "type": "quantitative", "scale": {"zero": True, "range": [0.32, 1]}, "legend": None}


def item_catalog(items):
    """Keep one label and unit total per stable item ID, even across renames."""
    catalog = (items.sort_values(["last_day", "name"])
               .drop_duplicates("item_id", keep="last")
               .set_index("item_id")[["name"]])
    catalog["units"] = items.groupby("item_id")["units"].sum()
    catalog["label"] = catalog["name"]
    twins = catalog["name"].duplicated(keep=False)
    for item_id in catalog.index[twins]:
        catalog.at[item_id, "label"] = f"{catalog.at[item_id, 'name']} ({item_id})"
    return catalog.sort_index().sort_values("units", ascending=False, kind="stable")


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
    candidates = [item for pair in strongest[["first_id", "second_id"]].itertuples(index=False, name=None)
                  for item in pair]
    selected = list(dict.fromkeys(candidates + catalog.index.tolist()))[:12]
    selected.sort(key=lambda item: (catalog.at[item, "label"].casefold(), item))
    labels = catalog.loc[selected, "label"].tolist()
    matrix = pd.DataFrame(0, index=labels, columns=labels, dtype="Int64")
    for label in labels:
        matrix.at[label, label] = pd.NA
    if len(selected) > 1:
        # Include weaker pairs between these items too; there are at most 66 pairs.
        pairs = pd.read_sql_query(text(query + """
            AND first_id = ANY(CAST(:ids AS text[]))
            AND second_id = ANY(CAST(:ids AS text[]))
            GROUP BY first_id, second_id
        """), db, params={**params, "ids": selected})
        for row in pairs.itertuples(index=False):
            a, b = catalog.at[row.first_id, "label"], catalog.at[row.second_id, "label"]
            matrix.at[a, b] = matrix.at[b, a] = int(row.receipts)
    return matrix


def bars(series, label, measure, horizontal=False, sort=None):
    frame = series.rename_axis(label).reset_index(name=measure)
    category = {"field": label, "type": "ordinal", "sort": sort}
    amount = {"field": measure, "type": "quantitative"}
    st.vega_lite_chart(frame, {"mark": {"type": "bar", "color": "#515ebd"},
        "encoding": {"x": amount if horizontal else category, "y": category if horizontal else amount,
                     "opacity": magnitude(measure), "tooltip": [category, amount]}})


def read_report(load):
    """Check the viewer and read the report in a single PostgreSQL snapshot."""
    try:
        conn = st.connection("workshop", type="sql")
    except (StreamlitAPIException, StreamlitSecretNotFoundError, SQLAlchemyError):
        st.error("Koneksi laporan belum tersedia. Hubungi pengelola dasbor.")
        return
    try:
        with conn.engine.connect().execution_options(isolation_level="REPEATABLE READ") as db:
            with db.begin():
                allowed = db.scalar(text("SELECT workshop_reporting.can_view(:email)"),
                                    {"email": st.user.email})
                if not allowed:
                    st.error("Dasbor tersedia untuk pemilik bengkel yang aktif.")
                    return

                return load(db)
    except SQLAlchemyError:
        st.error("Data bengkel belum dapat dimuat. Dasbor mencoba lagi secara berkala.")
        return


@st.fragment(run_every="2s")
def inventory():
    stock = read_report(lambda db: pd.read_sql_query(text("""
        SELECT sku, name, category, location, stock, unit, minimum, status,
               buy_price, sell_price, stock_value
        FROM workshop_reporting.inventory ORDER BY updated_at DESC, sku
    """), db))
    if stock is None:
        return
    totals = st.columns(2)
    totals[0].metric("Jenis barang aktif", len(stock))
    totals[1].metric("Nilai stok (harga beli)", rupiah(sum(map(int, stock.stock_value))))
    st.caption("Persediaan saat ini diperbarui setiap 2 detik. Barang yang terakhir berubah tampil paling atas.")
    if stock.empty:
        st.info("Belum ada barang aktif dalam persediaan.")
        return
    for field in ("buy_price", "sell_price", "stock_value"):
        stock[field] = stock[field].map(rupiah)
    st.dataframe(stock.rename(columns={
        "sku": "SKU", "name": "Nama barang", "category": "Kategori", "location": "Lokasi",
        "stock": "Stok", "unit": "Satuan", "minimum": "Batas minimum", "status": "Status",
        "buy_price": "Harga beli", "sell_price": "Harga jual", "stock_value": "Nilai stok",
    }), hide_index=True)


@st.fragment(run_every="15s")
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
        return hourly, items, catalog, matrix, stock, expense

    result = read_report(load)
    if result is None:
        return
    hourly, items, catalog, matrix, stock, expense = result

    revenue = hourly.revenue.sum()
    receipts = hourly.receipts.sum()
    profit = revenue - hourly.cogs.sum()
    metrics = [
        ("Pendapatan", rupiah(revenue)), ("Transaksi lunas", int(receipts)),
        ("Unit terjual", int(hourly.units.sum())), ("Laba kotor", rupiah(profit)),
        ("Margin kotor", f"{100 * profit / revenue if revenue else 0:.2f}%".replace(".", ",")),
        ("Rata-rata per nota", rupiah(revenue / receipts if receipts else 0)),
    ]
    for row in (metrics[:3], metrics[3:]):
        for column, (label, value) in zip(st.columns(3), row):
            column.metric(label, value)
    left, right = st.columns(2)
    with left:
        st.subheader("Pendapatan per kategori")
        if items.empty:
            st.caption("Belum ada penjualan pada periode ini.")
        else:
            bars(items.groupby("category")["revenue"].sum(), "Kategori", "Pendapatan", horizontal=True, sort="-x")
        st.subheader("Proporsi status stok saat ini")
        st.vega_lite_chart(stock, {"mark": {"type": "arc", "innerRadius": 46},
                            "encoding": {"theta": {"field": "products", "type": "quantitative"},
                                         "opacity": magnitude("products"),
                                         "color": {"field": "status", "type": "nominal", "title": "Status stok"},
                                         "tooltip": [{"field": "status", "title": "Status stok"},
                                                     {"field": "products", "title": "Jumlah barang"}]}})
        st.subheader("Transaksi per hari")
        day_names = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
        weekdays = hourly.groupby(pd.to_datetime(hourly.day).dt.weekday)["receipts"].sum().reindex(range(7), fill_value=0)
        weekdays.index = day_names
        if not weekdays.iloc[-1]:
            weekdays = weekdays.iloc[:-1]
        bars(weekdays, "Hari", "Nota", sort=weekdays.index.tolist())
        st.subheader("Barang yang dibeli bersama")
        if matrix.empty:
            st.caption("Belum ada barang atau jasa terjual pada periode ini.")
        else:
            labels = matrix.index.tolist()
            cells = pd.DataFrame(
                [(a, b, matrix.at[a, b]) for a in labels for b in labels if a != b],
                columns=["Barang pertama", "Barang kedua", "Nota bersama"],
            )
            if not cells.empty:
                st.vega_lite_chart(cells, {"mark": "rect", "encoding": {
                    "x": {"field": "Barang pertama", "type": "nominal", "sort": labels},
                    "y": {"field": "Barang kedua", "type": "nominal", "sort": labels},
                    "color": {"field": "Nota bersama", "type": "quantitative", "scale": {"scheme": "blues", "zero": True}},
                    "tooltip": [{"field": field} for field in cells.columns]}})
            else:
                st.caption("Hanya satu barang atau jasa terjual pada periode ini.")
            with st.expander("Lihat tabel keterkaitan"):
                st.table(matrix.astype("string").fillna(""))
    with right:
        st.subheader("10 barang dan jasa terlaris")
        ranking = catalog.head(10).set_index("label")["units"]
        if ranking.empty:
            st.caption("Belum ada barang atau jasa terjual.")
        else:
            bars(ranking, "Barang atau jasa", "Unit", horizontal=True, sort="-x")
        st.subheader("Pemasukan dan pengeluaran bulanan")
        def monthly(frame, column):
            return frame.groupby(pd.to_datetime(frame.day).dt.strftime("%Y-%m"))[column].sum()
        trend = pd.concat([monthly(hourly, "revenue"), monthly(expense, "expense")], axis=1).fillna(0)
        if trend.empty:
            st.caption("Belum ada pemasukan atau pengeluaran.")
        else:
            series = trend.rename(columns={"revenue": "Pemasukan", "expense": "Pengeluaran"}).rename_axis("Bulan").reset_index().melt("Bulan", var_name="Jenis", value_name="Rupiah")
            st.vega_lite_chart(series, {"encoding": {"x": {"field": "Bulan", "type": "ordinal"}, "y": {"field": "Rupiah", "type": "quantitative"},
                "color": {"field": "Jenis", "type": "nominal"}, "tooltip": [{"field": f} for f in ("Bulan", "Jenis", "Rupiah")]},
                "layer": [{"mark": "line"}, {"mark": {"type": "point", "filled": True, "size": 60}, "encoding": {"opacity": magnitude("Rupiah")}}]})
        st.subheader("Transaksi per jam (WIB)")
        bars(hourly.groupby("hour")["receipts"].sum().reindex(range(24), fill_value=0), "Jam", "Nota")
        st.subheader("Key Insight")
        if receipts:
            summary = (f"Pada periode yang dipilih, {int(receipts):,} nota lunas".replace(",", ".")
                       + f" mencakup {int(hourly.units.sum()):,} unit barang dan jasa. ".replace(",", ".")
                       + f"Pendapatan mencapai {rupiah(revenue)}, dengan rata-rata {rupiah(revenue / receipts)} per nota. "
                       + f"Harga pokok tercatat sebesar {rupiah(hourly.cogs.sum())}, sehingga "
                       + f"{'rugi' if profit < 0 else 'laba'} kotor mencapai {rupiah(abs(profit))}")
            if revenue > 0:
                summary += f" (margin {100 * profit / revenue:.2f}%)".replace(".", ",")
            summary += ". Angka tersebut belum memperhitungkan ongkos montir dan biaya operasional."
            if not ranking.empty:
                categories = items.groupby("category")["revenue"].sum()
                summary += (f" Kategori {categories.idxmax()} menyumbang pendapatan terbesar, yaitu {rupiah(categories.max())}, "
                            f"sedangkan {ranking.index[0]} mencatat penjualan terbanyak dengan {int(ranking.iloc[0])} unit.")
            by_hour = hourly.groupby("hour")["receipts"].sum()
            peak_hour = int(by_hour.idxmax())
            summary += (f" Pukul {peak_hour:02d}.00 hingga {peak_hour:02d}.59 WIB termasuk jam tersibuk "
                        f"dengan {int(by_hour.max())} nota.")
            critical = int(stock.loc[stock.status.eq("Perlu restok"), "products"].sum())
            if critical:
                summary += f" Saat ini, stok {critical} jenis barang berada pada atau di bawah batas minimum. Periksa jumlah fisiknya sebelum memesan kembali."
            st.write(summary)
        else:
            st.write("Belum ada nota lunas pada periode ini.")
    st.caption("Warna yang lebih pekat menunjukkan nilai yang lebih tinggi pada grafik yang sama.")
    st.caption("Diperbarui pukul " + datetime.now(ZoneInfo("Asia/Jakarta")).strftime("%H.%M.%S WIB"))


report = st.radio("Laporan", ["Kinerja penjualan", "Persediaan saat ini"], horizontal=True)
if report == "Persediaan saat ini":
    inventory()
else:
    today = datetime.now(ZoneInfo("Asia/Jakarta")).date()
    period = st.date_input("Periode penjualan (WIB)", (today.replace(day=1), today),
                           min_value=date(2000, 1, 1), max_value=today)
    if len(period) != 2:
        st.info("Pilih tanggal awal dan akhir.")
    elif (period[1] - period[0]) > timedelta(days=3660):
        st.warning("Pilih periode maksimal sepuluh tahun.")
    else:
        dashboard(period)
