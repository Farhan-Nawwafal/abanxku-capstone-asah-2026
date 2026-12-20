import { notFound, redirect } from "next/navigation";
import { canOpenModule } from "@/lib/access";
import { webSession } from "@/gateway/session";
import { Workshop } from "@/frontend/workshop";
import type { Module } from "@/lib/types";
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
  const session = await webSession(true);
  if (!session) redirect("/login");
  const { user, data } = session;
  if (!canOpenModule(user.role, module as Module)) redirect("/dashboard");
  return (
    <Workshop
      key={module}
      module={module as Module}
      user={user}
      initialData={data}
    />
  );
}
