import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Chat from "@/components/chat/Chat";

export default async function ChatPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { id: conversationId } = params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Verify the user is a participant in this conversation
  const { data: participant, error } = await supabase
    .from('conversation_participants')
    .select('conversation_id')
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id)
    .single();

  if (error || !participant) {
    // If they don't belong in this room, kick them back to dashboard
    redirect("/");
  }

  // Enforce active accepted connection status (revokes access after unfriend/block)
  const { data: activeDm, error: activeErr } = await supabase.rpc('is_dm_member_active', {
    check_conversation_id: conversationId,
  });

  if (activeErr || !activeDm) {
    redirect("/");
  }

  // Get the friend's details for this conversation
  const { data: friendParticipant } = await supabase
    .from('conversation_participants')
    .select('profiles(id, username, display_name, avatar_url, email)')
    .eq('conversation_id', conversationId)
    .neq('user_id', user.id)
    .single();

  const friendDetails = friendParticipant?.profiles || { id: '', email: 'Unknown Participant' };

  return (
    <main className="h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="w-full h-full flex flex-col md:px-4 max-w-4xl xl:max-w-6xl 2xl:max-w-7xl mx-auto md:py-4">
        <Chat 
          currentUser={{ id: user.id, email: user.email! }} 
          conversationId={conversationId} 
          friendDetails={friendDetails as any}
        />
      </div>
    </main>
  );
}