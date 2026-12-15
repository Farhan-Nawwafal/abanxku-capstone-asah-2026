const day = 86_400_000;
const iso = (value: number) => new Date(value).toISOString().slice(0, 10);

export function previousPeriod(from: string, to: string) {
  const start = Date.parse(from),
    end = Date.parse(to);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start > end ||
    iso(start) !== from ||
    iso(end) !== to
  )
    return null;
  return { from: iso(start - (end - start + day)), to: iso(start - day) };
}

/** Anchor to the workshop business date or the fixed final day of the archive. */
export function reportingRanges(end: string) {
  const last = Date.parse(end);
  if (!Number.isFinite(last) || iso(last) !== end) return [];
  const first = end.slice(0, 8) + "01";
  const lastMonth = iso(Date.parse(first) - day);
  return [
    { label: "7 hari terakhir", from: iso(last - 6 * day), to: end },
    { label: "30 hari terakhir", from: iso(last - 29 * day), to: end },
    { label: "Bulan berjalan", from: first, to: end },
    {
      label: "Bulan sebelumnya",
      from: lastMonth.slice(0, 8) + "01",
      to: lastMonth,
    },
  ];
}

const rate = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
  style: "percent",
});

export function changeRate(current: number, reference: number) {
  // Express a loss or a zero baseline only in absolute units.
  if (reference <= 0 || current === reference) return "";
  const change = Math.abs(current - reference) / reference;
  return change < 0.001 ? "<0,1%" : rate.format(change);
}
