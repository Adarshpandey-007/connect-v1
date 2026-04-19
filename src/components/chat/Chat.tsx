'use client'

import { useEffect, useState, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Send, Image as ImageIcon, Mic, Square, Loader2, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import VideoCall from '../video/VideoCall'

type Message = {
  id: string
  sender_id: string
  content: string
  type: string
  file_url: string | null
  created_at: string
  profiles?: { email?: string, display_name?: string }
}

export default function Chat({ currentUser }: { currentUser: { id: string, email: string } }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [partnerName, setPartnerName] = useState('Partner')
  const [newMessage, setNewMessage] = useState('')
  const [isUploading, setIsUploading] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  
  const [supabase] = useState(() => createClient())
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])

  useEffect(() => {
    // 0. Fetch Partner Name
    const fetchPartner = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('display_name, email')
        .neq('id', currentUser.id)
        .limit(1)
        .single()
      
      if (data) setPartnerName(data.display_name || data.email.split('@')[0])
    }
    fetchPartner()

    // 1. Fetch initial message history
    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from('messages')
        .select('*, profiles(email, display_name)')
        .order('created_at', { ascending: true })
      
      if (data) setMessages(data as any)
      if (error) console.error("Fetch Messages Error: ", error)
    }
    fetchMessages()

    // 2. Subscribe to real-time changes
    const channel = supabase
      .channel('chat_room_1')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            console.log("Adding incoming message to screen!")
            const newMsg = payload.new as any
            
            if (newMsg.sender_id === currentUser.id) return
            
            setMessages((prev) => {
              if (prev.some(m => m.id === newMsg.id)) return prev;
              return [...prev, {
                 ...newMsg,
                 // We omit profiles entirely or mark it empty so the UI falls back to the dynamic partnerName
                 profiles: {}
              } as Message]
            })
          } else if (payload.eventType === 'DELETE') {
            const oldMsg = payload.old as any
            if (oldMsg && oldMsg.id) {
              setMessages(prev => prev.filter(m => m.id !== oldMsg.id))
            } else {
              // If it's a bulk delete and payload.old is missing info, just refetch or clear
              // Alternatively, simple way is if we catch multiple DELETES, we just remove them
            }
          }
        }
      )
      .subscribe()

    return () => {
      console.log("Cleaning up channel")
      supabase.removeChannel(channel)
    }
  }, [supabase, currentUser.id])

  // 3. Auto-scroll to the bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Clear chat history
  const clearChat = async () => {
    if (!window.confirm("Are you sure you want to clear the entire conversation? This action cannot be undone and will delete messages for both of you.")) return;

    try {
      // In Supabase, you must pass a filter to delete(). 
      // Deleting all messages matching any ID type (like gt a long time ago, or neq undefined):
      const { error } = await supabase
        .from('messages')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000') // Trick to match all rows 
      
      if (error) throw error;
      
      setMessages([]);
      toast.success("Chat cleared gracefully.");
    } catch (error: any) {
      console.error(error);
      toast.error(`Clear failed: ${error.message}`);
    }
  }

  // 4. Send a text message
  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim()) return

    const content = newMessage
    setNewMessage('') // Optimistically clear input UI
    
    // Create an optimistic message so you see it INSTANTLY
    const optimisticMsg: Message = {
      id: Math.random().toString(), // fake ID until DB generates real one
      sender_id: currentUser.id,
      content: content,
      type: 'text',
      file_url: null,
      created_at: new Date().toISOString(),
      profiles: { email: currentUser.email, display_name: 'You' }
    }
    
    setMessages(prev => [...prev, optimisticMsg])
    console.log("Attempting to send message:", content, "from user:", currentUser.id)

    const { data, error } = await supabase.from('messages').insert({
      sender_id: currentUser.id,
      content: content,
      type: 'text'
    }).select()
    
    if (error) {
      console.error("Insert error exactly is:", error)
      toast.error(`DB Error: ${error.message}`)
      // If error, remove the optimistic message
      setMessages(prev => prev.filter(m => m.id !== optimisticMsg.id))
    } else {
      console.log("Message inserted successfully:", data)
      // Update the fake ID with the real database ID behind the scenes
      setMessages(prev => prev.map(m => m.id === optimisticMsg.id ? { ...m, id: data[0].id } : m))
    }
  }

  // 5. Upload Image
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsUploading(true)
    const fileExt = file.name.split('.').pop()
    const fileName = `${Math.random()}.${fileExt}`
    const filePath = `${currentUser.id}/${fileName}`

    try {
      const { error: uploadError } = await supabase.storage
        .from('chat-attachments')
        .upload(filePath, file)

      if (uploadError) throw uploadError

      const { data: urlData } = supabase.storage
        .from('chat-attachments')
        .getPublicUrl(filePath)

      await supabase.from('messages').insert({
        sender_id: currentUser.id,
        content: 'Image',
        type: 'image',
        file_url: urlData.publicUrl
      })
    } catch (error) {
      console.error(error)
      toast.error('Failed to upload image')
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  // 6. Voice Notes
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream)
      mediaRecorderRef.current = mediaRecorder
      audioChunksRef.current = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data)
      }

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' })
        setIsUploading(true)
        
        const fileName = `${Math.random()}.webm`
        const filePath = `${currentUser.id}/${fileName}`

        try {
          const { error: uploadError } = await supabase.storage
            .from('chat-attachments')
            .upload(filePath, audioBlob)

          if (uploadError) throw uploadError

          const { data: urlData } = supabase.storage
            .from('chat-attachments')
            .getPublicUrl(filePath)

          await supabase.from('messages').insert({
            sender_id: currentUser.id,
            content: 'Voice Note',
            type: 'audio',
            file_url: urlData.publicUrl
          })
        } catch (error) {
          console.error(error)
          toast.error('Failed to send voice note')
        } finally {
          setIsUploading(false)
          stream.getTracks().forEach(track => track.stop()) // Stop mic access
        }
      }

      mediaRecorder.start()
      setIsRecording(true)
    } catch (error) {
      toast.error('Microphone access denied')
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
    }
  }

  // 7. Helper to render message content
  const renderMessageContent = (msg: Message) => {
    if (msg.type === 'image' && msg.file_url) {
      return (
        <a href={msg.file_url} target="_blank" rel="noopener noreferrer">
          <img src={msg.file_url} alt="Uploaded" className="rounded-lg max-h-60 object-cover mt-1 hover:opacity-90 transition-opacity" />
        </a>
      )
    }
    if (msg.type === 'audio' && msg.file_url) {
      return (
        <div className="mt-1 flex items-center gap-2">
          <audio controls src={msg.file_url} className="h-8 w-48 custom-audio" />
        </div>
      )
    }
    return <span>{msg.content}</span>
  }

  return (
    <div className="flex w-full flex-col h-[100dvh] md:h-[90vh]">
      <VideoCall currentUser={currentUser} partnerName={partnerName} />
      
      <div className="flex w-full flex-col h-full border border-gray-800 rounded-none md:rounded-2xl bg-[#0d1117] overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-[#161b22] px-6 py-4 border-b border-gray-800 flex justify-between items-center">
        <div>
          <h2 className="font-bold text-lg text-white">Encrypted Space</h2>
          <p className="text-xs text-green-400 flex items-center gap-1 mt-1">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
            Connection Secure
          </p>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs text-gray-500">{currentUser.email}</span>
          <button 
            onClick={clearChat}
            disabled={messages.length === 0}
            className="text-gray-500 hover:text-red-400 p-2 rounded-full transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            title="Clear Conversation"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center text-center text-gray-500 text-sm">
            Space initialized. Awaiting first transmission...
          </div>
        )}
        
        {messages.map((msg) => {
          const isMe = msg.sender_id === currentUser.id
          
          // Format the timestamp nicely
          const msgTime = new Date(msg.created_at).toLocaleTimeString([], { 
            hour: '2-digit', 
            minute: '2-digit' 
          })

          return (
            <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
              <div className="flex items-baseline gap-2 mb-1 px-1">
                <span className="text-xs font-semibold text-gray-400">
                  {isMe ? 'You' : msg.profiles?.display_name || msg.profiles?.email?.split('@')[0] || partnerName}
                </span>
                <span className="text-[10px] text-gray-600 font-medium">
                  {msgTime !== 'Invalid Date' ? msgTime : ''}
                </span>
              </div>
              <div 
                className={`max-w-[85%] md:max-w-[75%] rounded-2xl px-4 py-2.5 shadow-sm text-[15px] ${
                  isMe 
                    ? 'bg-blue-600 text-white rounded-tr-none' 
                    : 'bg-[#161b22] text-gray-100 rounded-tl-none border border-gray-800'
                }`}
              >
                {renderMessageContent(msg)}
              </div>
            </div>
          )
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="bg-[#161b22] p-4 border-t border-gray-800 relative">
        {/* Recording Overlay */}
        {isRecording && (
           <div className="absolute inset-0 bg-[#161b22]/90 flex items-center justify-between px-6 z-10 animate-pulse">
             <div className="flex items-center text-red-500 font-semibold gap-2">
               <span className="w-3 h-3 bg-red-500 rounded-full animate-ping" />
               Recording Voice Note...
             </div>
             <button
               onClick={stopRecording}
               className="bg-red-500 text-white p-2 rounded-xl hover:bg-red-600 transition-colors flex items-center gap-2"
             >
               <Square size={20} fill="currentColor" /> Stop & Send
             </button>
           </div>
        )}

        <form onSubmit={sendMessage} className="flex gap-3 items-end">
          <div className="flex-1 bg-[#0d1117] border border-gray-700 rounded-xl flex items-center px-2 py-2 focus-within:border-blue-500 transition-colors">
            
            {/* Image Upload Button */}
            <input 
              type="file" 
              accept="image/*" 
              className="hidden" 
              ref={fileInputRef} 
              onChange={handleImageUpload} 
            />
            <button 
              type="button" 
              className="p-2 text-gray-400 hover:text-blue-400 transition-colors disabled:opacity-50" 
              title="Send Image"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
            >
              {isUploading ? <Loader2 size={20} className="animate-spin text-blue-500" /> : <ImageIcon size={20} />}
            </button>
            
            <input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Type a secure message..."
              className="flex-1 bg-transparent border-none focus:outline-none px-3 py-1 text-gray-100"
              disabled={isUploading}
            />
            
            <button 
              type="button" 
              className="p-2 text-gray-400 hover:text-red-400 transition-colors disabled:opacity-50" 
              title="Voice Note"
              onClick={startRecording}
              disabled={isUploading}
            >
              <Mic size={20} />
            </button>
          </div>
          
          <button
            type="submit"
            disabled={!newMessage.trim() || isUploading}
            className="bg-blue-600 text-white p-4 rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
          >
            <Send size={20} />
          </button>
        </form>
      </div>
      </div>
    </div>
  )
}
