"""Render the real dashboard against the integration fixture using its reporting role."""
import json
import os
import sys
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch

import streamlit as st
from sqlalchemy.engine import make_url
from streamlit.testing.v1 import AppTest

if os.environ.get("INTEGRATION_TEST_DATABASE") != "true":
    raise RuntimeError("A dedicated integration database is required")
url = make_url(os.environ["DATABASE_URL"])
if not url.database or not url.database.endswith("_test"):
    raise RuntimeError("Unexpected integration database")
params = dict(url.query)
params.pop("schema", None)
params["options"] = "-c role=yonk_reporting -c default_transaction_read_only=on"
url = url.set(drivername="postgresql+psycopg2", query=params)

class VerifiedViewer(dict):
    is_logged_in = True
    email = "owner@example.test"

entry = Path(__file__).resolve().parents[1] / "streamlit/app.py"
with TemporaryDirectory() as directory:
    config = Path(directory) / "secrets.toml"
    config.write_text("[connections.workshop]\nurl = " + json.dumps(url.render_as_string(hide_password=False)), encoding="utf8")
    from streamlit import config as settings
    settings.set_option("secrets.files", [str(config)])
    with patch.object(st, "user", VerifiedViewer(email=VerifiedViewer.email, email_verified=True)):
        app = AppTest.from_file(str(entry)).run(timeout=90)
        if app.exception or app.error or len(app.metric) != 6:
            raise RuntimeError("Streamlit failed to render six metrics: " + "; ".join(e.value for e in app.error))
        sales = {m.label: m.value for m in app.metric}
        app.radio[0].set_value("Persediaan saat ini").run(timeout=90)
        if app.exception or app.error or len(app.metric) != 2:
            raise RuntimeError("Streamlit failed to render inventory")
        inventory = {m.label: m.value for m in app.metric}
        rows = app.dataframe[0].value if app.dataframe else None
        matches = rows.loc[rows["SKU"] == sys.argv[1]].to_dict("records") if rows is not None else []
        print(json.dumps({"sales": sales, "inventory": inventory, "rows": matches}))
