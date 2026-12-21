"""Presentation adapted from the Capstone team's Data Science dashboard."""
from datetime import timedelta
from html import escape

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st


DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]


def number(value):
    return f"{int(round(value)):,}".replace(",", ".")


def rupiah(value):
    return ("-" if value < 0 else "") + "Rp" + number(abs(value))


def archive_summary(filtered, current, period, archive_start, status, category, item):
    """Only aggregate synthetic lines that already match the same non-date filters."""
    def totals(lines):
        revenue = lines.revenue.sum()
        return (lines.sale_id.nunique(), lines.quantity.sum(), revenue, revenue - lines.cogs.sum())

    def describe(bounds, values):
        count, units, revenue, gross = values
        return (f"{bounds[0]:%d/%m/%Y} sampai {bounds[1]:%d/%m/%Y} WIB\n"
                f"{number(count)} nota · {number(units)} unit\n"
                f"Penjualan {rupiah(revenue)} · Laba kotor {rupiah(gross)}")

    days = (period[1] - period[0]).days + 1
    preceding = (period[0] - timedelta(days=days), period[0] - timedelta(days=1))
    values = totals(current)
    lines = ["Arsip sintetis Bengkel Terus Jaya", f"{status} · {category} · {item}", "",
             "Periode pilihan", describe(period, values)]
    if preceding[0] < archive_start:
        lines.append(f"\nPeriode pembanding selama {days} hari tidak tersedia secara lengkap. "
                     f"Arsip dimulai pada {archive_start:%d/%m/%Y}.")
    else:
        previous = filtered.loc[filtered.date.between(*map(pd.Timestamp, preceding))]
        reference = totals(previous)
        lines.extend(["", "Periode sebelumnya", describe(preceding, reference), "", "Selisih terhadap periode sebelumnya"])
        for label, new, old, formatter in zip(("Nota", "Unit", "Penjualan", "Laba kotor"), values, reference,
                                               (number, number, rupiah, rupiah)):
            delta = new - old
            direction = "naik" if delta > 0 else "turun"
            lines.append(f"{label} {direction} {formatter(abs(delta))}" if delta else f"{label} tetap")
    lines.append("\nLaba kotor belum dikurangi ongkos montir dan biaya operasional.")
    if status != "Lunas":
        lines.append("Nilai nota yang belum lunas tidak menunjukkan kas yang sudah diterima.")
    return "\n".join(lines)


def apply_brand():
    # The container keys scope layout changes to this dashboard.
    st.html("""
        <style>
        [data-testid="stMainBlockContainer"] {max-width: 1510px; padding-top: 2.3rem}
        .st-key-workshop_kpis [data-testid="stHorizontalBlock"] {
            display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: .65rem;
        }
        .st-key-workshop_kpis [data-testid="stColumn"] {width: 100%; min-width: 0}
        .st-key-workshop_kpis [data-testid="stMetric"] {
            height: 100%; min-width: 0; padding: .7rem .85rem; border-radius: 16px;
            border: 1px solid color-mix(in srgb, currentColor 24%, transparent);
            border-left: 3px solid #886cd1;
            background: color-mix(in srgb, currentColor 4%, transparent);
        }
        .st-key-workshop_kpis [data-testid="stMetricValue"] > div {
            font-size: clamp(.95rem,1.15vw,1.35rem); font-weight: 700;
        }
        .workshop-insight {text-align: justify; line-height: 1.65}
        @media(max-width: 1250px) {
            .st-key-workshop_kpis [data-testid="stHorizontalBlock"] {grid-template-columns: repeat(3,minmax(0,1fr))}
        }
        @media(max-width: 640px) {
            .st-key-workshop_kpis [data-testid="stHorizontalBlock"] {grid-template-columns: repeat(2,minmax(0,1fr))}
            .workshop-insight {text-align: start}
        }
        </style>""")


def draw(fig, height, right=14, bottom=20):
    text_color = "#f0effa" if st.context.theme.type == "dark" else "#363650"
    fig.update_layout(template="streamlit", height=height, margin=dict(l=12, r=right, t=20, b=bottom),
                      coloraxis_showscale=False, font=dict(size=12, color=text_color),
                      legend_font_color=text_color)
    fig.update_xaxes(automargin=True, tickfont_color=text_color, title_font_color=text_color)
    fig.update_yaxes(automargin=True, tickfont_color=text_color, title_font_color=text_color)
    fig.update_traces(outsidetextfont_color=text_color, selector=dict(type="bar"))
    st.plotly_chart(fig, theme="streamlit", config={"displaylogo": False, "responsive": True})


