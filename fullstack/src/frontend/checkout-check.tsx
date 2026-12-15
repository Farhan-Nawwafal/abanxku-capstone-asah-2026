"use client";
import { useEffect, useEffectEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import type { Sale } from "@/lib/types";
import { pendingPayment } from "@/lib/checkout-storage";
import { Button } from "./ui";
import { useWorkshop } from "./workshop";

// A lost POST response does not mean the transaction failed. Reconnection
// only checks the receipt. Only the operator can initiate a second POST.
export function CheckoutCheck({
  lookup,
  onConfirmed,
  onRetry,
  busy = false,
}: {
  lookup: { requestKey: string } | { saleId: string };
  onConfirmed: (sale: Sale) => void;
  onRetry: () => void;
  busy?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"checking" | "unavailable" | "missing">(
    "checking",
  );
  const query = new URLSearchParams(lookup).toString();
  const existing = "saleId" in lookup;
  const resolve = useEffectEvent(onConfirmed);
  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    const online = () => {
      setState("checking");
      setAttempt((n) => n + 1);
    };
    window.addEventListener("online", online);
    void api<{ sale: Sale | null }>(
      `sales/confirmation?${query}`,
      "GET",
      undefined,
      controller.signal,
    )
      .then(({ sale }) => {
        if (!active) return;
        if (
          sale &&
          (!existing || sale.status === "PAID" || sale.status === "VOID")
        )
          resolve(sale);
        else setState("missing");
      })
      .catch(() => {
        if (active) setState("unavailable");
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
      window.removeEventListener("online", online);
    };
  }, [query, existing, attempt, busy]);
  return (
    <div className="stack">
      <div role="status">
        <strong>Transaksi belum terkonfirmasi</strong>
        <p className="small">
          {busy
            ? "Mengirim ulang nota yang sama."
            : state === "checking"
              ? "Memeriksa catatan kasir…"
              : state === "unavailable"
                ? "Periksa koneksi. Status akan diperiksa saat tersambung kembali."
                : existing
                  ? "Pembayaran belum tercatat. Periksa nota sebelum melanjutkan."
                  : "Nota belum ditemukan. Kirim ulang dengan nomor permintaan yang sama agar nota tidak tercatat dua kali."}{" "}
          Jangan menagih pelanggan lagi.
        </p>
      </div>
      <div className="button-row flex-wrap">
        <Button
          disabled={busy || state === "checking"}
          onClick={() => {
            setState("checking");
            setAttempt((n) => n + 1);
          }}
        >
          Periksa status
        </Button>
        {state === "missing" && (
          <Button variant="primary" busy={busy} onClick={onRetry}>
            {existing ? "Tinjau kembali nota" : "Kirim ulang nota"}
          </Button>
        )}
      </div>
    </div>
  );
}

export function PaymentCheck({
  saleId,
  onDone,
}: {
  saleId: string;
  onDone: () => void;
}) {
  const { user, open, refreshAfterSave, notify } = useWorkshop();
  const router = useRouter();
  function done() {
    pendingPayment(user.id).write(null);
    window.dispatchEvent(new Event("yonk-payment-pending"));
    onDone();
    void refreshAfterSave();
  }
  return (
    <CheckoutCheck
      lookup={{ saleId }}
      onConfirmed={(sale) => {
        done();
        notify(
          sale.status === "VOID"
            ? "Nota sudah dibatalkan."
            : "Pembayaran sudah tercatat.",
        );
        open({ kind: "receipt", sale });
      }}
      onRetry={() => {
        done();
        router.replace(`/kasir?nota=${encodeURIComponent(saleId)}`);
      }}
    />
  );
}
