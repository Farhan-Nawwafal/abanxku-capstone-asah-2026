import { AuthScreen } from "@/frontend/auth-screen";
import { redirect } from "next/navigation";
import { webSession } from "@/gateway/session";
export default async function LoginPage() {
  if (await webSession(false)) redirect("/dashboard");
  return <AuthScreen mode="login" />;
}
