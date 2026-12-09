import type { Module, User } from "./types";

const staffModules: Record<
  Exclude<User["role"], "OWNER">,
  readonly Module[]
> = {
  CASHIER: [
    "dashboard",
    "stok",
    "kasir",
    "montir",
    "keuangan",
    "pengaturan",
    "panduan",
  ],
  MECHANIC: ["dashboard", "stok", "montir", "pengaturan", "panduan"],
};

export function canOpenModule(role: User["role"], module: Module) {
  return role === "OWNER" || staffModules[role].includes(module);
}
