import { dateSchema } from "./schemas";

export type PayCycle = "DAILY" | "WEEKLY" | "MONTHLY";
export const cycleLabels: Record<PayCycle, string> = {
  DAILY: "Harian",
  WEEKLY: "Mingguan",
  MONTHLY: "Bulanan",
};

/** A selected date identifies a whole calendar period in the workshop timezone. */
export function payrollPeriod(date: string, cycle: PayCycle) {
  dateSchema.parse(date);
  const start = new Date(date + "T12:00:00Z");
  const end = new Date(start);
  if (cycle === "WEEKLY") {
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setUTCDate(end.getUTCDate() + 6);
  } else if (cycle === "MONTHLY") {
    start.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
  }
  const days: string[] = [];
  for (let time = +start; time <= +end; time += 86400000) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return { from: days[0], to: days.at(-1)!, days };
}
