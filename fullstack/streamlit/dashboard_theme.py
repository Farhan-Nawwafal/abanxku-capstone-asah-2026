"""Select Streamlit's native colour scheme for this browser and dashboard."""
import streamlit as st


HTML = """
        <label for="theme">Tema dasbor</label>
        <select id="theme">
            <option value="light">Terang</option>
            <option value="dark">Gelap</option>
            <option value="system">Ikuti sistem</option>
        </select>
    """

CSS = """
        label { display: block; font-size: .875rem; margin-bottom: .4rem; }
        select {
            width: 100%; padding: .55rem; font: inherit;
            border: 1px solid var(--st-border-color); border-radius: .5rem;
            color: var(--st-text-color); background: var(--st-secondary-background-color);
        }
        select:focus-visible { outline: 2px solid var(--st-primary-color); }
    """

JAVASCRIPT = """
        // On an OAuth return the app starts again at its home URL. Restore
        // the selected report before theme setup can issue its own redirect.
        function resumeReport(data) {
            if (!data) return false;
            const key = "yonk-jaya.login-report";
            try {
                if (data.pending) {
                    const expires = Date.now() + 10 * 60 * 1000;
                    sessionStorage.setItem(key, JSON.stringify({ query: data.pending, expires }));
                    return false;
                }
                const saved = sessionStorage.getItem(key);
                sessionStorage.removeItem(key);
                if (!data.resume || !saved) return false;
                const { query, expires } = JSON.parse(saved);
                if (!query || !(expires > Date.now())) return false;
                const url = new URL(data.resume, window.location.href);
                if (url.origin !== window.location.origin) return false;
                url.search = query;
                const page = window.top.location.origin === url.origin ? window.top : window;
                page.location.replace(url.href);
                return true;
            } catch {
                // Storage can be disabled. The user may still select a report.
                return false;
            }
        }

        export default function({ parentElement, data }) {
            if (data?.view && data.webOrigin) {
                window.top.postMessage({ type: "yonk:report-view", query: data.view }, data.webOrigin);
            } else if (resumeReport(data)) return;
            const select = parentElement.querySelector("select");
            const system = window.matchMedia("(prefers-color-scheme: dark)");
            const storageKey = "yonk-jaya.dashboard.theme";
            const url = new URL(window.location.href);
            const valid = (value) => ["light", "dark", "system"].includes(value);
            let saved;
            try { saved = window.localStorage.getItem(storageKey); } catch {}
            const shared = url.searchParams.get("tema");
            const initial = url.searchParams.getAll("embed_options");
            select.value = valid(shared) ? shared : valid(saved) ? saved :
                initial.includes("dark_theme") ? "dark" : "light";

            function apply() {
                const mode = select.value;
                const dark = mode === "system" ? system.matches : mode === "dark";
                const option = dark ? "dark_theme" : "light_theme";
                const next = new URL(window.location.href);
                const options = next.searchParams.getAll("embed_options");
                if (options.filter(v => v === "dark_theme" || v === "light_theme").join() === option
                        && (next.searchParams.get("tema") || "light") === mode) return;
                next.searchParams.delete("embed_options");
                for (const value of options) {
                    if (value !== "light_theme" && value !== "dark_theme")
                        next.searchParams.append("embed_options", value);
                }
                next.searchParams.append("embed_options", option);
                if (mode === "light") next.searchParams.delete("tema");
                else next.searchParams.set("tema", mode);
                window.location.replace(next.href);
            }
            function choose() {
                try { window.localStorage.setItem(storageKey, select.value); } catch {}
                apply();
            }
            function followSystem() { if (select.value === "system") apply(); }
            select.addEventListener("change", choose);
            system.addEventListener("change", followSystem);
            apply();
            return () => {
                select.removeEventListener("change", choose);
                system.removeEventListener("change", followSystem);
            };
        }
    """


def theme_picker(navigation=None):
    picker = st.components.v2.component("yonk_jaya_theme", html=HTML, css=CSS, js=JAVASCRIPT)
    picker(key="dashboard_theme", data=navigation)
