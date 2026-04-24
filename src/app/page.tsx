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
    <main className="h-screen w-screen overflow-hidden bg-[#0d1117] text-white">
      <DashboardUI currentUser={{ id: user.id, email: user.email! }} />
    </main>
  );
} 
