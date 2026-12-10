"""Render the Streamlit application with bounded fixtures in the CI runner."""
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import pandas as pd
import streamlit as st
from streamlit.testing.v1 import AppTest


class Viewer(dict):
    is_logged_in = True
    email = "viewer@example.test"


class DashboardTests(unittest.TestCase):
    def test_identity_required_before_connecting_to_database(self):
        guests = [
            ({}, "Konfigurasi masuk Google belum tersedia."),
            (Viewer(email=Viewer.email, email_verified=False), "Alamat email akun harus terverifikasi."),
        ]
        for guest, message in guests:
            with self.subTest(message=message), patch.object(st, "user", guest), patch.object(st, "connection") as connect:
                app = AppTest.from_file(str(Path(__file__).with_name("dashboard.py"))).run(timeout=120)
                self.assertFalse(list(app.exception))
                self.assertTrue(app.error[0].value.startswith(message))
                connect.assert_not_called()

    def render(self, allowed, populated=False):
        connection = MagicMock()
        db = connection.engine.connect.return_value.execution_options.return_value.__enter__.return_value
        db.scalar.return_value = allowed
        tables = {
            "sales_hourly": (["day", "hour", "revenue", "receipts", "units", "cogs"], ["2026-12-01", 10, 25000, 1, 2, 5000]),
            "item_daily": (["name", "category", "units", "revenue"], ["Oli", "Pelumas", 2, 25000]),
            "basket_pairs": (["first_item", "second_item", "receipts"], ["Oli", "Busi", 1]),
            "stock_status": (["status", "products"], ["Aman", 1]),
            "expense_daily": (["day", "expense"], ["2026-12-01", 10000]),
        }

        def query(sql, *args, **kwargs):
            columns, row = next(value for key, value in tables.items() if key in str(sql))
            return pd.DataFrame([row] if populated else [], columns=columns)

        with patch.object(st, "user", Viewer(email=Viewer.email, email_verified=True)), \
             patch.object(st, "connection", return_value=connection), \
             patch.object(pd, "read_sql_query", side_effect=query) as reads:
            app = AppTest.from_file(str(Path(__file__).with_name("dashboard.py"))).run(timeout=120)
            self.assertEqual([], list(app.exception))
            self.assertEqual(5 if allowed else 0, reads.call_count, [msg.value for msg in (*app.error, *app.info, *app.warning)])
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
