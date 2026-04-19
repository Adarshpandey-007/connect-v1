'use client'

import { useEffect, useState, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Send, Image as ImageIcon, Mic, Square, Loader2, Trash2, Smile } from 'lucide-react'
import toast from 'react-hot-toast'
import VideoCall from '../video/VideoCall'
import EmojiPicker from 'emoji-picker-react'
import { GiphyFetch } from '@giphy/js-fetch-api'
import { Grid } from '@giphy/react-components'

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
  const [isCallActive, setIsCallActive] = useState(false)
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [showGifPicker, setShowGifPicker] = useState(false)
  const [gifSearch, setGifSearch] = useState('')
  const [gifs, setGifs] = useState<any[]>([])
  
  const [stagedImage, setStagedImage] = useState<File | null>(null)
  const [stagedGifUrl, setStagedGifUrl] = useState<string | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)

  const [supabase] = useState(() => createClient())
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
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

  const gf = new GiphyFetch(process.env.NEXT_PUBLIC_GIPHY_API_KEY || 'sXpGFU6tVEnVNpio66XUCPKz4114pejx')
  const fetchGifs = (offset: number) => {
    if (gifSearch.trim()) {
      return gf.search(gifSearch, { offset, limit: 16 })
    }
    return gf.trending({ offset, limit: 16 })
  }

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

  // 4. Send a text or image message
  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim() && !stagedImage && !stagedGifUrl) return

    const content = newMessage
    setNewMessage('') // Optimistically clear input UI
    setShowEmojiPicker(false)
    setShowGifPicker(false)
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }

    if (stagedImage) {
      setIsUploading(true)
      const file = stagedImage
      const fileExt = file.name.split('.').pop()
      const fileName = `${Math.random()}.${fileExt}`
      const filePath = `${currentUser.id}/${fileName}`

      // Create an optimistic image message
      const optimisticMsg: Message = {
        id: Math.random().toString(),
        sender_id: currentUser.id,
        content: content,
        type: 'image',
        file_url: imagePreviewUrl,
        created_at: new Date().toISOString(),
        profiles: { email: currentUser.email, display_name: 'You' }
      }
      
      setMessages(prev => [...prev, optimisticMsg])
      cancelStagedImage()

      try {
        const { error: uploadError } = await supabase.storage
          .from('chat-attachments')
          .upload(filePath, file)

        if (uploadError) throw uploadError

        const { data: urlData } = supabase.storage
          .from('chat-attachments')
          .getPublicUrl(filePath)

        const { data, error } = await supabase.from('messages').insert({
          sender_id: currentUser.id,
          content: content, // Can act as a caption now
          type: 'image',
          file_url: urlData.publicUrl
        }).select()
        
        if (error) throw error

        setMessages(prev => prev.map(m => m.id === optimisticMsg.id ? { ...m, id: data[0].id, file_url: urlData.publicUrl } : m))
      } catch (error: any) {
        console.error(error)
        toast.error('Failed to upload image')
        setMessages(prev => prev.filter(m => m.id !== optimisticMsg.id))
      } finally {
        setIsUploading(false)
      }
      return
    } else if (stagedGifUrl) {
      // Just send the GIF URL directly
      const optimisticMsg: Message = {
        id: Math.random().toString(),
        sender_id: currentUser.id,
        content: content,
        type: 'image',
        file_url: stagedGifUrl,
        created_at: new Date().toISOString(),
        profiles: { email: currentUser.email, display_name: 'You' }
      }
      setMessages(prev => [...prev, optimisticMsg])
      const gifUrlToSave = stagedGifUrl
      cancelStagedImage()

      try {
        const { data, error } = await supabase.from('messages').insert({
          sender_id: currentUser.id,
          content: content,
          type: 'image',
          file_url: gifUrlToSave
        }).select()
        
        if (error) throw error
        setMessages(prev => prev.map(m => m.id === optimisticMsg.id ? { ...m, id: data[0].id } : m))
      } catch (error: any) {
        console.error(error)
        toast.error('Failed to send GIF')
        setMessages(prev => prev.filter(m => m.id !== optimisticMsg.id))
      }
      return
    }

    // Text message logic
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

  // 5. Upload Image (Staging)
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setStagedImage(file)
    setImagePreviewUrl(URL.createObjectURL(file))
    
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const cancelStagedImage = () => {
    if (imagePreviewUrl && stagedImage) {
      URL.revokeObjectURL(imagePreviewUrl)
    }
    setStagedImage(null)
    setImagePreviewUrl(null)
    setStagedGifUrl(null)
  }

  const selectGif = (url: string) => {
    setStagedImage(null)
    setStagedGifUrl(url)
    setImagePreviewUrl(url)
    setShowGifPicker(false)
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

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      // Overwrite onstop to just clear streams natively instead of uploading
      mediaRecorderRef.current.onstop = () => {
        mediaRecorderRef.current?.stream.getTracks().forEach(track => track.stop())
      }
      mediaRecorderRef.current.stop()
      setIsRecording(false)
      audioChunksRef.current = []
      toast('Voice note discarded', { icon: '🗑️' })
    }
  }

  // 7. Helper to render message content
  const renderMessageContent = (msg: Message) => {
    // Parse URLs in text content
    const parseTextWithLinks = (text: string) => {
      const urlRegex = /(https?:\/\/[^\s]+)/g
      const parts = text.split(urlRegex)
      return parts.map((part, i) => {
        if (part.match(urlRegex)) {
          return (
            <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 underline underline-offset-2 break-all">
              {part}
            </a>
          )
        }
        return <span key={i} className="whitespace-pre-wrap">{part}</span>
      })
    }

    if (msg.type === 'image' && msg.file_url) {
      return (
        <div className="flex flex-col gap-2 mt-1">
          <a href={msg.file_url} target="_blank" rel="noopener noreferrer">
            <img src={msg.file_url} alt="Uploaded" className="rounded-lg max-h-60 object-cover hover:opacity-90 transition-opacity" />
          </a>
          {msg.content && msg.content !== 'Image' && <div className="text-[15px]">{parseTextWithLinks(msg.content)}</div>}
        </div>
      )
    }
    if (msg.type === 'audio' && msg.file_url) {
      return (
        <div className="mt-1 flex items-center gap-2">
          <audio controls src={msg.file_url} className="h-8 w-48 custom-audio" />
        </div>
      )
    }
    return <div className="text-[15px]">{parseTextWithLinks(msg.content)}</div>
  }

  // Handle textarea auto-resize
  const handleTextareaInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setNewMessage(e.target.value)
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(e as unknown as React.FormEvent)
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto'
      }
    }
  }

  const onEmojiClick = (emojiObj: any) => {
    setNewMessage(prev => prev + emojiObj.emoji)
  }

  return (
    <div className={`flex w-full h-[100dvh] md:h-[90vh] ${isCallActive ? 'flex-col md:flex-row gap-0 md:gap-4' : 'flex-col'}`}>
      {/* Video Section (conditionally takes width on desktop if active) */}
      <div className={`${isCallActive ? 'w-full h-[35vh] md:h-full md:w-1/2 lg:w-7/12 shrink-0 z-50 sticky top-0 md:static bg-black' : 'w-full shrink-0 relative'}`}>
        <VideoCall 
          currentUser={currentUser} 
          partnerName={partnerName} 
          onCallStateChange={setIsCallActive}
        />
      </div>
      
      {/* Chat Section */}
      <div className={`flex flex-col h-full border-t md:border-0 border-gray-800 bg-[#0d1117] overflow-hidden md:rounded-2xl shadow-2xl ${isCallActive ? 'w-full md:w-1/2 lg:w-5/12 flex-1' : 'w-full flex-1'}`}>
        {/* Header */}
        <div className="bg-[#161b22] px-6 py-4 border-b border-gray-800 flex justify-between items-center shrink-0">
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
      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-1">
        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center text-center text-gray-500 text-sm">
            Space initialized. Awaiting first transmission...
          </div>
        )}
        
        {messages.map((msg, index) => {
          const isMe = msg.sender_id === currentUser.id
          
          let isConsecutive = false
          if (index > 0) {
            const prevMsg = messages[index - 1]
            if (prevMsg.sender_id === msg.sender_id) {
              const diffMs = new Date(msg.created_at).getTime() - new Date(prevMsg.created_at).getTime()
              // Group if sent within 2 minutes of the previous message
              if (diffMs < 2 * 60 * 1000) {
                isConsecutive = true
              }
            }
          }

          // Format the timestamp nicely
          const msgTime = new Date(msg.created_at).toLocaleTimeString([], { 
            hour: '2-digit', 
            minute: '2-digit' 
          })

          return (
            <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} ${isConsecutive ? 'mt-1' : 'mt-4'}`}>
              {!isConsecutive && (
                <div className={`flex items-baseline gap-2 mb-1 px-1 ${isMe ? 'flex-row-reverse' : ''}`}>
                  <span className="text-[13px] font-medium text-slate-400/90">
                    {isMe ? 'You' : msg.profiles?.display_name || msg.profiles?.email?.split('@')[0] || partnerName}
                  </span>
                  <span className="text-[10px] text-slate-500/80 font-medium">
                    {msgTime !== 'Invalid Date' ? msgTime : ''}
                  </span>
                </div>
              )}
              <div 
                className={`max-w-[85%] md:max-w-[75%] px-4 py-2.5 shadow-sm text-[15px] leading-relaxed tracking-wide ${
                  isMe 
                    ? `bg-gradient-to-tr from-blue-600 to-blue-500 text-white ${isConsecutive ? 'rounded-2xl rounded-tr-md rounded-br-md' : 'rounded-2xl rounded-br-sm'}` 
                    : `bg-[#1c2128] text-slate-100 border border-[#30363d] ${isConsecutive ? 'rounded-2xl rounded-tl-md rounded-bl-md' : 'rounded-2xl rounded-bl-sm'}`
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
        {/* Staged Image/GIF Preview */}
        {(stagedImage || stagedGifUrl) && imagePreviewUrl && (
          <div className="relative inline-block mb-3 p-2 bg-[#0d1117] rounded-xl border border-gray-700">
            <button 
              onClick={cancelStagedImage}
              className="absolute -top-3 -right-3 bg-red-500 text-white rounded-full p-1.5 shadow-md hover:bg-red-600 transition-colors z-10"
              title="Discard Image"
            >
              <Trash2 size={14} />
            </button>
            <img 
              src={imagePreviewUrl} 
              alt="Staged Preview" 
              className="h-20 w-auto rounded-lg object-cover" 
            />
            {stagedImage && (
              <p className="text-xs text-gray-500 mt-2 truncate w-full max-w-[150px]">
                {stagedImage.name}
              </p>
            )}
            {stagedGifUrl && (
              <p className="text-xs text-gray-500 mt-2 truncate w-full max-w-[150px]">
                GIPHY GIF
              </p>
            )}
          </div>
        )}

        {/* Recording Overlay */}
        {isRecording && (
           <div className="absolute inset-0 bg-[#161b22]/90 flex items-center justify-between px-6 z-10">
             <div className="flex items-center text-red-500 font-semibold gap-2 animate-pulse">
               <span className="w-3 h-3 bg-red-500 rounded-full animate-ping" />
               Recording Voice Note...
             </div>
             <div className="flex gap-3">
               <button
                 onClick={cancelRecording}
                 className="bg-gray-800 text-gray-300 p-2 rounded-xl hover:bg-gray-700 transition-colors flex items-center gap-2 border border-gray-700 shadow-sm"
                 title="Discard Recording"
               >
                 <Trash2 size={20} />
               </button>
               <button
                 onClick={stopRecording}
                 className="bg-red-500 text-white p-2 rounded-xl hover:bg-red-600 transition-colors flex items-center gap-2 shadow-md"
               >
                 <Square size={20} fill="currentColor" /> Send
               </button>
             </div>
           </div>
        )}

        {/* Emoji Picker Popover */}
        {showEmojiPicker && (
          <div className="absolute bottom-[calc(100%+10px)] left-4 z-50 shadow-2xl rounded-2xl overflow-hidden border border-gray-700">
            <EmojiPicker 
              theme={'dark' as any} 
              onEmojiClick={onEmojiClick}
              autoFocusSearch={false}
            />
          </div>
        )}

        {/* GIF Picker Popover */}
        {showGifPicker && (
          <div className="absolute bottom-[calc(100%+10px)] left-16 z-50 w-[300px] h-96 bg-slate-900 border gap-2 border-gray-700 rounded-2xl overflow-hidden flex flex-col drop-shadow-xl shadow-2xl">
            <input 
              type="text" 
              placeholder="Search GIFs..." 
              value={gifSearch}
              onChange={(e) => setGifSearch(e.target.value)}
              className="w-full bg-[#0d1117] text-white p-3 outline-none border-b border-gray-700 shrink-0"
            />
            {(!process.env.NEXT_PUBLIC_GIPHY_API_KEY) && (
              <div className="bg-yellow-500/10 text-yellow-500 text-[10px] text-center p-2 border-b border-yellow-500/20 shrink-0">
                Using GIPHY Beta Key. Add your own key in .env for production.
              </div>
            )}
            <div className="flex-1 overflow-y-auto custom-scrollbar bg-[#0d1117]">
              <Grid
                width={298}
                columns={2}
                fetchGifs={fetchGifs}
                key={gifSearch}
                onGifClick={(gif, e) => {
                  e.preventDefault()
                  selectGif(gif.images.original.url)
                }}
                noLink={true}
              />
            </div>
          </div>
        )}

        <form onSubmit={sendMessage} className="flex gap-3 items-end">
          <div className="flex-1 bg-[#0d1117] border border-gray-700 rounded-[20px] flex items-end px-2 py-2 focus-within:border-blue-500 transition-colors">
            
            {/* Emoji Trigger */}
            <button
              type="button"
              className="p-2.5 text-gray-400 hover:text-blue-400 transition-colors disabled:opacity-50"
              title="Emojis"
              onClick={() => {
                setShowEmojiPicker(!showEmojiPicker)
                setShowGifPicker(false)
              }}
              disabled={isUploading}
            >
              <Smile size={20} />
            </button>

            {/* GIF Trigger */}
            <button
              type="button"
              className="p-2.5 text-gray-400 hover:text-blue-400 transition-colors disabled:opacity-50 font-bold text-sm tracking-tighter flex items-center justify-center h-[40px]"
              title="GIFs"
              onClick={() => {
                setShowGifPicker(!showGifPicker)
                setShowEmojiPicker(false)
              }}
              disabled={isUploading}
            >
              GIF
            </button>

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
              className="p-2.5 text-gray-400 hover:text-blue-400 transition-colors disabled:opacity-50" 
              title="Send Image"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
            >
              {isUploading ? <Loader2 size={20} className="animate-spin text-blue-500" /> : <ImageIcon size={20} />}
            </button>
            
            <textarea
              ref={textareaRef}
              value={newMessage}
              onChange={handleTextareaInput}
              onKeyDown={handleKeyDown}
              placeholder="Type a secure message..."
              className="flex-1 bg-transparent border-none focus:outline-none px-3 py-3 text-gray-100 resize-none min-h-[44px] max-h-[120px] overflow-y-auto"
              disabled={isUploading}
              rows={1}
            />
            
            <button 
              type="button" 
              className="p-2.5 text-gray-400 hover:text-red-400 transition-colors disabled:opacity-50" 
              title="Voice Note"
              onClick={startRecording}
              disabled={isUploading}
            >
              <Mic size={20} />
            </button>
          </div>
          
          <button
            type="submit"
            disabled={(!newMessage.trim() && !stagedImage) || isUploading}
            className="bg-blue-600 text-white p-4 h-[56px] rounded-[20px] hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 flex items-center justify-center"
          >
            <Send size={20} />
          </button>
        </form>
      </div>
      </div>
    </div>
  )
}
