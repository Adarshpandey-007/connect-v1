'use client'

import { useEffect, useState, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Send, Image as ImageIcon, Mic, Square, Loader2, Trash2, Smile, Clock, AlertCircle, LogOut, User as UserIcon, ArrowLeft, Check, CheckCheck, ArrowDown, Lock, Unlock, Key, Zap, FileText, File as FileIcon, UploadCloud, Download } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { deriveRoomKey, encryptMessage, decryptMessage } from '@/lib/security/crypto'
import { getCachedFile, encryptAndCacheFile } from '@/lib/cache/vault-cache'
import toast from 'react-hot-toast'
import VideoCallSwitch from '../video/VideoCallSwitch'
import GroupInfo from '../group/GroupInfo'
import ContactInfo from './ContactInfo'
import EmojiPicker from 'emoji-picker-react'
import { GiphyFetch } from '@giphy/js-fetch-api'
import { Grid } from '@giphy/react-components'

type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected'

type Message = {
  id: string
  sender_id: string
  content: string
  type: string
  file_url: string | null
  created_at: string
  status?: 'sent' | 'delivered' | 'read'
  profiles?: { email?: string, display_name?: string, avatar_url?: string, username?: string }
  syncStatus?: 'pending' | 'sent' | 'failed'
}

export default function Chat({ 
  currentUser, 
  conversationId, 
  friendDetails,
  isGroup = false
}: { 
  currentUser: { id: string, email: string }, 
  conversationId: string, 
  friendDetails: any,
  isGroup?: boolean
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const tableName = isGroup ? 'group_messages' : 'messages'
  const filterCol = isGroup ? 'group_id' : 'conversation_id'

  // E2EE Cryptographic States
  const [isE2ee, setIsE2ee] = useState(true) // Turn E2EE on by default for standard portal security
  const [roomKey, setRoomKey] = useState<CryptoKey | null>(null)
  const roomKeyRef = useRef<CryptoKey | null>(null)
  const [passphraseInput, setPassphraseInput] = useState('ConnectSecurePass99!') // prefilled for recruiter showcase
  const [isDerivingKey, setIsDerivingKey] = useState(false)
  const channelRef = useRef<any>(null)

  // Keep room key ref updated to prevent stale closures in event handlers
  useEffect(() => {
    roomKeyRef.current = roomKey
  }, [roomKey])

  // Automatically derive key on room switch or E2EE toggle
  useEffect(() => {
    if (!isE2ee) {
      setRoomKey(null)
      return
    }

    let isMounted = true
    const autoDerive = async () => {
      setRoomKey(null) // Reset key while deriving new one
      if (!passphraseInput.trim()) return

      setIsDerivingKey(true)
      try {
        const derived = await deriveRoomKey(passphraseInput, conversationId)
        if (isMounted) {
          setRoomKey(derived)
        }
      } catch (err) {
        console.error("Auto-derivation failed:", err)
      } finally {
        if (isMounted) {
          setIsDerivingKey(false)
        }
      }
    }

    autoDerive()

    return () => {
      isMounted = false
    }
  }, [conversationId, isE2ee])

  // Automatically decrypt loaded encrypted messages when the derived room key becomes available
  useEffect(() => {
    if (!roomKey || messages.length === 0) return

    let isMounted = true
    const decryptExisting = async () => {
      let updated = false
      const decrypted = await Promise.all(
        messages.map(async (msg) => {
          if (msg.content.startsWith('v4.enc.AES-GCM.')) {
            updated = true
            try {
              const text = await decryptMessage(msg.content, roomKey)
              return { ...msg, content: text }
            } catch {
              return { ...msg, content: '🔑 [DECRYPTION FAILED]' }
            }
          }
          return msg
        })
      )
      if (updated && isMounted) {
        setMessages(decrypted)
      }
    }

    decryptExisting()

    return () => {
      isMounted = false
    }
  }, [roomKey])

  const handleUnlockChannel = async () => {
    if (!passphraseInput.trim()) return
    setIsDerivingKey(true)
    const toastId = toast.loading('Deriving symmetric master key (100,000 PBKDF2 iterations)...')
    try {
      const derived = await deriveRoomKey(passphraseInput, conversationId)
      setRoomKey(derived)
      
      // Decrypt any already loaded messages optimistically
      const decrypted = await Promise.all(
        messages.map(async (msg) => {
          if (msg.content.startsWith('v4.enc.AES-GCM.')) {
            try {
              const text = await decryptMessage(msg.content, derived)
              return { ...msg, content: text }
            } catch {
              return { ...msg, content: '🔑 [DECRYPTION FAILED - Invalid Passphrase]' }
            }
          }
          return msg
        })
      )
      setMessages(decrypted)
      toast.success('Channel E2EE keys decrypted successfully.', { id: toastId })
    } catch (err) {
      console.error(err)
      toast.error('Failed to derive cryptographic key.', { id: toastId })
    } finally {
      setIsDerivingKey(false)
    }
  }
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting')
  const [offlineQueue, setOfflineQueue] = useState<Message[]>([])
  const [autoReconnect, setAutoReconnect] = useState(true) // Turn Auto-Reconnect on by default for high-availability P2P stability
  const [reconnectTrigger, setReconnectTrigger] = useState(0)
  
  // Pagination & Typings
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [hasMoreMessages, setHasMoreMessages] = useState(true)
  const [partnerTyping, setPartnerTyping] = useState(false)
  const [isPartnerOnline, setIsPartnerOnline] = useState(false)
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // WebRTC P2P Direct File Transfer States & Refs
  const p2pConnRef = useRef<RTCPeerConnection | null>(null)
  const p2pChannelRef = useRef<RTCDataChannel | null>(null)
  const p2pIncomingChunks = useRef<ArrayBuffer[]>([])
  const p2pReceivedSize = useRef<number>(0)
  const p2pIncomingMeta = useRef<{ name: string, size: number, type: string, hash: string } | null>(null)
  const [p2pProgress, setP2pProgress] = useState<number | null>(null)
  const [p2pStatus, setP2pStatus] = useState<string>('')
  const [stagedFile, setStagedFile] = useState<File | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const pendingDownloadsRef = useRef<Set<string>>(new Set())
  const downloadToastRef = useRef<string | null>(null)
  const createdBlobUrlsRef = useRef<Set<string>>(new Set())
  const dragCounterRef = useRef(0)

  const getIceConfiguration = () => {
    try {
      if (process.env.NEXT_PUBLIC_ICE_SERVERS) {
        return { iceServers: JSON.parse(process.env.NEXT_PUBLIC_ICE_SERVERS) }
      }
    } catch (e) {
      console.warn("Failed to parse NEXT_PUBLIC_ICE_SERVERS in Chat", e)
    }
    return {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    }
  }

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
  }

  const cleanupP2pConnection = () => {
    setTimeout(() => {
      setP2pProgress(null)
      setP2pStatus('')
    }, 2000)
    
    if (downloadToastRef.current) {
      toast.dismiss(downloadToastRef.current)
      downloadToastRef.current = null
    }

    if (p2pChannelRef.current) {
      p2pChannelRef.current.close()
      p2pChannelRef.current = null
    }
    if (p2pConnRef.current) {
      p2pConnRef.current.close()
      p2pConnRef.current = null
    }
  }

  const startP2pFileTransfer = async (file: File, isResponse = false) => {
    if (!channelRef.current) {
      toast.error('Signaling channel not ready')
      return
    }
    
    setP2pProgress(0)
    setP2pStatus('Connecting to peer...')
    toast.loading(`Connecting to peer to transfer ${file.name}...`, { id: 'p2p-toast' })
    
    let fileHash = ''
    try {
      const arrayBuffer = await file.arrayBuffer()
      const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
      fileHash = Array.from(new Uint8Array(hashBuffer))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('')
    } catch (e) {
      fileHash = 'p2p_fallback_' + Date.now()
    }
    
    const fileMetadata = {
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      hash: fileHash
    }
    
    const pc = new RTCPeerConnection(getIceConfiguration())
    p2pConnRef.current = pc
    
    pc.onicecandidate = (event) => {
      if (event.candidate && channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'p2p-file-signal',
          payload: { type: 'candidate', data: event.candidate, sender_id: currentUser.id, target_id: partnerId }
        })
      }
    }
    
    const dc = pc.createDataChannel('file-transfer', { ordered: true })
    dc.binaryType = 'arraybuffer'
    p2pChannelRef.current = dc
    
    dc.onopen = async () => {
      console.log('[P2P] Sender Data channel opened. Starting file stream...')
      setP2pStatus('Sending file...')
      
      try {
        const buffer = await file.arrayBuffer()
        const chunkSize = 16384 // 16KB chunks
        let offset = 0
        
        const sendNextChunk = () => {
          while (offset < buffer.byteLength) {
            if (dc.bufferedAmount > 1048576) {
              setTimeout(sendNextChunk, 50)
              return
            }
            
            const chunk = buffer.slice(offset, offset + chunkSize)
            dc.send(chunk)
            offset += chunk.byteLength
            
            const pct = Math.round((offset / buffer.byteLength) * 100)
            setP2pProgress(pct)
            setP2pStatus(`Sending: ${pct}%`)
          }
          
          dc.send('EOF')
          console.log('[P2P] Sender complete. Sent EOF.')
          setP2pStatus('Complete!')
          toast.success(`Sent file: ${file.name}`, { id: 'p2p-toast' })
          
          if (isResponse) {
            cleanupP2pConnection()
            return
          }
          
          encryptAndCacheFile(fileMetadata.hash, buffer, fileMetadata.type, fileMetadata.name).catch(console.error)

          const localUrl = URL.createObjectURL(file)
          createdBlobUrlsRef.current.add(localUrl)
          const p2pContent = JSON.stringify({
            name: file.name,
            size: file.size,
            hash: fileMetadata.hash,
            isP2P: true,
            localUrl
          })
          
          const senderMsg: Message = {
            id: 'p2p_' + Math.random().toString(36).substring(2),
            sender_id: currentUser.id,
            content: p2pContent,
            type: 'p2p-file',
            file_url: 'p2p:' + fileMetadata.hash,
            created_at: new Date().toISOString(),
            profiles: { email: currentUser.email, display_name: 'You' }
          }
          setMessages(prev => [...prev, senderMsg])

          supabase.from(tableName).insert({
            [filterCol]: conversationId,
            sender_id: currentUser.id,
            content: p2pContent,
            type: 'p2p-file',
            file_url: 'p2p:' + fileMetadata.hash
          }).select().then(({ data, error }) => {
            if (error) {
              console.error('[P2P] Failed to save message record in DB:', error)
            } else if (data && data[0]) {
              setMessages(prev => prev.map(m => m.id === senderMsg.id ? { ...m, id: data[0].id } : m))
            }
          })

          cleanupP2pConnection()
        }
        
        sendNextChunk()
      } catch (err) {
        console.error('[P2P] Failed to stream file buffer:', err)
        toast.error('File stream failed', { id: 'p2p-toast' })
        cleanupP2pConnection()
      }
    }
    
    dc.onclose = () => {
      console.log('[P2P] Sender Data channel closed')
      cleanupP2pConnection()
    }
    
    try {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      
      channelRef.current?.send({
        type: 'broadcast',
        event: 'p2p-file-signal',
        payload: { type: 'offer', data: offer, sender_id: currentUser.id, target_id: partnerId, fileMetadata }
      })
    } catch (err) {
      console.error('[P2P] Failed to initiate P2P offer:', err)
      cleanupP2pConnection()
    }
  }

  const handleP2pSignal = async (type: string, data: any, senderId: string, fileMetadata?: any) => {
    console.log(`[P2P] Received signal type: ${type} from ${senderId}`)
    
    if (type === 'offer') {
      p2pIncomingChunks.current = []
      p2pReceivedSize.current = 0
      p2pIncomingMeta.current = fileMetadata
      
      setP2pProgress(0)
      setP2pStatus(`Connecting...`)
      if (downloadToastRef.current) {
        toast.dismiss(downloadToastRef.current)
        downloadToastRef.current = null
      }
      toast.loading(`Incoming P2P file: ${fileMetadata.name} (${formatSize(fileMetadata.size)})`, { id: 'p2p-toast', duration: 4000 })
      
      const pc = new RTCPeerConnection(getIceConfiguration())
      p2pConnRef.current = pc
      
      pc.onicecandidate = (event) => {
        if (event.candidate && channelRef.current) {
          channelRef.current.send({
            type: 'broadcast',
            event: 'p2p-file-signal',
            payload: { type: 'candidate', data: event.candidate, sender_id: currentUser.id, target_id: senderId }
          })
        }
      }
      
      pc.ondatachannel = (event) => {
        const dc = event.channel
        dc.binaryType = 'arraybuffer'
        p2pChannelRef.current = dc
        
        dc.onopen = () => {
          console.log('[P2P] Data channel opened')
          setP2pStatus('Transferring file...')
        }
        
        dc.onmessage = async (e) => {
          if (typeof e.data === 'string') {
            if (e.data === 'EOF') {
              console.log('[P2P] File transfer EOF received')
              setP2pStatus('Saving file...')
              
              const meta = p2pIncomingMeta.current
              if (meta) {
                const blob = new Blob(p2pIncomingChunks.current, { type: meta.type })
                
                try {
                  const buffer = await blob.arrayBuffer()
                  await encryptAndCacheFile(meta.hash, buffer, meta.type, meta.name)
                  console.log(`[P2P] Saved received file to IndexedDB with hash: ${meta.hash}`)
                } catch (cacheErr) {
                  console.error('[P2P] Failed to save to local cache:', cacheErr)
                }

                const localUrl = URL.createObjectURL(blob)
                createdBlobUrlsRef.current.add(localUrl)
                
                // Update messages state: update in-place if message with this hash already exists, or append if not.
                setMessages(prev => {
                  let found = false
                  const updated = prev.map(m => {
                    if (m.type === 'p2p-file') {
                      try {
                        const mMeta = JSON.parse(m.content)
                        if (mMeta.hash === meta.hash) {
                          found = true
                          return {
                            ...m,
                            content: JSON.stringify({
                              ...mMeta,
                              localUrl
                            })
                          }
                        }
                      } catch (_) {}
                    }
                    return m
                  })

                  if (found) {
                    return updated
                  } else {
                    const newMsg: Message = {
                      id: 'p2p_' + Math.random().toString(36).substring(2),
                      sender_id: senderId,
                      content: JSON.stringify({
                        name: meta.name,
                        size: meta.size,
                        hash: meta.hash,
                        isP2P: true,
                        localUrl
                      }),
                      type: 'p2p-file',
                      file_url: 'p2p:' + meta.hash,
                      created_at: new Date().toISOString(),
                      profiles: { email: friendDetails?.email, display_name: partnerName }
                    }
                    return [...prev, newMsg]
                  }
                })

                // If this transfer was explicitly requested via "Download", auto-download it immediately
                if (pendingDownloadsRef.current.has(meta.hash)) {
                  pendingDownloadsRef.current.delete(meta.hash)
                  const link = document.createElement('a')
                  link.href = localUrl
                  link.download = meta.name
                  document.body.appendChild(link)
                  link.click()
                  document.body.removeChild(link)
                  toast.success(`Downloaded: ${meta.name}`, { id: 'p2p-toast' })
                } else {
                  toast.success(`Received file: ${meta.name}`, { id: 'p2p-toast' })
                }
              }
              
              cleanupP2pConnection()
            }
            return
          }
          
          p2pIncomingChunks.current.push(e.data)
          p2pReceivedSize.current += e.data.byteLength
          
          const meta = p2pIncomingMeta.current
          if (meta) {
            const pct = Math.round((p2pReceivedSize.current / meta.size) * 100)
            setP2pProgress(pct)
            setP2pStatus(`Receiving: ${pct}%`)
          }
        }
        
        dc.onclose = () => {
          console.log('[P2P] Data channel closed')
          cleanupP2pConnection()
        }
      }
      
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(data))
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        
        channelRef.current?.send({
          type: 'broadcast',
          event: 'p2p-file-signal',
          payload: { type: 'answer', data: answer, sender_id: currentUser.id, target_id: senderId }
        })
      } catch (err) {
        console.error('[P2P] Failed to answer offer:', err)
        cleanupP2pConnection()
      }
      
    } else if (type === 'answer') {
      const pc = p2pConnRef.current
      if (pc) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data))
        } catch (err) {
          console.error('[P2P] Failed to set remote description answer:', err)
          cleanupP2pConnection()
        }
      }
      
    } else if (type === 'candidate') {
      const pc = p2pConnRef.current
      if (pc && data) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(data))
        } catch (err) {
          console.error('[P2P] Failed to add ICE candidate:', err)
        }
      }
    } else if (type === 'request-file') {
      const { hash, name } = data
      try {
        const cached = await getCachedFile(hash)
        if (cached) {
          console.log(`[P2P] Auto-responding to file request for: ${name}`)
          const fileObj = new File([cached.blob], name, { type: cached.blob.type })
          startP2pFileTransfer(fileObj, true)
        }
      } catch (err) {
        console.error('[P2P] Error handling request-file:', err)
      }
    }
  }

  const handleP2pDownload = async (hash: string, name: string, localUrl?: string) => {
    const toastId = toast.loading('Locating file...')
    downloadToastRef.current = toastId
    try {
      // 1. Try localUrl first if available
      if (localUrl && localUrl.startsWith('blob:') && createdBlobUrlsRef.current.has(localUrl)) {
        try {
          const res = await fetch(localUrl)
          if (res.ok) {
            const link = document.createElement('a')
            link.href = localUrl
            link.download = name
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)
            toast.success('Downloaded from local memory!', { id: toastId })
            return
          }
        } catch (e) {
          console.log('[P2P] Transient blob URL expired or foreign; falling back to cache lookup.')
        }
      }

      // 2. Try looking up in the local IndexedDB cache
      const cached = await getCachedFile(hash)
      if (cached) {
        const objectUrl = URL.createObjectURL(cached.blob)
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = name || cached.fileName
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        setTimeout(() => URL.revokeObjectURL(objectUrl), 100)
        toast.success('Downloaded from local secure cache (Zero Egress!)', { id: toastId })
        return
      }

      // 3. Fallback: Request P2P transfer from partner
      if (!isGroup && isPartnerOnline) {
        pendingDownloadsRef.current.add(hash)
        toast.loading('Requesting P2P transfer from partner...', { id: toastId })
        channelRef.current?.send({
          type: 'broadcast',
          event: 'p2p-file-signal',
          payload: { type: 'request-file', data: { hash, name }, sender_id: currentUser.id, target_id: partnerId }
        })
      } else {
        toast.error('File not in cache, and partner is offline. Cannot transfer.', { id: toastId })
      }
    } catch (e) {
      toast.error('Failed to download file', { id: toastId })
    }
  }

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounterRef.current++
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true)
    }
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounterRef.current--
    if (dragCounterRef.current === 0) {
      setIsDragging(false)
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    dragCounterRef.current = 0
    
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    
    setStagedFile(file)
    if (file.type.startsWith('image/')) {
      setStagedImage(file)
      setImagePreviewUrl(URL.createObjectURL(file))
    } else {
      setStagedImage(null)
      setImagePreviewUrl(null)
    }
  }
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  
  const router = useRouter()
  
  const [partnerName, setPartnerName] = useState(friendDetails?.name || friendDetails?.username || friendDetails?.display_name || friendDetails?.email?.split('@')[0] || 'Partner')
  const [partnerId] = useState(friendDetails?.id)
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
  const [showProfileMenu, setShowProfileMenu] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [showNewMessagesBtn, setShowNewMessagesBtn] = useState(false)
  const [showGroupInfo, setShowGroupInfo] = useState(false)
  const [showContactInfo, setShowContactInfo] = useState(false)

  const [supabase] = useState(() => createClient())
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const lastMessageTimeRef = useRef<string | null>(null)
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const autoReconnectRef = useRef(autoReconnect)

  const startVideoCall = () => setIsCallActive(true)

  useEffect(() => {
    autoReconnectRef.current = autoReconnect
  }, [autoReconnect])

  useEffect(() => {
    // Reset state when switching conversations
    setMessages([])
    setHasMoreMessages(true)
    setIsLoadingMore(false)
    lastMessageTimeRef.current = null

    // 1. Fetch initial message history
    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from(tableName)
        .select('*, profiles(email, display_name)')
        .eq(filterCol, conversationId)
        .order('created_at', { ascending: false }) // Fetch descending
        .limit(20)
      
      if (data) {
        // Reverse them so oldest are on top
        let ordered = data.reverse() as any

        // Asynchronously decrypt the fetched message bodies if the room is already unlocked
        const activeKey = roomKeyRef.current
        if (isE2ee && activeKey) {
          ordered = await Promise.all(
            ordered.map(async (msg: any) => {
              if (msg.content.startsWith('v4.enc.AES-GCM.')) {
                try {
                  const text = await decryptMessage(msg.content, activeKey)
                  return { ...msg, content: text }
                } catch {
                  return { ...msg, content: '🔑 [DECRYPTION FAILED]' }
                }
              }
              return msg
            })
          )
        }

        setMessages(ordered)
        if (ordered.length < 20) setHasMoreMessages(false)
        if (ordered.length > 0) {
          lastMessageTimeRef.current = ordered[ordered.length - 1].created_at
        }
      }
      if (error) console.error("Fetch Messages Error: ", error)
    }
    fetchMessages()

    // 2. Subscribe to real-time changes with reconnect logic
    let channel: any;

    const connectChannel = () => {
      setConnectionStatus(prev => (prev === 'disconnected' ? 'reconnecting' : 'connecting'))

      // Clean up any existing channel with the same name from Supabase client cache to prevent duplicate subscription errors
      const existingChannel = supabase.getChannels().find(
        (c: any) => c.topic === `realtime:chat_room_${conversationId}` || c.topic === `chat_room_${conversationId}` || c.name === `realtime:chat_room_${conversationId}` || c.name === `chat_room_${conversationId}`
      )
      if (existingChannel) {
        supabase.removeChannel(existingChannel)
      }

      channel = supabase
        .channel(`chat_room_${conversationId}`)
      
      channelRef.current = channel

      channel
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: tableName, filter: `conversation_id=eq.${conversationId}` },
          (payload: any) => {
            const newMsg = payload.new as any
            if (newMsg.created_at) {
              lastMessageTimeRef.current = newMsg.created_at
            }
            
            if (newMsg.sender_id === currentUser.id) return
            
            // Mark incoming as read if we are looking at the screen
            if (document.visibilityState === 'visible') {
              supabase.from(tableName).update({ status: 'read' }).eq('id', newMsg.id).then()
            }

            const processIncoming = async () => {
              let processedMsg = { ...newMsg, profiles: {} } as Message;
              if (isE2ee && roomKeyRef.current && processedMsg.content.startsWith('v4.enc.AES-GCM.')) {
                try {
                  processedMsg.content = await decryptMessage(processedMsg.content, roomKeyRef.current);
                } catch {
                  processedMsg.content = '🔑 [DECRYPTION FAILED]';
                }
              }
              setMessages((prev) => {
                if (prev.some(m => m.id === processedMsg.id)) return prev;
                
                // If it is a P2P file message, look for an existing temporary message with the same hash/file_url
                if (processedMsg.type === 'p2p-file' && processedMsg.file_url) {
                  const tempIndex = prev.findIndex(m => m.id.startsWith('p2p_') && m.file_url === processedMsg.file_url);
                  if (tempIndex !== -1) {
                    // Update the temporary message with database values, keeping localUrl intact if valid
                    return prev.map((m, idx) => {
                      if (idx === tempIndex) {
                        try {
                          const localMeta = JSON.parse(m.content)
                          const dbMeta = JSON.parse(processedMsg.content)
                          return {
                            ...processedMsg,
                            content: JSON.stringify({
                              ...dbMeta,
                              localUrl: localMeta.localUrl || dbMeta.localUrl
                            })
                          }
                        } catch (e) {
                          return { ...processedMsg, content: m.content }
                        }
                      }
                      return m;
                    });
                  }
                }

                return [...prev, processedMsg]
              })
            }
            processIncoming()
          }
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: tableName, filter: `conversation_id=eq.${conversationId}` },
          (payload: any) => {
            const updatedMsg = payload.new as any;
            const processUpdate = async () => {
              let processedMsg = { ...updatedMsg } as Message;
              if (isE2ee && roomKeyRef.current && processedMsg.content.startsWith('v4.enc.AES-GCM.')) {
                try {
                  processedMsg.content = await decryptMessage(processedMsg.content, roomKeyRef.current);
                } catch {
                  processedMsg.content = '🔑 [DECRYPTION FAILED]';
                }
              }
              setMessages(prev => prev.map(m => m.id === processedMsg.id ? { ...m, ...processedMsg } : m))
            }
            processUpdate()
          }
        )
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: tableName, filter: `conversation_id=eq.${conversationId}` },
          (payload: any) => {
            const oldMsg = payload.old as any
            if (oldMsg && oldMsg.id) {
              setMessages(prev => prev.filter(m => m.id !== oldMsg.id))
            }
          }
        )
        // Presence for typing indicators & online status
        .on('presence', { event: 'sync' }, () => {
           const state = channel.presenceState()
           let isOtherTyping = false
           let partnerOnline = false
           for (const id in state) {
             const userState = state[id][0] as any
             if (userState.user_id !== currentUser.id) {
               if (userState.user_id === partnerId) {
                 partnerOnline = true
               }
               if (userState.typing) {
                 isOtherTyping = true
               }
             }
           }
           setPartnerTyping(isOtherTyping)
           setIsPartnerOnline(partnerOnline)
        })
        .on('broadcast', { event: 'p2p-file-signal' }, (payload: any) => {
          const { type, data, sender_id, target_id, fileMetadata } = payload.payload
          if (sender_id === currentUser.id) return
          if (target_id && target_id !== currentUser.id) return
          handleP2pSignal(type, data, sender_id, fileMetadata)
        })
        .subscribe((status: any, err?: any) => {
          if (status === 'SUBSCRIBED') {
            setConnectionStatus('connected')
            // Emit presence state initially
            channel.track({ user_id: currentUser.id, typing: false }).catch((err: any) => {
              console.error("Initial presence track failed:", err)
            })

            // Mark all unread from partner as read on connection
            supabase
              .from(tableName)
              .update({ status: 'read' })
              .eq(filterCol, conversationId)
              .neq('sender_id', currentUser.id)
              .eq('status', 'sent')
              .then()

            if (retryTimeoutRef.current) {
              clearTimeout(retryTimeoutRef.current)
              retryTimeoutRef.current = null
            }
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setConnectionStatus('disconnected')
            
            // Auto reconnect every 2 seconds ONLY if autoReconnect is enabled
             if (autoReconnectRef.current && !retryTimeoutRef.current) {
               retryTimeoutRef.current = setTimeout(() => {
                 retryTimeoutRef.current = null
                 if (channelRef.current) {
                   supabase.removeChannel(channelRef.current)
                   channelRef.current = null
                 }
                 connectChannel()
               }, 2000)
             }
          }
        })
    }

    connectChannel()

    return () => {
      console.log("Cleaning up channel")
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current)
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current)
        channelRef.current = null
      }
      const existingChannel = supabase.getChannels().find(
        (c: any) => c.topic === `realtime:chat_room_${conversationId}` || c.topic === `chat_room_${conversationId}` || c.name === `realtime:chat_room_${conversationId}` || c.name === `chat_room_${conversationId}`
      )
      if (existingChannel) {
        supabase.removeChannel(existingChannel)
      }
    }
  }, [supabase, currentUser.id, reconnectTrigger, conversationId])

  const gf = new GiphyFetch(process.env.NEXT_PUBLIC_GIPHY_API_KEY || 'sXpGFU6tVEnVNpio66XUCPKz4114pejx')
  const fetchGifs = (offset: number) => {
    if (gifSearch.trim()) {
      return gf.search(gifSearch, { offset, limit: 16 })
    }
    return gf.trending({ offset, limit: 16 })
  }

  // 3. Auto-scroll to the bottom when new messages arrive (only if we're near the bottom)
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  // Pagination Handler
  const handleScroll = async () => {
    if (scrollContainerRef.current) {
       const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current
       if (scrollHeight - scrollTop - clientHeight <= 20) {
          setShowNewMessagesBtn(false)
       }
    }
    if (!scrollContainerRef.current || isLoadingMore || !hasMoreMessages) return
    if (scrollContainerRef.current.scrollTop === 0 && messages.length > 0) {
      // Reached top, fetch more
      setIsLoadingMore(true)
      const oldestMsg = messages[0]
      const { data, error } = await supabase
        .from(tableName)
        .select('*, profiles(email, display_name)')
        .eq(filterCol, conversationId)
        .lt('created_at', oldestMsg.created_at)
        .order('created_at', { ascending: false })
        .limit(20)

      if (data) {
        if (data.length < 20) setHasMoreMessages(false)
        let ordered = data.reverse() as any
        
        const activeKey = roomKeyRef.current
        if (isE2ee && activeKey) {
          ordered = await Promise.all(
            ordered.map(async (msg: any) => {
              if (msg.content.startsWith('v4.enc.AES-GCM.')) {
                try {
                  const text = await decryptMessage(msg.content, activeKey)
                  return { ...msg, content: text }
                } catch {
                  return { ...msg, content: '🔑 [DECRYPTION FAILED]' }
                }
              }
              return msg
            })
          )
        }

        // Preserve scroll position
        const prevHeight = scrollContainerRef.current.scrollHeight
        setMessages(prev => [...ordered, ...prev])
        
        setTimeout(() => {
           if (scrollContainerRef.current) {
             scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight - prevHeight
           }
        }, 0)
      }
      setIsLoadingMore(false)
    }
  }

  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible') {
        setIsSyncing(true)
        if (lastMessageTimeRef.current) {
          const { data } = await supabase
            .from(tableName)
            .select('*, profiles(email, display_name)')
            .eq(filterCol, conversationId)
            .gt('created_at', lastMessageTimeRef.current)
            .order('created_at', { ascending: true })

          if (data && data.length > 0) {
             let newMsgs = data as any
             if (isE2ee && roomKeyRef.current) {
               newMsgs = await Promise.all(
                 newMsgs.map(async (msg: any) => {
                   if (msg.content.startsWith('v4.enc.AES-GCM.')) {
                     try {
                       const text = await decryptMessage(msg.content, roomKeyRef.current!)
                       return { ...msg, content: text }
                     } catch {
                       return { ...msg, content: '🔑 [DECRYPTION FAILED]' }
                     }
                   }
                   return msg
                 })
               )
             }

             setMessages(prev => {
               const filtered = newMsgs.filter((d: any) => !prev.some(m => m.id === d.id))
               return [...prev, ...filtered]
             })
             lastMessageTimeRef.current = data[data.length - 1].created_at
             
             if (scrollContainerRef.current) {
               const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current
               if (scrollHeight - scrollTop - clientHeight > 100) {
                 setShowNewMessagesBtn(true)
               } else {
                 setTimeout(() => {
                   messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
                 }, 100)
               }
             }
          }
        }
        await supabase
          .from(tableName)
          .update({ status: 'read' })
          .eq(filterCol, conversationId)
          .neq('sender_id', currentUser.id)
          .eq('status', 'sent')
        
        setTimeout(() => setIsSyncing(false), 1500)
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [conversationId, currentUser.id, supabase])

  // Queue flush and missing message fetch effect
  useEffect(() => {
    if (connectionStatus === 'connected') {
      // 1. Fetch missing messages
      const fetchMissing = async () => {
        if (!lastMessageTimeRef.current) return
        const { data, error } = await supabase
          .from(tableName)
          .select('*, profiles(email, display_name)')
          .eq(filterCol, conversationId)
          .gt('created_at', lastMessageTimeRef.current)
          .order('created_at', { ascending: true })

        if (data && data.length > 0) {
           let newMsgs = data as any
           const activeKey = roomKeyRef.current
           if (isE2ee && activeKey) {
             newMsgs = await Promise.all(
               newMsgs.map(async (msg: any) => {
                 if (msg.content.startsWith('v4.enc.AES-GCM.')) {
                   try {
                     const text = await decryptMessage(msg.content, activeKey)
                     return { ...msg, content: text }
                   } catch {
                     return { ...msg, content: '🔑 [DECRYPTION FAILED]' }
                   }
                 }
                 return msg
               })
             )
           }
           setMessages(prev => {
             const filtered = newMsgs.filter((d: any) => !prev.some(m => m.id === d.id))
             return [...prev, ...filtered]
           })
           lastMessageTimeRef.current = data[data.length - 1].created_at
        }
      }
      fetchMissing()

      // 2. Flush offline queue
      if (offlineQueue.length > 0) {
        const flushQueue = async () => {
          const currentQueue = [...offlineQueue]
          setOfflineQueue([])
          for (const pendingMsg of currentQueue) {
             let finalContent = pendingMsg.content
             const activeKey = roomKeyRef.current
             if (isE2ee && activeKey && pendingMsg.type === 'text') {
               try {
                 finalContent = await encryptMessage(pendingMsg.content, activeKey)
               } catch (err) {
                 console.error(err)
               }
             }

             const { data, error } = await supabase.from(tableName).insert({
                [filterCol]: conversationId,
                sender_id: pendingMsg.sender_id,
                content: finalContent,
                type: pendingMsg.type,
                file_url: pendingMsg.file_url 
             }).select()

             if (error) {
               setMessages(prev => prev.map(m => m.id === pendingMsg.id ? { ...m, syncStatus: 'failed' } : m))
             } else {
               setMessages(prev => prev.map(m => m.id === pendingMsg.id ? { ...m, id: data[0].id, syncStatus: 'sent' } : m))
               if (data[0].created_at) {
                 lastMessageTimeRef.current = data[0].created_at
               }
             }
          }
        }
        flushQueue()
      }
    }
  }, [connectionStatus, offlineQueue, supabase, conversationId, isE2ee, roomKey])

  // Clear chat history
  const clearChat = async () => {
    if (!window.confirm("Are you sure you want to clear the entire conversation? This action cannot be undone and will delete messages for both of you.")) return;

    try {
      // In Supabase, you must pass a filter to delete(). 
      // Deleting all messages matching any ID type (like gt a long time ago, or neq undefined):
      const { error } = await supabase
        .from(tableName)
        .delete()
        .eq(filterCol, conversationId)
      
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
    if (!newMessage.trim() && !stagedImage && !stagedFile && !stagedGifUrl) return

    const content = newMessage
    setNewMessage('') // Optimistically clear input UI
    setShowEmojiPicker(false)
    setShowGifPicker(false)
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }

    if (stagedFile || stagedImage) {
      const file = stagedFile || stagedImage;
      if (!isGroup && isPartnerOnline) {
        startP2pFileTransfer(file!);
        cancelStagedImage();
        return;
      }

      setIsUploading(true)
      const isImg = file!.type.startsWith('image/')
      const fileExt = file!.name.split('.').pop()
      const fileName = `${Math.random()}.${fileExt}`
      const filePath = `${currentUser.id}/${fileName}`

      const optimisticMsg: Message = {
        id: Math.random().toString(),
        sender_id: currentUser.id,
        content: file!.name,
        type: isImg ? 'image' : 'file',
        file_url: isImg ? imagePreviewUrl : null,
        created_at: new Date().toISOString(),
        profiles: { email: currentUser.email, display_name: 'You' }
      }
      
      setMessages(prev => [...prev, optimisticMsg])
      cancelStagedImage()

      try {
        const { error: uploadError } = await supabase.storage
          .from('chat-attachments')
          .upload(filePath, file!)

        if (uploadError) throw uploadError

        const { data: urlData } = supabase.storage
          .from('chat-attachments')
          .getPublicUrl(filePath)

        const { data, error } = await supabase.from(tableName).insert({
          [filterCol]: conversationId,
          sender_id: currentUser.id,
          content: file!.name,
          type: isImg ? 'image' : 'file',
          file_url: urlData.publicUrl
        }).select()
        
        if (error) throw error

        setMessages(prev => prev.map(m => m.id === optimisticMsg.id ? { ...m, id: data[0].id, file_url: urlData.publicUrl } : m))
      } catch (error: any) {
        console.error(error)
        toast.error('Failed to upload file')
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
        const { data, error } = await supabase.from(tableName).insert({
          [filterCol]: conversationId,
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
      profiles: { email: currentUser.email, display_name: 'You' },
      syncStatus: connectionStatus === 'connected' ? undefined : 'pending'
    }
    
    setMessages(prev => [...prev, optimisticMsg])
    console.log("Attempting to send message:", content, "from user:", currentUser.id)

    if (connectionStatus !== 'connected') {
      setOfflineQueue(prev => [...prev, optimisticMsg])
      toast.success("Saved offline. Will send when connected.")
      return
    }

    let finalContent = content
    if (isE2ee && roomKey) {
      try {
        finalContent = await encryptMessage(content, roomKey)
      } catch (err) {
        console.error(err)
        toast.error('Local encryption failed.')
        setMessages(prev => prev.filter(m => m.id !== optimisticMsg.id))
        return
      }
    }

    const { data, error } = await supabase.from(tableName).insert({
      [filterCol]: conversationId,
      sender_id: currentUser.id,
      content: finalContent,
      type: 'text'
    }).select()
    
    if (error) {
      console.error("Insert error exactly is:", error)
      toast.error(`DB Error: ${error.message}`)
      setMessages(prev => prev.map(m => m.id === optimisticMsg.id ? { ...m, syncStatus: 'failed' } : m))
    } else {
      console.log("Message inserted successfully:", data)
      setMessages(prev => prev.map(m => m.id === optimisticMsg.id ? { ...m, id: data[0].id, syncStatus: 'sent' } : m))
    }
  }

  // 5. Upload File/Image (Staging)
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setStagedFile(file)
    if (file.type.startsWith('image/')) {
      setStagedImage(file)
      setImagePreviewUrl(URL.createObjectURL(file))
    } else {
      setStagedImage(null)
      setImagePreviewUrl(null)
    }
    
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const cancelStagedImage = () => {
    if (imagePreviewUrl && (stagedImage || stagedFile)) {
      URL.revokeObjectURL(imagePreviewUrl)
    }
    setStagedImage(null)
    setStagedFile(null)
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

          await supabase.from(tableName).insert({
            [filterCol]: conversationId,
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
    if (msg.type === 'file' && msg.file_url) {
      const isPdf = /\.pdf$/i.test(msg.content)
      return (
        <div className="flex flex-col gap-2 mt-1 border border-slate-700/50 bg-[#1f2c34]/80 hover:bg-[#202c33] rounded-xl p-3 max-w-[280px] transition-all duration-200 animate-fade-in">
          <div className="flex items-center gap-3">
            <div className={`h-10 w-10 rounded-lg flex items-center justify-center border shrink-0 ${
              isPdf 
                ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' 
                : 'bg-blue-500/10 text-blue-400 border-blue-500/20'
            }`}>
              <FileText size={20} />
            </div>
            <div className="flex-grow min-w-0">
              <p className="text-xs font-semibold text-white truncate" title={msg.content}>{msg.content}</p>
              <p className="text-[10px] text-gray-400 mt-0.5">Cloud Attachment</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-700/40">
            <span className="text-[9px] text-gray-500 font-medium font-mono">Cloud Storage</span>
            <a
              href={msg.file_url}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-400 border border-emerald-500/20 font-bold text-[10px] px-3 py-1 rounded-full transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Download size={10} /> Download
            </a>
          </div>
        </div>
      )
    }
    if (msg.type === 'p2p-file') {
      let meta: any = null
      try {
        meta = JSON.parse(msg.content)
      } catch (e) {
        meta = { name: 'P2P File', size: 0, hash: '' }
      }

      return (
        <P2PFileRenderer
          meta={meta}
          handleP2pDownload={handleP2pDownload}
          isPartnerOnline={isPartnerOnline}
          isGroup={isGroup}
          createdBlobUrls={createdBlobUrlsRef}
        />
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
  const adjustTextareaHeight = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`
    }
  }

  const handleMessageChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setNewMessage(e.target.value)
    adjustTextareaHeight()

    // Send typing presence safely using active channel reference
    if (connectionStatus === 'connected' && channelRef.current) {
      channelRef.current.track({ user_id: currentUser.id, typing: true }).catch((err: any) => {
        console.error("Failed to track typing presence:", err)
      })
      
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = setTimeout(() => {
        if (channelRef.current) {
          channelRef.current.track({ user_id: currentUser.id, typing: false }).catch((err: any) => {
            console.error("Failed to track typing presence:", err)
          })
        }
      }, 2000)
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

  const handleToggleAutoReconnect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const isChecked = e.target.checked;
    setAutoReconnect(isChecked);
    if (isChecked && connectionStatus === 'disconnected') {
      setReconnectTrigger(p => p + 1);
    }
  }

  return (
    <div 
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`flex w-full h-[100dvh] md:h-[90vh] ${isCallActive ? 'flex-col md:flex-row gap-0 md:gap-4' : 'flex-col'} relative`}
    >
      {/* Drag & Drop Visual Overlay */}
      {isDragging && (
        <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-xl flex items-center justify-center p-6 z-50 pointer-events-none transition-all duration-500 ease-out animate-fade-in">
          <div className="bg-slate-900/80 border border-violet-500/25 backdrop-blur-2xl p-10 rounded-3xl shadow-[0_0_80px_-10px_rgba(139,92,246,0.3)] flex flex-col items-center justify-center text-center max-w-sm transform scale-100 transition-transform duration-500 ease-out animate-scale-up border-dashed border-2">
            <div className="h-16 w-16 bg-violet-600/10 rounded-2xl flex items-center justify-center text-violet-400 border border-violet-500/30 mb-4 shadow-[0_0_20px_0_rgba(139,92,246,0.2)] animate-pulse">
              <UploadCloud size={32} className="animate-bounce" />
            </div>
            <h3 className="text-white font-bold text-xl tracking-tight">Drop your file here</h3>
            <p className="text-gray-400 text-xs mt-2 px-4">
              Share files securely directly from your local browser vault.
            </p>
            {!isGroup && isPartnerOnline ? (
              <div className="mt-5 px-3 py-1.5 bg-violet-500/10 border border-violet-500/20 rounded-full flex items-center gap-1.5 text-violet-400 text-[10px] font-bold uppercase tracking-wider shadow-[0_0_15px_rgba(139,92,246,0.1)]">
                <Zap size={12} className="animate-pulse" /> P2P Link Active (Zero Cost)
              </div>
            ) : (
              <div className="mt-5 px-3 py-1.5 bg-blue-500/10 border border-blue-500/20 rounded-full flex items-center gap-1.5 text-blue-400 text-[10px] font-bold uppercase tracking-wider shadow-[0_0_15px_rgba(59,130,246,0.1)]">
                <FileIcon size={12} /> Standard Storage Upload
              </div>
            )}
          </div>
        </div>
      )}
      {/* Video Section (conditionally takes width on desktop if active) */}
      <div className={`${isCallActive ? 'w-full h-[35vh] md:h-full md:w-1/2 lg:w-7/12 shrink-0 z-50 sticky top-0 md:static bg-black' : 'w-full shrink-0 relative'}`}>
        <VideoCallSwitch 
          currentUser={currentUser} 
          partnerName={partnerName} 
          conversationId={conversationId} 
          onCallStateChange={setIsCallActive} 
          isGroup={isGroup}
          groupId={isGroup ? conversationId : undefined}
        />
      </div>
      
      {/* Chat Section */}
      <div className={`flex flex-col h-full border-t md:border-0 border-gray-800 bg-[#0d1117] overflow-hidden md:rounded-2xl shadow-2xl ${isCallActive ? 'w-full md:w-1/2 lg:w-5/12 flex-1' : 'w-full flex-1'}`}>
        
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-gray-800 bg-[#161b22] px-4 py-3 shadow-sm z-10 md:rounded-t-2xl">
          <div className="flex items-center gap-3">
            <button onClick={() => router.push('/')} className="text-gray-400 hover:text-white transition md:hidden">
              <ArrowLeft size={20} />
            </button>
            <div 
              className={`flex items-center gap-3 cursor-pointer group/header hover:bg-[#161b22] px-3 py-1.5 -ml-3 rounded-xl transition`}
              onClick={() => isGroup ? setShowGroupInfo(true) : setShowContactInfo(true)}
            >
              <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-gray-800 border border-gray-700 shadow-md flex justify-center items-center font-bold text-white text-lg">
                {friendDetails?.avatar_url ? (
                  <img src={friendDetails.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
                ) : isGroup ? (
                  <div className="w-full h-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                    {partnerName?.[0]?.toUpperCase()}
                  </div>
                ) : (
                  partnerName?.[0]?.toUpperCase()
                )}
              </div>
              <div className="flex flex-col">
                <h2 className="text-sm md:text-base font-semibold tracking-tight text-white flex items-center gap-1.5">
                  <span>{partnerName}</span>
                  {isE2ee && (
                    <span 
                      onClick={(e) => {
                        e.stopPropagation();
                        if (roomKey) {
                          setRoomKey(null); // Lock it back!
                          toast.success('Channel E2EE keys sealed.');
                        }
                      }}
                      title={roomKey ? 'Click to Seal Keys' : 'E2EE Active'}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold transition-all cursor-pointer ${
                        roomKey 
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20' 
                          : 'bg-blue-500/10 text-blue-400 border border-blue-500/20 hover:bg-blue-500/20'
                      }`}
                    >
                      {roomKey ? <Unlock size={10} /> : <Lock size={10} />}
                      <span>{roomKey ? 'Decrypted' : 'Locked'}</span>
                    </span>
                  )}
                </h2>
                <p className="text-[10px] md:text-xs flex items-center gap-1 mt-0.5">
                  <span className={`w-2 h-2 rounded-full ${
                    connectionStatus === 'connected' ? 'bg-green-500 animate-pulse' :
                    connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? 'bg-yellow-500 animate-pulse' :
                    'bg-red-500'
                  }`}></span>
                  <span className={`${
                    connectionStatus === 'connected' ? 'text-green-400' :
                    connectionStatus === 'reconnecting' || connectionStatus === 'connecting' ? 'text-yellow-400' :
                    'text-red-400'
                  }`}>
                    {connectionStatus === 'connected' ? 'Connected' :
                     connectionStatus === 'reconnecting' ? 'Reconnecting...' :
                     connectionStatus === 'connecting' ? 'Connecting...' :
                     'Offline'}
                  </span>
                </p>
              </div>
            </div>
          </div>
          
          <div className="flex items-center justify-end flex-wrap gap-2 flex-1">
            {isSyncing && (
               <div className="flex items-center gap-1.5 bg-blue-900/40 text-blue-400 text-[10px] md:text-xs px-2 py-1 rounded-full animate-pulse border border-blue-800 transition-all duration-300">
                 <Loader2 size={12} className="animate-spin" /> Syncing
               </div>
            )}
            <label className="flex items-center gap-2 text-[10px] md:text-xs text-gray-400 cursor-pointer hover:text-gray-300">
              <span className="hidden sm:inline">Auto-Connect</span>
              <div className="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={autoReconnect} 
                  onChange={handleToggleAutoReconnect} 
                  className="sr-only peer"
                />
                <div className="w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-500"></div>
              </div>
            </label>
            
            {connectionStatus === 'disconnected' && !autoReconnect && (
              <button 
                onClick={() => setReconnectTrigger(p => p + 1)}
                className="text-[10px] bg-blue-600 hover:bg-blue-500 text-white px-2 py-1 rounded-md transition-colors shadow-sm"
              >
                Connect
              </button>
            )}

            <div className="w-px h-6 bg-gray-800 mx-1"></div>

            <button 
              onClick={clearChat}
              disabled={messages.length === 0}
              className="text-gray-500 hover:text-red-400 p-2 rounded-full transition-colors disabled:opacity-30 disabled:cursor-not-allowed bg-gray-800/50 hover:bg-gray-800"
              title="Clear Conversation"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </header>

        {/* Messages Feed */}
      <div 
        className="flex-1 overflow-y-auto p-4 md:p-6 space-y-1"
        ref={scrollContainerRef}
        onScroll={handleScroll}
      >
        {isE2ee && !roomKey ? (
          isDerivingKey ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center space-y-6 select-none max-w-sm mx-auto my-12 animate-pulse">
              <div className="relative flex items-center justify-center">
                <div className="h-16 w-16 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-blue-400 flex items-center justify-center text-3xl shadow-[0_0_20px_rgba(59,130,246,0.15)] flex-shrink-0">
                  🔐
                </div>
                <div className="absolute inset-0 h-16 w-16 rounded-2xl border-2 border-blue-500/40 animate-ping opacity-25"></div>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-white tracking-tight flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin text-blue-400" />
                  Establishing Secure Session
                </h3>
                <p className="text-xs text-slate-400 leading-normal max-w-[260px] mx-auto">
                  Deriving local E2EE keys and performing PBKDF2 verification for maximum cryptographic privacy...
                </p>
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center space-y-6 select-none max-w-sm mx-auto my-12">
              <div className="h-14 w-14 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center text-3xl animate-pulse">
                🔑
              </div>
              <div>
                <h3 className="text-sm font-bold text-white tracking-tight">Channel Key Derivation Required</h3>
                <p className="text-xs text-slate-400 mt-1 leading-normal">
                  This secure group is protected by End-to-End local encryption. Enter the passphrase to derive your symmetric AES-GCM-256 decryption key.
                </p>
              </div>
              <div className="w-full space-y-3">
                <input 
                  type="password"
                  placeholder="Vault Passphrase..."
                  value={passphraseInput}
                  onChange={(e) => setPassphraseInput(e.target.value)}
                  disabled={isDerivingKey}
                  className="w-full bg-[#161b22] border border-gray-800 focus:border-blue-500 focus:outline-none rounded-xl text-center p-3 text-xs text-white font-mono placeholder-gray-600 transition-colors"
                />
                <button
                  type="button"
                  onClick={handleUnlockChannel}
                  disabled={isDerivingKey || !passphraseInput.trim()}
                  className="w-full bg-blue-600 hover:bg-blue-500 active:scale-95 disabled:bg-blue-800/40 text-white text-xs font-semibold py-3 rounded-xl transition-all shadow-md cursor-pointer flex items-center justify-center"
                >
                  {isDerivingKey ? <Loader2 size={14} className="animate-spin mr-2" /> : <Key size={14} className="mr-2" />}
                  <span>Derive Key & Enter Room</span>
                </button>
              </div>
            </div>
          )
        ) : (
          <>
            {isLoadingMore && (
              <div className="flex justify-center py-2">
                <Loader2 className="animate-spin text-gray-500" size={20} />
              </div>
            )}
            
            {messages.length === 0 && !isLoadingMore && (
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
            <div key={msg.id} className={`flex ${isMe ? 'flex-row-reverse' : 'flex-row'} items-end gap-2 ${isConsecutive ? 'mt-1' : 'mt-4'}`}>
              {/* Group Chat Avatar */}
              {isGroup && !isMe && (
                <div className="w-6 h-6 rounded-full overflow-hidden bg-gray-800 flex-shrink-0 mb-1 flex items-center justify-center text-[10px] font-bold border border-gray-700">
                  {msg.profiles?.avatar_url ? (
                    <img src={msg.profiles.avatar_url} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    msg.profiles?.username?.[0]?.toUpperCase() || msg.profiles?.email?.[0]?.toUpperCase() || 'U'
                  )}
                </div>
              )}
              <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                {!isConsecutive && (
                  <div className={`flex items-baseline gap-2 mb-1 px-1 ${isMe ? 'flex-row-reverse' : ''}`}>
                    <span className="text-[11px] sm:text-[13px] font-medium text-slate-400/90">
                      {isMe ? 'You' : msg.profiles?.display_name || msg.profiles?.email?.split('@')[0] || partnerName}
                    </span>
                    <span className="text-[9px] sm:text-[10px] text-slate-500/80 font-medium">
                      {msgTime !== 'Invalid Date' ? msgTime : ''}
                    </span>
                  </div>
                )}
                <div 
                  className={`max-w-[90%] sm:max-w-[85%] md:max-w-[75%] px-3 sm:px-4 py-2 sm:py-2.5 shadow-sm text-sm sm:text-[15px] leading-relaxed tracking-wide ${
                    isMe 
                      ? `bg-gradient-to-tr from-blue-600 to-blue-500 text-white ${isConsecutive ? 'rounded-2xl rounded-tr-md rounded-br-md' : 'rounded-2xl rounded-br-sm'}` 
                      : `bg-[#1c2128] text-slate-100 border border-[#30363d] ${isConsecutive ? 'rounded-2xl rounded-tl-md rounded-bl-md' : 'rounded-2xl rounded-bl-sm'}`
                  } ${msg.syncStatus === 'pending' ? 'opacity-70' : ''} break-words word-break-break-word whitespace-pre-wrap`}
                >
                {renderMessageContent(msg)}
                {isMe && (
                  <div className="flex justify-end mt-1 opacity-80 gap-1 items-center">
                    {(msg.syncStatus === 'pending' || msg.syncStatus === 'failed') ? (
                      <span className="text-[10px] flex items-center gap-1">
                        {msg.syncStatus === 'pending' && <><Clock size={10} /> Pending...</>}
                        {msg.syncStatus === 'failed' && <><AlertCircle size={10} className="text-red-300" /> Failed</>}
                      </span>
                    ) : (
                      <span className="text-[10px] flex items-center">
                        {msg.status === 'read' ? (
                          <CheckCheck size={14} className="text-blue-400" />
                        ) : msg.status === 'delivered' ? (
                          <CheckCheck size={14} className="text-gray-400" />
                        ) : (
                          <Check size={14} className="text-gray-400" />
                        )}
                      </span>
                    )}
                  </div>
                )}
                </div>
              </div>
            </div>
          )
        })}
        {partnerTyping && (
          <div className="flex items-start mt-4 animate-pulse px-1">
             <span className="text-[11px] sm:text-[13px] font-medium text-slate-400/90 italic">
               {partnerName} is typing...
             </span>
          </div>
        )}
        <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Input Area */}
      <div className="bg-[#161b22] p-4 border-t border-gray-800 relative">
        {/* P2P Transfer Progress Bar */}
        {p2pProgress !== null && (
          <div className="mb-3 bg-[#0d1117] border border-gray-700 rounded-xl p-3 flex flex-col gap-2 shadow-inner">
            <div className="flex items-center justify-between text-xs font-mono font-medium">
              <span className="text-gray-400 flex items-center gap-1.5">
                <Zap size={14} className="text-violet-400 animate-pulse" />
                {p2pStatus}
              </span>
              <span className="text-white font-bold">{p2pProgress}%</span>
            </div>
            <div className="h-1.5 w-full bg-gray-800 rounded-full overflow-hidden">
              <div className="h-full bg-violet-500 transition-all duration-300" style={{ width: `${p2pProgress}%` }} />
            </div>
          </div>
        )}

        {showNewMessagesBtn && (
          <button 
            onClick={() => {
               messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
               setShowNewMessagesBtn(false);
            }}
            className="absolute -top-12 left-1/2 transform -translate-x-1/2 bg-blue-600 hover:bg-blue-500 text-white rounded-full px-4 py-1.5 shadow-lg flex items-center gap-2 text-xs font-medium z-20 animate-bounce transition-all duration-300"
          >
            <ArrowDown size={14} /> New Messages
          </button>
        )}
        {/* Staged File/Image/GIF Preview */}
        {(stagedFile || stagedImage || stagedGifUrl) && (
          <div className="relative inline-block mb-3 p-3 bg-[#0d1117] rounded-xl border border-gray-700 max-w-[220px]">
            <button 
              onClick={cancelStagedImage}
              className="absolute -top-3 -right-3 bg-red-500 text-white rounded-full p-1.5 shadow-md hover:bg-red-600 transition-colors z-10"
              title="Discard Attachment"
            >
              <Trash2 size={14} />
            </button>
            {imagePreviewUrl ? (
              <img 
                src={imagePreviewUrl} 
                alt="Staged Preview" 
                className="h-20 w-auto rounded-lg object-cover" 
              />
            ) : (
              <div className="h-16 w-16 bg-[#161b22] border border-gray-850 rounded-lg flex items-center justify-center text-blue-400 border border-gray-700/50">
                <FileText size={32} />
              </div>
            )}
            {stagedFile && (
              <p className="text-xs text-gray-300 mt-2 truncate font-medium max-w-[180px]">
                {stagedFile.name}
              </p>
            )}
            {stagedImage && !stagedFile && (
              <p className="text-xs text-gray-300 mt-2 truncate font-medium max-w-[180px]">
                {stagedImage.name}
              </p>
            )}
            {stagedGifUrl && (
              <p className="text-xs text-gray-500 mt-2 truncate">
                GIPHY GIF
              </p>
            )}
            {!isGroup && isPartnerOnline && (stagedFile || stagedImage) && (
              <div className="flex items-center gap-1.5 mt-2 text-violet-400 font-semibold text-[10px] bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 rounded-lg w-max" title="Direct Peer-to-Peer Transfer (Zero Cost)">
                <Zap size={12} className="animate-pulse" />
                <span>P2P Transfer Active</span>
              </div>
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
          <div className="absolute bottom-[calc(100%+10px)] left-2 sm:left-4 z-50 shadow-2xl rounded-2xl overflow-hidden border border-gray-700 max-w-[90vw] sm:max-w-none">
            <EmojiPicker 
              theme={'dark' as any} 
              onEmojiClick={onEmojiClick}
              autoFocusSearch={false}
              width={typeof window !== 'undefined' && window.innerWidth < 400 ? '280px' : '350px'}
            />
          </div>
        )}

        {/* GIF Picker Popover */}
        {showGifPicker && (
          <div className="absolute bottom-[calc(100%+10px)] left-2 sm:left-16 right-2 sm:right-auto z-50 w-auto sm:w-[300px] h-80 sm:h-96 bg-slate-900 border gap-2 border-gray-700 rounded-2xl overflow-hidden flex flex-col drop-shadow-xl shadow-2xl">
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

        <form onSubmit={sendMessage} className="flex gap-2 sm:gap-3 items-end">
          <div className="flex-1 bg-[#0d1117] border border-gray-700 rounded-[20px] flex items-end px-1 sm:px-2 py-2 focus-within:border-blue-500 transition-colors">
            
            {/* Emoji Trigger */}
            <button
              type="button"
              className="p-2 sm:p-2.5 text-gray-400 hover:text-blue-400 transition-colors disabled:opacity-50"
              title="Emojis"
              onClick={() => {
                setShowEmojiPicker(!showEmojiPicker)
                setShowGifPicker(false)
              }}
              disabled={isUploading || (isE2ee && !roomKey)}
            >
              <Smile size={18} className="hidden sm:block" />
              <Smile size={16} className="sm:hidden" />
            </button>

            {/* GIF Trigger */}
            <button
              type="button"
              className="p-1 sm:p-2.5 text-gray-400 hover:text-blue-400 transition-colors disabled:opacity-50 font-bold text-xs sm:text-sm tracking-tighter flex items-center justify-center h-[36px] sm:h-[40px]"
              title="GIFs"
              onClick={() => {
                setShowGifPicker(!showGifPicker)
                setShowEmojiPicker(false)
              }}
              disabled={isUploading || (isE2ee && !roomKey)}
            >
              GIF
            </button>

            {/* Image/File Upload Button */}
            <input 
              type="file" 
              accept="image/*,video/*,application/pdf,application/zip,application/x-zip-compressed,text/plain" 
              className="hidden" 
              ref={fileInputRef} 
              onChange={handleImageUpload} 
            />
            <button 
              type="button" 
              className="p-1 sm:p-2.5 text-gray-400 hover:text-blue-400 transition-colors disabled:opacity-50" 
              title="Attach File"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading || (isE2ee && !roomKey)}
            >
              {isUploading ? <Loader2 size={18} className="animate-spin text-blue-500" /> : (
                <>
                  <FileText size={18} className="hidden sm:block" />
                  <FileText size={16} className="sm:hidden" />
                </>
              )}
            </button>
            
            <textarea
              ref={textareaRef}
              value={newMessage}
              onChange={handleMessageChange}
              onKeyDown={handleKeyDown}
              placeholder={isE2ee && !roomKey ? "Locked..." : "Message..."}
              className="flex-1 bg-transparent text-sm sm:text-base border-none focus:outline-none px-2 sm:px-3 py-2.5 sm:py-3 text-gray-100 resize-none min-h-[40px] sm:min-h-[44px] max-h-[120px] overflow-y-auto"
              disabled={isUploading || (isE2ee && !roomKey)}
              rows={1}
            />
            
            <button 
              type="button" 
              className="p-1 sm:p-2.5 text-gray-400 hover:text-red-400 transition-colors disabled:opacity-50" 
              title="Voice Note"
              onClick={startRecording}
              disabled={isUploading || (isE2ee && !roomKey)}
            >
              <Mic size={18} className="hidden sm:block" />
              <Mic size={16} className="sm:hidden" />
            </button>
          </div>
          
          <button
            type="submit"
            disabled={(!newMessage.trim() && !stagedImage && !stagedFile && !stagedGifUrl) || isUploading || (isE2ee && !roomKey)}
            className="bg-blue-600 hover:bg-blue-500 text-white p-2.5 sm:p-4 sm:h-[56px] rounded-full sm:rounded-[20px] hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 flex items-center justify-center shadow-lg"
          >
            {isUploading ? <Loader2 size={18} className="animate-spin sm:w-[20px] sm:h-[20px]" /> : (
              <>
                <Send size={18} className="hidden sm:block" />
                <Send size={16} className="sm:hidden" />
              </>
            )}
          </button>
        </form>
      </div>
      </div>

      {/* Group Info Panel */}
      {isGroup && (
        <GroupInfo
          groupId={conversationId}
          currentUser={currentUser}
          onClose={() => setShowGroupInfo(false)}
          onStartCall={startVideoCall}
          isVisible={showGroupInfo}
        />
      )}

      {/* Contact Info Panel */}
      {showContactInfo && !isGroup && (
        <ContactInfo
          partnerId={partnerId || ''}
          partnerName={partnerName}
          currentUser={currentUser}
          onClose={() => setShowContactInfo(false)}
          onStartCall={startVideoCall}
        />
      )}
    </div>
  )
}

// ----------------------------------------------------
// P2P File rendering helper with WhatsApp aesthetics
// ----------------------------------------------------
function P2PFileRenderer({
  meta,
  handleP2pDownload,
  isPartnerOnline,
  isGroup,
  createdBlobUrls
}: {
  meta: {
    name: string
    size: number
    type?: string
    hash: string
    localUrl?: string
  }
  handleP2pDownload: (hash: string, name: string, localUrl?: string) => void
  isPartnerOnline: boolean
  isGroup: boolean
  createdBlobUrls: React.MutableRefObject<Set<string>>
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(meta.localUrl || null)
  const [isCheckingCache, setIsCheckingCache] = useState(true)
  const [hasInCache, setHasInCache] = useState(false)

  useEffect(() => {
    let active = true
    const checkCache = async () => {
      // 1. If we have a localUrl already, validate it against the registered set
      if (meta.localUrl && meta.localUrl.startsWith('blob:') && createdBlobUrls.current.has(meta.localUrl)) {
        if (active) {
          setResolvedUrl(meta.localUrl)
          setHasInCache(true)
          setIsCheckingCache(false)
          return
        }
      }

      // 2. Lookup in local IndexedDB cache
      try {
        const cached = await getCachedFile(meta.hash)
        if (cached && active) {
          const objectUrl = URL.createObjectURL(cached.blob)
          createdBlobUrls.current.add(objectUrl)
          setResolvedUrl(objectUrl)
          setHasInCache(true)
        }
      } catch (e) {
        console.error('[P2P] Cache lookup failed:', e)
      }

      if (active) {
        setIsCheckingCache(false)
      }
    }

    checkCache()
    return () => {
      active = false
    }
  }, [meta.hash, meta.localUrl, createdBlobUrls])

  const isImage = /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(meta.name) || (meta.type && meta.type.startsWith('image/'))
  const isPdf = /\.pdf$/i.test(meta.name) || (meta.type && meta.type === 'application/pdf')

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
  }

  const getFileTypeName = (filename: string, mimeType?: string) => {
    if (mimeType) {
      if (mimeType === 'application/pdf') return 'PDF Document'
      if (mimeType.startsWith('image/')) {
        const subtype = mimeType.split('/')[1].toUpperCase()
        return `${subtype} Image`
      }
      if (mimeType.startsWith('audio/')) return 'Audio Recording'
      if (mimeType.startsWith('video/')) return 'Video File'
      if (mimeType === 'text/plain') return 'Text Document'
      if (mimeType === 'application/zip' || mimeType === 'application/x-zip-compressed') return 'ZIP Archive'
    }

    const ext = filename.split('.').pop()?.toLowerCase()
    if (!ext) return 'File'
    
    const extMap: Record<string, string> = {
      pdf: 'PDF Document',
      jpg: 'JPEG Image',
      jpeg: 'JPEG Image',
      png: 'PNG Image',
      gif: 'GIF Image',
      webp: 'WEBP Image',
      svg: 'SVG Vector',
      mp3: 'Audio File',
      wav: 'Audio File',
      m4a: 'Audio File',
      mp4: 'Video File',
      mov: 'Video File',
      avi: 'Video File',
      zip: 'ZIP Archive',
      rar: 'RAR Archive',
      txt: 'Text Document',
      doc: 'Word Document',
      docx: 'Word Document',
      xls: 'Excel Spreadsheet',
      xlsx: 'Excel Spreadsheet',
      ppt: 'PowerPoint Presentation',
      pptx: 'PowerPoint Presentation',
      js: 'JavaScript Source',
      ts: 'TypeScript Source',
      tsx: 'TypeScript React Source',
      jsx: 'JavaScript React Source',
      html: 'HTML Document',
      css: 'CSS Stylesheet',
      json: 'JSON Data',
      cpp: 'C++ Source',
      c: 'C Source',
      py: 'Python Script',
      md: 'Markdown Document'
    }

    return extMap[ext] || `${ext.toUpperCase()} File`
  }

  const handlePreviewClick = (e: React.MouseEvent) => {
    e.preventDefault()
    if (resolvedUrl) {
      if (isImage) {
        window.open(resolvedUrl, '_blank')
      } else {
        handleP2pDownload(meta.hash, meta.name, resolvedUrl)
      }
    } else {
      handleP2pDownload(meta.hash, meta.name)
    }
  }

  const containerClass = "flex flex-col gap-2 mt-1 border border-slate-700/50 bg-[#1f2c34]/80 hover:bg-[#202c33] rounded-xl p-3 max-w-[280px] transition-all duration-200 select-none animate-fade-in"

  // Image Layout with Preview
  if (isImage) {
    if (resolvedUrl) {
      return (
        <div className="flex flex-col mt-1 max-w-[280px] rounded-xl overflow-hidden border border-slate-700/50 bg-[#1f2c34]/50 group relative animate-fade-in">
          <a href={resolvedUrl} onClick={handlePreviewClick} target="_blank" rel="noopener noreferrer" className="block relative aspect-video w-full bg-slate-950">
            <img src={resolvedUrl} alt={meta.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
            <div className="absolute inset-0 bg-black/10 group-hover:bg-black/0 transition-colors" />
          </a>
          <div className="p-2 flex items-center justify-between gap-2 bg-[#1f2c34]/95 text-[10px] text-gray-300 font-mono select-none">
            <div className="flex-grow truncate pr-2" title={meta.name}>{meta.name}</div>
            <div className="shrink-0 text-gray-400 font-semibold">{formatSize(meta.size)}</div>
          </div>
          <div className="absolute top-2 right-2 bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-[8px] font-mono font-bold text-slate-300 border border-slate-700/50">
            {meta.name.split('.').pop()?.toUpperCase() || 'IMAGE'}
          </div>
        </div>
      )
    } else {
      // Blurred/download state before download
      return (
        <div className="flex flex-col mt-1 w-[260px] aspect-video rounded-xl overflow-hidden border border-slate-700/50 bg-slate-900/60 hover:bg-slate-900/80 relative flex items-center justify-center p-4 text-center transition-all duration-200 animate-fade-in">
          <div className="absolute inset-0 bg-slate-950/20 backdrop-blur-[2px]" />
          <div className="z-10 flex flex-col items-center justify-center gap-2">
            <div className="h-10 w-10 bg-slate-800 text-gray-300 rounded-full flex items-center justify-center border border-slate-700/60">
              <ImageIcon size={20} />
            </div>
            <div className="text-[11px] text-gray-200 font-medium truncate max-w-[200px]" title={meta.name}>{meta.name}</div>
            <div className="text-[9px] text-gray-400 font-mono">{formatSize(meta.size)}</div>
            <button
              onClick={() => handleP2pDownload(meta.hash, meta.name)}
              className="mt-1 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-400 border border-emerald-500/20 font-bold text-[10px] px-3 py-1 rounded-full transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Download size={10} /> Download
            </button>
          </div>
          <div className="absolute top-2 right-2 bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-[8px] font-mono font-bold text-slate-300 border border-slate-700/50">
            {meta.name.split('.').pop()?.toUpperCase() || 'IMAGE'}
          </div>
        </div>
      )
    }
  }

  // Document/PDF Layout
  return (
    <div className={containerClass}>
      <div className="flex items-center gap-3">
        <div className={`h-10 w-10 rounded-lg flex items-center justify-center border shrink-0 ${
          isPdf 
            ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' 
            : 'bg-blue-500/10 text-blue-400 border-blue-500/20'
        }`}>
          <FileText size={20} />
        </div>
        <div className="flex-grow min-w-0">
          <p className="text-xs font-semibold text-white truncate" title={meta.name}>{meta.name}</p>
          <p className="text-[10px] text-gray-400 mt-0.5 font-mono">{formatSize(meta.size)}</p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-700/40">
        <span className="text-[9px] text-slate-400 font-semibold font-mono uppercase tracking-wide">
          {getFileTypeName(meta.name, meta.type)}
        </span>
        <button
          onClick={() => handleP2pDownload(meta.hash, meta.name, resolvedUrl || undefined)}
          className="bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-400 border border-emerald-500/20 font-bold text-[10px] px-3 py-1 rounded-full transition-colors flex items-center gap-1 cursor-pointer"
        >
          {resolvedUrl ? 'Open' : <><Download size={10} /> Download</>}
        </button>
      </div>
    </div>
  )
}
