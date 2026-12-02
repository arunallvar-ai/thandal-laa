import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.active) redirect("/app");
  if (session.hasBorrowerIdentity) redirect("/me");
  redirect("/onboarding");
}
