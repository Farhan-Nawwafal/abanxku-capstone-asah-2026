import type { snapshot } from "../backend/services";
export type Serialized<T> = T extends Date
  ? string
  : T extends readonly unknown[]
    ? { [K in keyof T]: Serialized<T[K]> }
    : T extends object
      ? { [K in keyof T]: Serialized<T[K]> }
      : T;
export type Snapshot = Serialized<Awaited<ReturnType<typeof snapshot>>>;
export type Product = Snapshot["products"][number];
export type Sale = Snapshot["sales"][number];
export type Mechanic = Snapshot["mechanics"][number];
export type CashEntry = Snapshot["cash"][number];
export type User = {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "CASHIER" | "MECHANIC";
  status: string;
  mechanicId?: string | null;
  photoVersion?: number;
};
export type Module =
  | "dashboard"
  | "stok"
  | "kasir"
  | "montir"
  | "keuangan"
  | "analisis"
  | "pengaturan"
  | "panduan";
export type CartLine = {
  productId?: string;
  name: string;
  kind: "product" | "service";
  quantity: number;
  price: number;
  mechanicId?: string;
  wage: number;
  difficulty?: "Ringan" | "Sedang" | "Berat";
};