def item_axis_labels(catalog, labels, limit):
    """Preserve stable categories in the plot and keep their axis labels readable."""
    items = catalog.reset_index().set_index("label").loc[list(labels)]
    def shorten(name):
        return name if len(name) <= limit else name[:limit - 1].rstrip() + "…"

    names = items.name.map(shorten)
    display = names.copy()
    for name, group in items.groupby(names):
        if len(group) < 2:
            continue
        categories = group.category.map(shorten)
        distinct = ~categories.duplicated(keep=False)
        display.loc[categories.index[distinct]] = name + " · " + categories[distinct]
        ids = group.loc[~distinct, "item_id"].astype(str)
        width = 4
        while ids.str[:width].duplicated().any():
            width += 1
        display.loc[ids.index] = name + " · " + ids.str[:width]
    return display.to_dict()


def horizontal_bars(values, measure, scale, money=False, axis_labels=None):
    if values.empty:
        st.caption("Belum ada penjualan yang sesuai dengan pilihan ini.")
        return
    values = values.sort_values(ascending=True)
    frame = values.rename_axis("item").reset_index(name="value")
    frame["label"] = frame.value.map(rupiah if money else number)
    fig = px.bar(frame, x="value", y="item", orientation="h", text="label", color="value",
                 color_continuous_scale=scale, labels={"value": measure, "item": ""}, custom_data=["label"])
    fig.update_traces(textposition="outside", cliponaxis=False, hovertemplate="%{y}<br>%{customdata[0]}<extra></extra>")
    if axis_labels:
        fig.update_yaxes(tickmode="array", tickvals=frame.item, ticktext=frame.item.map(axis_labels))
    draw(fig, 380, right=105 if money else 55)


def source_totals(sales, archive_end):
    """Reconcile selected lines without counting multi-item receipts more than once."""
    sources = sales.date.le(pd.Timestamp(archive_end)).map({True: "Arsip sintetis", False: "Bengkel"})
    totals = sales.groupby([sources.rename("Sumber"), "status"]).agg(
        Nota=("sale_id", "nunique"), Unit=("quantity", "sum"), Pendapatan=("revenue", "sum"),
    ).reset_index().rename(columns={"status": "Status"})
    totals["Status"] = totals.Status.replace({"lunas": "Lunas", "pending": "Menunggu", "selesai": "Selesai"})
    totals["Pendapatan"] = totals.Pendapatan.map(rupiah)
    return totals


def monthly_totals(hourly, expense, period):
    """Both the chart and table use the same months, including gaps in activity."""
    sales = hourly.groupby(pd.to_datetime(hourly.day).dt.strftime("%Y-%m"))[["revenue", "receipts"]].sum()
    outgoing = expense.groupby(pd.to_datetime(expense.day).dt.strftime("%Y-%m"))["expense"].sum()
    trend = pd.concat([sales, outgoing], axis=1)
    if trend.empty:
        return trend
    months = pd.period_range(*period, freq="M").astype(str)
    return trend.reindex(months).fillna(0)


