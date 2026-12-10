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
    st.error("Konfigurasi masuk Google belum tersedia. Hubungi pengelola dashboard.")
    st.stop()
if not login_status:
    st.write("Masuk dengan akun Google yang terdaftar di bengkel.")
    if st.button("Masuk dengan Google"):
        st.login()
    st.stop()

if not st.user.get("email") or st.user.get("email_verified") is not True:
    st.error("Alamat email akun harus terverifikasi.")
    st.stop()

today = datetime.now(ZoneInfo("Asia/Jakarta")).date()
period = st.date_input("Periode penjualan (WIB)", (today.replace(day=1), today),
                       min_value=date(2000, 1, 1), max_value=today)
if len(period) != 2:
    st.info("Pilih tanggal awal dan akhir.")
    st.stop()
if (period[1] - period[0]) > timedelta(days=3660):
    st.warning("Pilih periode maksimal sepuluh tahun.")
    st.stop()


def rupiah(amount):
    return "Rp" + f"{amount:,.0f}".replace(",", ".")


@st.fragment(run_every="15s")
def dashboard():
    params = {"start": period[0], "end": period[1]}
    where = " WHERE day BETWEEN :start AND :end"
    try:
        conn = st.connection("workshop", type="sql")
    except (StreamlitAPIException, StreamlitSecretNotFoundError, SQLAlchemyError):
        st.error("Koneksi laporan belum tersedia. Hubungi pengelola dashboard.")
        return
    try:
        with conn.engine.connect().execution_options(isolation_level="REPEATABLE READ") as db:
            with db.begin():
                allowed = db.scalar(text("SELECT workshop_reporting.can_view(:email)"),
                                    {"email": st.user.email})
                if not allowed:
                    st.error("Dashboard tersedia untuk pemilik dan kasir aktif.")
                    return

                def query(sql):
                    return pd.read_sql_query(text(sql), db, params=params)

                hourly = query("SELECT * FROM workshop_reporting.sales_hourly" + where)
                items = query("SELECT name, category, units, revenue FROM workshop_reporting.item_daily" + where)
                pairs = query("SELECT first_item, second_item, sum(receipts) AS receipts "
                              "FROM workshop_reporting.basket_pairs" + where +
                              " GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT 24")
                stock = query("SELECT status, products FROM workshop_reporting.stock_status")
                expense = query("SELECT day, expense FROM workshop_reporting.expense_daily" + where)
    except SQLAlchemyError:
        st.error("Data bengkel belum dapat dimuat. Dashboard mencoba lagi secara berkala.")
        return

    revenue = hourly.revenue.sum()
    receipts = hourly.receipts.sum()
    profit = revenue - hourly.cogs.sum()
    metrics = [
        ("Pendapatan", rupiah(revenue)), ("Transaksi lunas", int(receipts)),
        ("Unit terjual", int(hourly.units.sum())), ("Laba kotor", rupiah(profit)),
        ("Margin kotor", f"{100 * profit / revenue if revenue else 0:.2f}%"),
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
            st.bar_chart(items.groupby("category")["revenue"].sum(), horizontal=True)
        st.subheader("Proporsi status stok saat ini")
        st.vega_lite_chart(stock, {"mark": {"type": "arc", "innerRadius": 46},
                            "encoding": {"theta": {"field": "products", "type": "quantitative"},
                                         "color": {"field": "status", "type": "nominal"},
                                         "tooltip": [{"field": "status"}, {"field": "products"}]}})
        st.subheader("Transaksi per hari")
        day_names = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
        weekdays = hourly.groupby(pd.to_datetime(hourly.day).dt.weekday)["receipts"].sum().reindex(range(7), fill_value=0)
        weekdays.index = day_names
        st.bar_chart(weekdays, sort=False)
        st.subheader("Barang yang dibeli bersama")
        if pairs.empty:
            st.caption("Belum ada nota dengan pasangan barang pada periode ini.")
        else:
            st.vega_lite_chart(pairs, {"mark": "rect", "encoding": {
                "x": {"field": "first_item", "type": "nominal", "title": "Item pertama"},
                "y": {"field": "second_item", "type": "nominal", "title": "Item kedua"},
                "color": {"field": "receipts", "type": "quantitative", "title": "Nota"},
                "tooltip": [{"field": f} for f in ("first_item", "second_item", "receipts")]}})
    with right:
        st.subheader("10 item paling laris")
        ranking = items.groupby("name")["units"].sum().sort_values(ascending=False).head(10)
        if ranking.empty:
            st.caption("Belum ada barang atau jasa terjual.")
        else:
            st.bar_chart(ranking, horizontal=True, sort="-units")
        st.subheader("Pemasukan dan pengeluaran bulanan")
        def monthly(frame, column):
            return frame.groupby(pd.to_datetime(frame.day).dt.strftime("%Y-%m"))[column].sum()
        trend = pd.concat([monthly(hourly, "revenue"), monthly(expense, "expense")], axis=1).fillna(0)
        if trend.empty:
            st.caption("Belum ada pemasukan atau pengeluaran.")
        else:
            st.line_chart(trend.rename(columns={"revenue": "Pemasukan", "expense": "Pengeluaran"}))
        st.subheader("Transaksi per jam (WIB)")
        st.bar_chart(hourly.groupby("hour")["receipts"].sum().reindex(range(24), fill_value=0))
        st.subheader("Key Insight")
        if receipts:
            st.write(f"{int(receipts)} nota lunas menghasilkan laba kotor {rupiah(profit)}.")
            if not ranking.empty:
                st.write(f"Item terlaris adalah {ranking.index[0]} dengan {int(ranking.iloc[0])} unit.")
        else:
            st.write("Belum ada nota lunas pada periode ini.")
    st.caption("Diperbarui pukul " + datetime.now(ZoneInfo("Asia/Jakarta")).strftime("%H.%M.%S WIB"))


dashboard()
