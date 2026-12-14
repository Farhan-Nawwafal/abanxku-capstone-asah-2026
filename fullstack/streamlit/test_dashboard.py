"""Render the Streamlit application with bounded fixtures in the CI runner."""
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlsplit

import pandas as pd
import streamlit as st
from streamlit.testing.v1 import AppTest


class Viewer(dict):
    is_logged_in = True
    email = "viewer@example.test"


class DashboardTests(unittest.TestCase):
    def test_public_url_excludes_cloud_frame_path_and_embed_flags(self):
        from report_navigation import public_app_url

        cloud = "https://dashboard-yonk-jaya-terus.streamlit.app"
        for internal, public in [
            (cloud + "/~/+", cloud + "/"),
            (cloud + "/~/+/", cloud + "/"),
            ("https://example.org/dasbor/", "https://example.org/dasbor/"),
        ]:
            with self.subTest(url=internal), patch.object(
                st, "context", SimpleNamespace(url=internal + "?embed=true&embed_options=show_toolbar")
            ):
                self.assertEqual(public, public_app_url())

    def test_embedded_live_reports_open_standalone_before_auth_or_sql(self):
        public = "https://dashboard-yonk-jaya-terus.streamlit.app"
        context = SimpleNamespace(is_embedded=True, url=public + "/~/+", theme=SimpleNamespace(type="light"))
        reports = ("Kinerja penjualan", "Persediaan saat ini", "Arsip dan penjualan baru")
        for user in (SimpleNamespace(is_logged_in=False), Viewer(email=Viewer.email, email_verified=True)):
            with patch.object(st, "context", context), patch.object(st, "user", user), \
                 patch.object(st, "connection") as connect, patch.object(st, "login") as login:
                app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
                app.query_params.update({"embed": "true", "embed_options": "show_toolbar"})
                app.run(timeout=120)
                self.assertEqual("Arsip penjualan", app.radio[0].value)
                self.assertEqual(6, len(app.metric))
                for report in reports:
                    app.query_params["sales_period"] = ["2026-12-01", "2026-12-10"]
                    app.radio[0].set_value(report).run(timeout=120)
                    self.assertFalse(list(app.exception))
                    self.assertFalse(list(app.button))
                    self.assertFalse(list(app.metric))
                    link = app.get("link_button")[0].proto.url
                    self.assertEqual(public + "/", link.split("?")[0])
                    expected = {"laporan": [report]}
                    if report == "Kinerja penjualan":
                        expected["sales_period"] = ["2026-12-01", "2026-12-10"]
                    self.assertEqual(expected, parse_qs(urlsplit(link).query))
                connect.assert_not_called()
                login.assert_not_called()

    def test_standalone_report_link_runs_google_login_only_after_click(self):
        with patch.object(st, "user", SimpleNamespace(is_logged_in=False)), \
             patch.object(st, "connection") as connect, patch.object(st, "login") as login:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py")))
            app.query_params["laporan"] = "Persediaan saat ini"
            app.run(timeout=120)
            self.assertFalse(list(app.exception))
            self.assertEqual("Persediaan saat ini", app.radio[0].value)
            self.assertEqual("Masuk dengan Google", app.button[0].label)
            login.assert_not_called()
            app.button[0].click().run(timeout=120)
            login.assert_called_once_with()
            connect.assert_not_called()

    def test_identity_required_before_connecting_to_database(self):
        guests = [
            ({}, "Konfigurasi masuk Google belum tersedia."),
            (Viewer(email=Viewer.email, email_verified=False), "Alamat email akun harus terverifikasi."),
        ]
        for guest, message in guests:
            with self.subTest(message=message), patch.object(st, "user", guest), patch.object(st, "connection") as connect:
                app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
                for report in ("Kinerja penjualan", "Persediaan saat ini", "Arsip dan penjualan baru"):
                    app.radio[0].set_value(report).run(timeout=120)
                    self.assertFalse(list(app.exception))
                    self.assertTrue(app.error[0].value.startswith(message))
                    self.assertFalse(list(app.metric))
                connect.assert_not_called()

    def test_guest_archive_reconciles_with_reference_and_filters(self):
        # Reference totals from the reconciled synthetic archive, independent of the renderer.
        def metrics(app):
            self.assertFalse(list(app.exception))
            self.assertFalse(list(app.error))
            return {metric.label: metric.value for metric in app.metric}

        def select(app, label, value):
            selector = next(widget for widget in app.selectbox if widget.label == label)
            selector.set_value(value)

        with patch.object(st, "user", {}), patch.object(st, "connection") as connect:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
            self.assertEqual("Arsip penjualan", app.radio[0].value)
            self.assertEqual({
                "Pendapatan": "Rp4.637.507.712", "Jumlah nota": "7.770", "Unit terjual": "57.174",
                "Laba kotor": "Rp1.227.867.712", "Margin kotor": "26,48%", "Rata-rata per nota": "Rp596.848",
            }, metrics(app))
            select(app, "Status nota", "Menunggu")
            app.run(timeout=120)
            self.assertEqual("836", metrics(app)["Jumlah nota"])
            self.assertEqual("Rp507.930.532", metrics(app)["Pendapatan"])

            app.date_input[0].set_value((date(2024, 1, 1), date(2024, 1, 31)))
            select(app, "Kategori", "Oli")
            app.run(timeout=120)
            january = metrics(app)
            self.assertEqual(("21", "69", "Rp3.978.000", "Rp903.000"),
                             tuple(january[key] for key in ("Jumlah nota", "Unit terjual", "Pendapatan", "Laba kotor")))

            select(app, "Barang atau jasa", "texal matic")
            app.run(timeout=120)
            item = metrics(app)
            self.assertEqual(("2", "4", "Rp256.000"),
                             tuple(item[key] for key in ("Jumlah nota", "Unit terjual", "Pendapatan")))
            connect.assert_not_called()

    def render(self, allowed, populated=False, multiple=False):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = allowed
        tables = {
            "sales_hourly": (["day", "hour", "revenue", "receipts", "units", "cogs"], ["2026-12-01", 10, 25000, 1, 2, 5000]),
            "item_daily": (["item_id", "name", "category", "units", "revenue", "last_day"],
                           ["oli", "Oli", "Pelumas", 2, 25000, "2026-12-01"]),
            "basket_pair_ids": (["first_id", "second_id", "receipts"], None),
            "stock_status": (["status", "products"], ["Aman", 1]),
            "expense_daily": (["day", "expense"], ["2026-12-01", 10000]),
        }

        def query(sql, *args, **kwargs):
            key = next(key for key in tables if key in str(sql))
            columns, row = tables[key]
            rows = [row] if populated and row is not None else []
            if multiple and key == "item_daily":
                rows += [
                    ["b", "Filter", "Mesin", 3, 3000, "2026-12-01"],
                    ["b", "Filter lama", "Mesin", 2, 1000, "2026-11-30"],
                    ["c", "Filter", "Mesin", 4, 4000, "2026-12-01"],
                    ["d", "Ring", "Mesin", 1, 1000, "2026-12-01"],
                ]
            if multiple and key == "basket_pair_ids":
                rows = [["b", "c", 2]]
                if "ANY" in str(sql):
                    self.assertEqual(["b", "c", "oli", "d"], kwargs["params"]["ids"])
                    rows += [["b", "oli", 1]]
            return pd.DataFrame(rows, columns=columns)

        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", side_effect=query) as reads:
            app = AppTest.from_file(str(Path(__file__).with_name("app.py"))).run(timeout=120)
            self.assertEqual([], list(app.exception))
            self.assertEqual((6 if multiple else 5) if allowed else 0, reads.call_count,
                             [msg.value for msg in (*app.error, *app.info, *app.warning)])
            return app

    def test_inactive_or_unauthorized_viewer(self):
        self.assertEqual(1, len(self.render(False).error))

    def test_empty_and_populated_workshop(self):
        for populated in [False, True]:
            with self.subTest(populated=populated):
                app = self.render(True, populated)
                self.assertEqual(6, len(app.metric))
                self.assertEqual(8, len(app.subheader))
                self.assertEqual("Rp25.000" if populated else "Rp0", app.metric[0].value)
                self.assertEqual("80,00%" if populated else "0,00%", app.metric[4].value)
                if populated:
                    self.assertEqual("", app.table[0].value.at["Oli", "Oli"])

    def test_symmetric_matrix_uses_stable_ids_and_keeps_sparse_pairs(self):
        matrix = self.render(True, populated=True, multiple=True).table[0].value
        self.assertEqual(["Filter (b)", "Filter (c)", "Oli", "Ring"], list(matrix.columns))
        pd.testing.assert_frame_equal(matrix, matrix.T)
        self.assertEqual("2", matrix.at["Filter (b)", "Filter (c)"])
        self.assertEqual("1", matrix.at["Oli", "Filter (b)"])
        self.assertEqual("0", matrix.at["Ring", "Oli"])
        self.assertTrue(all(matrix.at[label, label] == "" for label in matrix.index))
