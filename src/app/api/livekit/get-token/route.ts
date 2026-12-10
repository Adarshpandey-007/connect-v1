import { AccessToken } from 'livekit-server-sdk'
import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate the user via Supabase
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized: Valid session required' },
        { status: 401 }
      )
    }

    // 2. Parse and validate request body
    const body = await request.json()
    const { roomName } = body

    if (!roomName || typeof roomName !== 'string') {
      return NextResponse.json(
        { error: 'Bad Request: roomName is required' },
        { status: 400 }
      )
    }

    // 3. Validate room name format (prevent injection/abuse)
    const ROOM_NAME_REGEX = /^connect-(dm|group)-[a-f0-9-]{36}$/
    if (!ROOM_NAME_REGEX.test(roomName)) {
      return NextResponse.json(
        { error: 'Bad Request: Invalid room name format' },
        { status: 400 }
      )
    }

    // 4. Verify environment variables
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET

    if (!apiKey || !apiSecret) {
      console.error('LiveKit API credentials not configured')
      return NextResponse.json(
        { error: 'Internal Server Error: Video service not configured' },
        { status: 500 }
      )
    }

    // 5. Authorize: Verify user has access to this conversation/group
    // For DM rooms: check conversation membership AND active accepted connection
    if (roomName.startsWith('connect-dm-')) {
      const conversationId = roomName.replace('connect-dm-', '')
      const { data: membership, error: memberError } = await supabase
        .from('conversation_participants')
        .select('conversation_id')
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .single()

      if (memberError || !membership) {
        return NextResponse.json(
          { error: 'Forbidden: Not a participant of this conversation' },
          { status: 403 }
        )
      }

      const { data: activeDm, error: dmCheckError } = await supabase.rpc('is_dm_member_active', {
        check_conversation_id: conversationId,
      })

      if (dmCheckError || !activeDm) {
        return NextResponse.json(
          { error: 'Forbidden: Active accepted connection required to join call' },
          { status: 403 }
        )
      }
    }

    // For Group rooms: check accepted group membership
    if (roomName.startsWith('connect-group-')) {
      const groupId = roomName.replace('connect-group-', '')
      const { data: membership, error: memberError } = await supabase
        .from('group_members')
        .select('group_id')
        .eq('group_id', groupId)
        .eq('user_id', user.id)
        .eq('status', 'accepted')
        .single()

      if (memberError || !membership) {
        return NextResponse.json(
          { error: 'Forbidden: Accepted group membership required' },
          { status: 403 }
        )
      }
    }

    // 6. Generate the LiveKit access token
    const participantIdentity = user.id
    const participantName = user.email?.split('@')[0] || 'Anonymous'

    const token = new AccessToken(apiKey, apiSecret, {
      identity: participantIdentity,
      name: participantName,
      // Token expires in 6 hours (covers long meetings)
      ttl: '6h',
    })

    token.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true, // For data messages within the call
    })

    const jwt = await token.toJwt()

    return NextResponse.json({ token: jwt })
  } catch (error) {
    console.error('Token generation error:', error)
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    )
  }
}
