"""Prove the enclosing workshop session without sending cookies across sites."""
from hashlib import sha256
from http.client import HTTPConnection, HTTPException, HTTPSConnection
import json
import os
import re
from secrets import token_hex
from time import monotonic, time
from urllib.parse import urlsplit

import streamlit as st


# Never pick the verifier from a request header, postMessage, or query parameter.
WEB_ORIGIN = os.environ.get("YONK_REPORT_ORIGIN", "https://yonk-jaya.vercel.app").rstrip("/")
if not re.fullmatch(r"(?:https://[a-zA-Z0-9.-]+|http://(?:localhost|127\.0\.0\.1))(?::\d{1,5})?", WEB_ORIGIN):
    raise ValueError("YONK_REPORT_ORIGIN harus berupa origin HTTPS atau alamat lokal.")

BRIDGE = """
export default function({ data, setStateValue, setTriggerValue }) {
    const { origin, challenge, pending } = data;
    const timers = [];
    const clear = () => timers.forEach(clearTimeout);
    function receive(event) {
        const message = event.data;
        if (event.source !== window.top || event.origin !== origin || message?.challenge !== challenge) return;
        // A refresh only wakes the app. Keep the ticket and repeat the
        // normal owner checks on the new read, with no data from the frame.
        if (message.type === "yonk:report-refresh" && !pending) {
            setTriggerValue("refresh", true);
            return;
        }
        if (message.type !== "yonk:report-access") return;
        const { proof, expiresAt } = message;
        if (typeof proof !== "string" || !/^[a-f0-9]{64}$/.test(proof) ||
            !Number.isSafeInteger(expiresAt)) return;
        clear();
        setStateValue("ticket", { proof, expiresAt });
    }
    function request() {
        window.top.postMessage({ type: "yonk:report-request", challenge }, origin);
    }
    window.addEventListener("message", receive);
    if (pending) {
        request();
        for (const delay of [1000, 3000]) timers.push(setTimeout(request, delay));
        timers.push(setTimeout(() => setStateValue("ticket", { timeout: true }), 8000));
    }
    return () => {
        clear();
        window.removeEventListener("message", receive);
    };
}
"""


def request_ticket():
    # The nonce never reaches the browser. A proof copied to another Streamlit
    # session cannot match its independently generated challenge.
    state = st.session_state
    if "_report_nonce" not in state:
        state["_report_nonce"] = token_hex(32)
    challenge = sha256(state["_report_nonce"].encode()).hexdigest()
    bridge = st.components.v2.component("yonk_report_access", js=BRIDGE)
    pending = not state.get("report_bridge", {}).get("ticket")
    result = bridge(
        key="report_bridge", data={"origin": WEB_ORIGIN, "challenge": challenge, "pending": pending},
        on_ticket_change=lambda: None, on_refresh_change=lambda: None,
    )
    return result.ticket


def _verify(nonce, proof, expiry):
    target = urlsplit(WEB_ORIGIN)
    connect = HTTPSConnection if target.scheme == "https" else HTTPConnection
    client = connect(target.netloc, timeout=6)
    try:
        body = json.dumps({"nonce": nonce, "proof": proof, "expiresAt": expiry})
        client.request("POST", "/api/streamlit/verify", body, {"Content-Type": "application/json"})
        response = client.getresponse()
        # HTTPConnection never follows redirects or forwards browser cookies.
        if response.status != 200:
            return None
        payload = json.loads(response.read(2048))
        email = payload.get("email") if isinstance(payload, dict) else None
        if isinstance(email, str) and email.strip() and len(email) <= 320:
            return email
    except (OSError, HTTPException, ValueError):
        return None
    finally:
        client.close()
    return None


def verified_email(ticket):
    """Revalidate periodically, on renewal and before every read after expiry."""
    state = st.session_state
    nonce = state.get("_report_nonce")
    if not nonce or not isinstance(ticket, dict):
        return None
    proof, expiry = ticket.get("proof"), ticket.get("expiresAt")
    if not isinstance(proof, str) or not re.fullmatch("[a-f0-9]{64}", proof):
        return None
    if type(expiry) is not int or expiry <= time() * 1000:
        return None
    key = (nonce, proof, expiry)
    cached = state.get("_report_access")
    if cached and cached[0] == key and monotonic() < cached[1]:
        return cached[2]
    email = _verify(nonce, proof, expiry)
    state["_report_access"] = (key, monotonic() + (45 if email else 5), email)
    return email if expiry > time() * 1000 else None
