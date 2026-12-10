import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import DashboardUI from "@/components/dashboard/DashboardUI";

export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <main className="h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <DashboardUI currentUser={{ id: user.id, email: user.email! }} />
    </main>
  );
} 
