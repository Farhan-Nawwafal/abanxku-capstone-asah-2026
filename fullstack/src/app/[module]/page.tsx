import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/backend/auth";
import { snapshot } from "@/backend/services";
import { Workshop } from "@/frontend/workshop";
import type { Module, Snapshot } from "@/lib/types";
export const dynamic = "force-dynamic";
export default async function ModulePage({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  const { module } = await params;
  if (
    ![
      "dashboard",
      "stok",
      "kasir",
      "montir",
      "keuangan",
      "analisis",
      "pengaturan",
      "panduan",
    ].includes(module)
  )
    notFound();
  const user = await currentUser();
  if (!user) redirect("/login");
  if (
    user.role === "MECHANIC" &&
    !["dashboard", "stok", "montir", "panduan", "pengaturan"].includes(module)
  )
    redirect("/stok");
  const data = JSON.parse(
    JSON.stringify(await snapshot(user.role, user.id)),
  ) as Snapshot;
  return (
    <Workshop
      key={module}
      module={module as Module}
      user={user}
      initialData={data}
    />
  );
}
