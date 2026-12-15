"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Boxes,
  ReceiptText,
  Wrench,
  Settings2,
  CircleHelp,
} from "lucide-react";
import { canOpenModule } from "@/lib/access";
import { navigation, useWorkshop } from "./workshop";
import { useQuery } from "./use-query";
import { FormError } from "./ui";

type InvoiceMatch = {
  id: string;
  number: string;
  customer: string | null;
  plate: string | null;
};

export function WorkspaceSearch({ close }: { close: () => void }) {
  const { user, data, revision } = useWorkshop();
  const [query, setQuery] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const term = query.trim().toLocaleLowerCase("id");
  const canSell = canOpenModule(user.role, "kasir");
  const invoices = useQuery<InvoiceMatch[]>(
    canSell && term.length >= 2
      ? "sales/search?" + new URLSearchParams({ q: term })
      : null,
    revision,
    term,
  );
  const matches = (value: string) =>
    value.toLocaleLowerCase("id").includes(term);
  const pages = [
    ...navigation,
    { id: "pengaturan", label: "Pengaturan", icon: Settings2 } as const,
    { id: "panduan", label: "Panduan", icon: CircleHelp } as const,
  ];
  const items = [
    ...pages
      .filter(
        (p) => canOpenModule(user.role, p.id) && matches(p.label + " " + p.id),
      )
      .map((p) => ({
        href: "/" + p.id,
        label: p.label,
        icon: p.icon,
        detail: "Halaman",
      })),
    ...(term
      ? data.products
          .filter((p) => matches([p.name, p.sku, p.location].join(" ")))
          .sort(
            (a, b) =>
              Number(b.sku.toLowerCase() === term) -
              Number(a.sku.toLowerCase() === term),
          )
          .slice(0, 6)
          .map((p) => ({
            href: "/stok?" + new URLSearchParams({ q: p.sku }),
            label: p.name,
            icon: Boxes,
            detail: [p.sku, p.location, p.stock + " " + p.unit].join(" · "),
          }))
      : []),
    ...(invoices.data ?? []).map((s) => ({
      href: "/kasir?nota=" + s.id,
      label: s.number,
      icon: ReceiptText,
      detail: [s.customer, s.plate].filter(Boolean).join(" · ") || "Nota",
    })),
    ...(term
      ? data.mechanics
          .filter(
            (m) =>
              m.active &&
              (canSell || user.mechanicId === m.id) &&
              matches(m.name),
          )
          .slice(0, 5)
          .map((m) => ({
            href: "/montir?montir=" + m.id,
            label: m.name,
            icon: Wrench,
            detail: "Montir",
          }))
      : []),
  ];
  return (
    <div
      className="workspace-search"
      role="search"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        const links = Array.from(event.currentTarget.querySelectorAll("a"));
        const index = links.indexOf(
          document.activeElement as HTMLAnchorElement,
        );
        if (event.key === "Enter" && index < 0) {
          event.preventDefault();
          links[0]?.click();
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const next =
            event.key === "ArrowDown"
              ? index + 1
              : index < 0
                ? links.length - 1
                : index - 1;
          (links[next] ?? field.current)?.focus();
        }
      }}
    >
      <input
        type="search"
        aria-label="Cari di ruang kerja"
        ref={field}
        value={query}
        maxLength={80}
        placeholder={
          canSell
            ? "Halaman, barang, rak, montir, nota, atau pelanggan"
            : "Halaman, barang, atau rak"
        }
        onChange={(e) => setQuery(e.target.value)}
      />
      <span className="small muted" role="status">
        {invoices.loading
          ? "Mencari nota…"
          : items.length
            ? "Gunakan ↑ dan ↓ untuk memilih, lalu tekan Enter."
            : "Tidak ada hasil. Coba kata lain."}
      </span>
      <FormError error={invoices.error ?? ""} />
      <div className="workspace-hits">
        {items.map(({ href, label, icon: Icon, detail }) => (
          <Link key={href} href={href} onClick={close} prefetch={false}>
            <Icon size={18} />
            <span className="grow">
              <strong>{label}</strong>
              <small>{detail}</small>
            </span>
            <ArrowUpRight size={15} />
          </Link>
        ))}
      </div>
    </div>
  );
}
