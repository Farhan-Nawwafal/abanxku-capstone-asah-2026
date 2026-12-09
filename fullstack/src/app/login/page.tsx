import { AuthScreen } from "@/frontend/auth-screen";
import { redirect } from "next/navigation";
import { currentUser } from "@/backend/auth";
export default async function LoginPage() {
  const user = await currentUser();
  if (user) redirect("/dashboard");
  return <AuthScreen mode="login" />;
}
