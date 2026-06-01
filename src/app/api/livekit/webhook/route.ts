import { WebhookReceiver } from 'livekit-server-sdk'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!apiKey || !apiSecret) {
      console.error('Webhook Error: LiveKit credentials missing')
      return NextResponse.json({ error: 'LiveKit credentials missing' }, { status: 500 })
    }

    if (!supabaseUrl || !serviceRoleKey) {
      console.warn('Webhook Warning: Supabase service role credentials missing, skipping database logging.')
      return NextResponse.json({ received: true, warning: 'Database credentials missing' })
    }

    const receiver = new WebhookReceiver(apiKey, apiSecret)
    const supabase = createClient(supabaseUrl, serviceRoleKey)

    const body = await request.text()
    const authHeader = request.headers.get('authorization') || ''

    // Verify the webhook signature
    const event = await receiver.receive(body, authHeader)

    switch (event.event) {
      case 'room_started': {
        const roomName = event.room?.name
        if (!roomName) break

        const callType = roomName.startsWith('connect-group-') ? 'group' : 'dm'
        const refId = roomName.replace(/^connect-(dm|group)-/, '')

        await supabase.from('call_sessions').insert({
          room_name: roomName,
          conversation_id: callType === 'dm' ? refId : null,
          group_id: callType === 'group' ? refId : null,
          call_type: callType,
          status: 'active',
        })
        break
      }

      case 'participant_joined': {
        const roomName = event.room?.name
        const participantId = event.participant?.identity
        if (!roomName || !participantId) break

        const { data: session } = await supabase
          .from('call_sessions')
          .select('id, max_participants')
          .eq('room_name', roomName)
          .eq('status', 'active')
          .single()

        if (session) {
          await supabase.from('call_participants').insert({
            session_id: session.id,
            user_id: participantId,
          })

          // Update max_participants count
          const { count } = await supabase
            .from('call_participants')
            .select('*', { count: 'exact', head: true })
            .eq('session_id', session.id)
            .is('left_at', null)

          if (count && count > (session.max_participants || 0)) {
            await supabase
              .from('call_sessions')
              .update({ max_participants: count })
              .eq('id', session.id)
          }
        }
        break
      }

      case 'participant_left': {
        const roomName = event.room?.name
        const participantId = event.participant?.identity
        if (!roomName || !participantId) break

        const { data: session } = await supabase
          .from('call_sessions')
          .select('id')
          .eq('room_name', roomName)
          .eq('status', 'active')
          .single()

        if (session) {
          await supabase
            .from('call_participants')
            .update({ left_at: new Date().toISOString() })
            .eq('session_id', session.id)
            .eq('user_id', participantId)
            .is('left_at', null)
        }
        break
      }

      case 'room_finished': {
        const roomName = event.room?.name
        if (!roomName) break

        await supabase
          .from('call_sessions')
          .update({
            ended_at: new Date().toISOString(),
            status: 'completed',
          })
          .eq('room_name', roomName)
          .eq('status', 'active')
        break
      }
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('Webhook signature validation failed or SQL error:', error)
    return NextResponse.json({ error: 'Invalid webhook' }, { status: 400 })
  }
}
