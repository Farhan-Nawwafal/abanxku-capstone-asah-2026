"""Keep report filters consistent across Streamlit, the web modal and OIDC."""
from datetime import date
from urllib.parse import urlencode, urlsplit, urlunsplit

import streamlit as st


REPORT_FILTERS = {
    "Kinerja penjualan": ("sales_period",),
    "Arsip dan penjualan baru": ("combined_period", "kategori", "status", "barang"),
    "Persediaan saat ini": (),
}
ARCHIVE_FILTERS = ("archive_period", "kategori", "status", "barang")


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
    period = st.sidebar.date_input(label, initial, min_value=minimum, max_value=maximum, key=key)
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
