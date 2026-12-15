const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});
export const money = (value: number) => rupiah.format(value).replace(/\s+/gu, "");
const compactFormat = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const numberFormat = new Intl.NumberFormat("id-ID");
const dateFormat = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeZone: "Asia/Jakarta",
});
const timeFormat = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});
const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const compact = (value: number) => compactFormat.format(value);
export const number = (value: number) => numberFormat.format(value);
export const dateLabel = (value: string | Date) =>
  dateFormat.format(new Date(value));
export const timeLabel = (value: string | Date) =>
  timeFormat.format(new Date(value));
export function localDate(value = new Date()) {
  return dayFormat.format(value);
}
export function dayBounds(date: string) {
  const start = new Date(`${date}T00:00:00+07:00`);
  return { gte: start, lt: new Date(start.getTime() + 86_400_000) };
}
export const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

// Keep the hue for its series and scale opacity within the visible chart.
export function chartOpacity(value: number, max: number) {
  return 0.32 + 0.68 * (max > 0 ? Math.min(1, Math.max(0, value / max)) : 0);
}
