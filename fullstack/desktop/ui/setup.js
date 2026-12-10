"use strict";
const form = document.querySelector("#setup-form");
const origin = document.querySelector("#origin");
const error = document.querySelector("#error");
const status = document.querySelector("#status");
const submit = document.querySelector("#submit");

async function initialize() {
  try {
    const result = await window.workshopSetup.status();
    origin.value = result.origin;
    error.textContent = result.message;
    if (result.localDevelopment)
      document.querySelector("#hint").textContent =
        "Pengembangan lokal: HTTP hanya diizinkan untuk localhost atau loopback.";
    origin.focus();
  } catch {
    error.textContent =
      "Pengaturan belum dapat dimuat. Tutup lalu buka kembali aplikasi.";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  error.textContent = "";
  status.textContent = "Menyiapkan koneksi...";
  submit.disabled = true;
  try {
    const result = await window.workshopSetup.connect(origin.value);
    if (!result.ok) error.textContent = result.error;
  } catch {
    error.textContent = "Koneksi belum dapat disiapkan. Silakan coba kembali.";
  } finally {
    status.textContent = "";
    submit.disabled = false;
  }
});

void initialize();
