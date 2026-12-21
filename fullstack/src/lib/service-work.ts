export function vehicleKey(value: string) {
  return value.toUpperCase().replace(/[\s.-]+/g, "");
}

export const workLabels = {
  PENDING: "Menunggu",
  IN_PROGRESS: "Sedang dikerjakan",
  FINISHING: "Hampir selesai",
  DONE: "Selesai",
} as const;
export type WorkStage = keyof typeof workLabels;
export type Workload = { waiting: number; working: number; finishing: number };
export function availability(load: Workload) {
  if (load.working) return "Sedang mengerjakan servis";
  if (load.finishing) return "Hampir selesai";
  return load.waiting ? "Ada antrean" : "Tersedia";
}