def sales_panels(result, source, period, details=None):
    if st.context.theme.type == "dark":
        purple, orange, negative = "#b0a1ff", "#f0a067", "#ea8895"
        blue_scale = ["#7961ad", "#a08acc", purple, "#d8cfff"]
        orange_scale = ["#aa7048", orange, "#ffd2a7"]
    else:
        purple, orange, negative = "#5643dc", "#b34b22", "#a74257"
        blue_scale = ["#947bce", "#795ec0", purple, "#3628a3"]
        orange_scale = ["#ba784e", orange, "#87391a"]
    hourly, items, catalog, matrix, stock, expense = result
    revenue = hourly.revenue.sum()
    receipts = int(hourly.receipts.sum())
    units = int(hourly.units.sum())
    cogs = hourly.cogs.sum()
    profit = revenue - cogs
    margin = f"{100 * profit / revenue if revenue else 0:.2f}%".replace(".", ",")
    average = rupiah(revenue / receipts if receipts else 0)
    live = source == "live"
    archive = source == "archive"
    if live and not receipts:
        st.info("Belum ada nota lunas pada periode ini. Periksa tanggal pembayaran atau pilih 30 hari terakhir di panel kiri.")
    metrics = [("Pendapatan", rupiah(revenue)), ("Laba kotor", rupiah(profit)),
               ("Transaksi lunas" if live else "Jumlah nota", int(receipts) if live else number(receipts)),
               ("Unit terjual", units if live else number(units)), ("Margin kotor", margin),
               ("Rata-rata per nota", average)]
    with st.container(key="workshop_kpis"):
        for card, (label, value) in zip(st.columns(6), metrics):
            card.metric(label, value)

    categories = items.groupby("category")["revenue"].sum()
    ranking = catalog.head(10).set_index("label")["units"]
    first, second = st.columns([1.15, 1])
    with first.container(border=True):
        st.subheader("Pendapatan per kategori")
        horizontal_bars(categories, "Pendapatan (Rp)", blue_scale, money=True)
    with second.container(border=True):
        st.subheader("10 barang dan jasa terlaris")
        horizontal_bars(ranking, "Unit terjual", orange_scale, axis_labels=item_axis_labels(catalog, ranking.index, 21))

    first, second = st.columns([.95, 1.15])
    with first.container(border=True):
        st.subheader("Status stok pada akhir arsip" if archive else "Status persediaan saat ini")
        if stock.empty:
            st.caption("Belum ada barang persediaan yang sesuai.")
        else:
            fig = px.pie(stock, names="status", values="products", color="status", hole=.5,
                         color_discrete_map={"Aman": purple, "Perlu restok": orange, "Saldo arsip negatif": negative})
            fig.update_traces(textinfo="percent+label", hovertemplate="%{label}<br>%{value} jenis barang<extra></extra>")
            fig.update_layout(showlegend=False)
            draw(fig, 310)
        if archive:
            st.caption("Saldo rekonstruksi per 31 Desember 2025. Saldo negatif menandai persoalan kualitas arsip.")
        else:
            st.caption("Saldo seluruh barang aktif saat ini. Filter penjualan hanya memengaruhi nota. Persediaan diperbarui dari PostgreSQL.")
    with second.container(border=True):
        st.subheader("Transaksi per hari")
        week = hourly.groupby(pd.to_datetime(hourly.day).dt.weekday)["receipts"].sum().reindex(range(7), fill_value=0)
        week.index = DAYS
        if not week.iloc[-1]:
            week = week.iloc[:-1]
        fig = px.bar(x=week.index, y=week, color=week, text=week, color_continuous_scale=blue_scale,
                     labels={"x": "Hari operasional", "y": "Jumlah nota"})
        fig.update_traces(textposition="outside", cliponaxis=False, hovertemplate="%{x}<br>%{y} nota<extra></extra>")
        draw(fig, 340)

    first, second = st.columns(2)
    with first.container(border=True):
        st.subheader("Penjualan dan pengeluaran bulanan")
        trend = monthly_totals(hourly, expense, period)
        if trend.empty:
            st.caption("Belum ada penjualan atau pengeluaran pada periode ini.")
        else:
            fig = go.Figure()
            for column, label, color in [("revenue", "Penjualan", purple), ("expense", "Pengeluaran", orange)]:
                fig.add_trace(go.Scatter(x=trend.index, y=trend[column], name=label, mode="lines+markers",
                                         line=dict(color=color, width=3), customdata=trend[column].map(rupiah),
                                         hovertemplate="%{x}<br>%{customdata}<extra>%{fullData.name}</extra>"))
            fig.update_layout(legend=dict(orientation="h"), yaxis_title="Nominal (Rp)")
            draw(fig, 350)
            with st.expander("Rincian per bulan"):
                st.caption("Hanya tanggal terpilih yang dihitung, termasuk pada bulan pertama dan terakhir. "
                           "Nol berarti tidak ada nilai tercatat untuk pilihan itu. "
                           "Pengeluaran tetap mencakup seluruh bengkel.")
                st.dataframe(pd.DataFrame({
                    "Bulan": trend.index, "Nota": trend.receipts.astype(int),
                    "Penjualan": trend.revenue.map(rupiah), "Pengeluaran": trend.expense.map(rupiah),
                }), hide_index=True)
        st.caption("Pengeluaran meliputi belanja stok, ongkos montir, dan biaya operasional seluruh bengkel pada periode terpilih.")
    with second.container(border=True):
        st.subheader("Transaksi per jam (WIB)")
        hours = hourly.groupby("hour")["receipts"].sum().reindex(range(24), fill_value=0)
        labels = [f"{hour:02d}.00" for hour in hours.index]
        fig = go.Figure(go.Scatter(x=labels, y=hours, mode="lines+markers", line=dict(color=purple, width=3),
                                   marker=dict(size=7, color=orange), hovertemplate="%{x} WIB<br>%{y} nota<extra></extra>"))
        fig.update_layout(yaxis_title="Jumlah nota", xaxis_title="Jam (WIB)", xaxis_type="category")
        draw(fig, 350)

    with st.container(border=True):
        st.subheader("Barang dan jasa yang dibeli bersama")
        if len(matrix) > 1:
            grid = matrix.astype(float)
            text = matrix.astype("string").fillna("")
            fig = go.Figure(go.Heatmap(z=grid, x=grid.columns, y=grid.index, text=text, texttemplate="%{text}",
                                       colorscale=blue_scale, zmin=0, colorbar=dict(title="Nota"),
                                       hoverongaps=False, hovertemplate="%{y} · %{x}<br>%{z} nota<extra></extra>"))
            axis_labels = item_axis_labels(catalog, grid.columns, 16)
            ticktext = [axis_labels[label] for label in grid.columns]
            fig.update_xaxes(tickmode="array", tickvals=grid.columns, ticktext=ticktext)
            fig.update_yaxes(autorange="reversed", tickmode="array", tickvals=grid.index, ticktext=ticktext)
            draw(fig, 450, bottom=35)
        else:
            st.caption("Pilih periode dengan sedikitnya dua barang atau jasa untuk melihat keterkaitan.")
        if not matrix.empty:
            with st.expander("Lihat tabel keterkaitan"):
                st.table(matrix.astype("string").fillna(""))

    if details is not None:
        with st.container(border=True):
            st.markdown("#### Rincian penjualan dan laba per barang atau jasa")
            if details.empty:
                st.caption("Belum ada rincian yang sesuai dengan filter.")
            else:
                detail = details.sort_values(["revenue", "category", "name"], ascending=[False, True, True])
                detail = detail.assign(profit=detail.revenue - detail.cogs)
                for column in ["revenue", "profit"]:
                    detail[column] = detail[column].map(rupiah)
                detail = detail[["category", "name", "receipts", "units", "revenue", "profit"]].rename(columns={
                    "category": "Kategori", "name": "Barang atau jasa", "receipts": "Jumlah nota",
                    "units": "Unit terjual", "revenue": "Pendapatan", "profit": "Laba kotor"})
                st.dataframe(detail, hide_index=True)

    with st.container(border=True):
        st.subheader("Key Insight")
        if not receipts:
            st.write("Belum ada nota yang sesuai dengan filter.")
            return
        peak = int(hours.idxmax())
        message = (f"<strong>{number(receipts)} nota</strong> mencakup {number(units)} unit barang dan jasa. "
                   f"Nilai penjualan mencapai <strong>{rupiah(revenue)}</strong>, atau rata-rata {average} per nota. "
                   f"Dengan harga pokok {rupiah(cogs)}, {'laba' if profit >= 0 else 'rugi'} kotor mencapai "
                   f"<strong>{rupiah(abs(profit))}</strong> dengan margin {margin}. "
                   "Nilai ini belum memperhitungkan ongkos montir dan biaya operasional. ")
        if not ranking.empty:
            message += (f"Pendapatan terbesar berasal dari kategori <strong>{escape(str(categories.idxmax()))}</strong>, "
                        f"sedangkan <strong>{escape(str(catalog.iloc[0]['name']))}</strong> paling banyak terjual. ")
        message += f"Pukul <strong>{peak:02d}.00 sampai {peak:02d}.59 WIB</strong> mencatat {number(hours.max())} nota."
        st.html(f'<p class="workshop-insight">{message}</p>')
