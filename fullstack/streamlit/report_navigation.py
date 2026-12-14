"""Open protected reports outside an embed and resume their filters after OIDC."""
from urllib.parse import urlencode, urlsplit, urlunsplit

import streamlit as st


REPORT_FILTERS = {
    "Kinerja penjualan": ("sales_period",),
    "Arsip dan penjualan baru": ("combined_period", "kategori", "status", "barang"),
    "Persediaan saat ini": (),
}


def report_query(report):
    params = [("laporan", report)]
    for key in (*REPORT_FILTERS[report], "tema"):
        params.extend((key, value) for value in st.query_params.get_all(key))
    return urlencode(params)


def public_app_url():
    url = urlsplit(st.context.url or "")
    path = url.path
    # Community Cloud serves the Streamlit runtime in an inner frame at /~/+/.
    if (url.hostname or "").endswith(".streamlit.app") and path.startswith("/~/+/"):
        path = path.removeprefix("/~/+")
    return urlunsplit((url.scheme, url.netloc, path, "", ""))


def login_navigation(report, login_status, has_report):
    """Only a fresh, signed-in landing without an explicit choice can resume a report."""
    if st.context.is_embedded:
        return None
    if login_status is False and report in REPORT_FILTERS:
        return {"pending": report_query(report)}
    if login_status and not has_report and report != "Arsip penjualan":
        return {"resume": public_app_url()}
    return {}
