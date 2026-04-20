import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Chat from "@/components/chat/Chat";

export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <main className="flex h-[100dvh] flex-col items-center bg-[#0d1117] text-white overflow-hidden py-0 md:py-6">
      <div className="w-full max-w-4xl xl:max-w-6xl 2xl:max-w-7xl h-full flex flex-col md:px-4">
        <Chat currentUser={{ id: user.id, email: user.email! }} />
      </div>
    </main>
  );
} 
