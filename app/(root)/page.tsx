import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/actions/user.actions";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  return (
    <div className="p-8">
      <h1 className="font-display text-3xl">Signed in</h1>
      <p className="text-muted">{user.email}</p>
    </div>
  );
}
