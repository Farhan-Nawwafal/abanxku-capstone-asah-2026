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
