import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

// Depends on who is signed in; never prerender.
export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  redirect(`/mailboxes/${encodeURIComponent(user.email)}/rules`);
}
