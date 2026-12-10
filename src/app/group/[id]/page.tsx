import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Chat from "@/components/chat/Chat";

export default async function GroupPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { id: groupId } = params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Verify the user is an accepted participant in this group
  const { data: participant, error } = await supabase
    .from('group_members')
    .select('group_id')
    .eq('group_id', groupId)
    .eq('user_id', user.id)
    .eq('status', 'accepted')
    .single();

  if (error || !participant) {
    // If they don't belong in this group, kick them back to dashboard
    redirect("/");
  }

  // Get the group details
  const { data: groupDetails } = await supabase
    .from('groups')
    .select('*')
    .eq('id', groupId)
    .single();

  return (
    <main className="h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="w-full h-full flex flex-col md:px-4 max-w-4xl xl:max-w-6xl 2xl:max-w-7xl mx-auto md:py-4">
        <Chat 
          currentUser={{ id: user.id, email: user.email! }} 
          conversationId={groupId} 
          friendDetails={groupDetails}
          isGroup={true}
        />
      </div>
    </main>
  );
}
