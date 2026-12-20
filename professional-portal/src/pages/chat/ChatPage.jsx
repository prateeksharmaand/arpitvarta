import { useEffect, useState, useRef } from 'react'
import { MessageSquare, Send, Clock, Phone, Video, PhoneOff, Lock, ImagePlus, Square, Mic, Trash2, Contact } from 'lucide-react'
import toast from 'react-hot-toast'
import { professionalAPI } from '../../services/api'
import { getSocket } from '../../services/socket'
import { format } from 'date-fns'
import { useAuth } from '../../context/AuthContext'
import { useChatUnlock } from '../../lib/useChatUnlock'
import EncryptedImage from '../../lib/EncryptedImage'
import { VoiceNote, useVoiceRecorder, fmtDuration } from '../../lib/VoiceNote'
import { decodeMessage, fetchPeerKey, isChatReady, seal, chatKeyStatus, uploadEncryptedImage, uploadEncryptedAudio, uploadPlainAudio } from '../../lib/chatCrypto'
import { detectContactInfo, blockedMessageText } from '../../lib/contactFilter'
import { track } from '../../lib/analytics'
import CallScreen from '../call/CallScreen'
import NoConsultations from './NoConsultations'
import { RequestContactDialog, ContactRequestCard, ContactShareCard, contactBody } from './ContactRequest'

export default function ChatPage() {
  const [consultations, setConsultations] = useState([])
  const [selected, setSelected] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [askContact, setAskContact] = useState(false)
  const [loading, setLoading] = useState(true)
  const [incomingRequest, setIncomingRequest] = useState(null)
  const [showGreetings, setShowGreetings] = useState(false)
  const [timerSeconds, setTimerSeconds] = useState(0)
  const timerRef = useRef(null)
  const messagesEndRef = useRef(null)
  const { user, professional } = useAuth()
  // End-to-end encrypted chat
  const { ensure, modal } = useChatUnlock()
  const [peerKey, setPeerKey] = useState(null) // user's public key; null = older app, unencrypted
  const peerKeyRef = useRef(null)
  const lastSentRef = useRef(null)
  const [notice, setNotice] = useState('')
  const [sendingImage, setSendingImage] = useState(false)
  const fileRef = useRef(null)
  const [activeCall, setActiveCall] = useState(null) // voice/video accepted here: { id, type, user_name, socket }
  const [ending, setEnding] = useState(false)
  // The socket handlers are registered once, so they read these through refs
  const selectedRef = useRef(null)
  const activeCallRef = useRef(null)
  useEffect(() => { selectedRef.current = selected }, [selected])
  useEffect(() => { activeCallRef.current = activeCall }, [activeCall])
  useEffect(() => { peerKeyRef.current = peerKey }, [peerKey])

  // Unlock (or set up) the chat key once when the page opens, so accepting is instant
  useEffect(() => { ensure() }, [ensure])

  const professionalName = professional?.display_name || user?.name || 'Professional'

  useEffect(() => {
    professionalAPI.getConsultationHistory()
      .then(res => setConsultations(res.data.data || []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  // Listen for incoming consultation requests
  useEffect(() => {
    const socket = getSocket()
    if (!socket) return

    const onRequest = (data) => {
      setIncomingRequest(data)
    }

    const refreshList = () => professionalAPI.getConsultationHistory()
      .then(res => setConsultations(res.data.data || []))
      .catch(() => {})

    const onStarted = () => {
      setIncomingRequest(null)
      // Start local timer
      clearInterval(timerRef.current)
      setTimerSeconds(0)
      timerRef.current = setInterval(() => setTimerSeconds(s => s + 1), 1000)
      refreshList()
    }

    // Only the consultation that ended is affected. (Opening a past consultation
    // joins its room, and the server answers that with consultation_ended for it:
    // that used to close whatever chat had just been opened.)
    const onEnded = (data) => {
      const id = data?.consultation_id
      const sel = selectedRef.current
      const live = sel?.status === 'active' && (!id || id === sel.id)
      if (live || (id && id === activeCallRef.current?.id)) {
        clearInterval(timerRef.current)
        setTimerSeconds(0)
        setEnding(false)
      }
      if (live) setSelected(s => (s ? { ...s, status: 'completed' } : s))
      if (id && id === activeCallRef.current?.id) setActiveCall(null)
      if (live || id) refreshList()
    }

    // The request we accepted was already gone (user left, timed out, or we are
    // in another session): drop the placeholder instead of leaving a dead chat/call.
    const onUnavailable = (data) => {
      const id = data?.consultation_id
      toast.error(data?.message || 'This request is no longer available.')
      setConsultations(prev => prev.filter(c => !(c.id === id && c.status === 'active' && c.placeholder)))
      if (selectedRef.current?.id === id) setSelected(null)
      if (activeCallRef.current?.id === id) setActiveCall(null)
      clearInterval(timerRef.current)
      setTimerSeconds(0)
      refreshList()
    }

    // The client switched anonymous mode: show the new name everywhere at once
    const onIdentity = (data) => {
      const id = data?.consultation_id
      const rename = (c) => (c?.id === id ? { ...c, user_name: data.name } : c)
      setIncomingRequest(r => (r?.consultation_id === id ? { ...r, user: { ...r.user, name: data.name } } : r))
      setSelected(rename)
      setActiveCall(rename)
      refreshList()
    }

    socket.on('client_identity', onIdentity)
    socket.on('new_consultation_request', onRequest)
    socket.on('consultation_started', onStarted)
    socket.on('consultation_ended', onEnded)
    socket.on('consultation_unavailable', onUnavailable)

    return () => {
      socket.off('client_identity', onIdentity)
      socket.off('new_consultation_request', onRequest)
      socket.off('consultation_started', onStarted)
      socket.off('consultation_ended', onEnded)
      socket.off('consultation_unavailable', onUnavailable)
      clearInterval(timerRef.current)
    }
  }, [])

  function greetingMessages(userName) {
    return [
      `👋 Hello ${userName}! I am ${professionalName}. Thank you for reaching out — how can I help you today?`,
      `Hi ${userName}, ${professionalName} here. Please describe your situation in a few lines and share any relevant details or documents.`,
      `Welcome ${userName}! I am ${professionalName}. Tell me what you'd like to discuss and we'll go through your options together.`,
      `🙏 नमस्ते ${userName} जी! मैं ${professionalName} हूँ। बताइए, मैं आपकी क्या सहायता कर सकता/सकती हूँ?`,
      `नमस्ते ${userName} जी! मैं ${professionalName} हूँ। कृपया अपनी समस्या विस्तार से बताएं।`,
    ]
  }

  async function acceptRequest() {
    const socket = getSocket()
    if (!socket || !incomingRequest) return
    // Chats are end-to-end encrypted: unlock the key before accepting so the user isn't billed meanwhile
    if (incomingRequest.type === 'chat' && !(await ensure())) return
    socket.emit('accept_consultation', { consultation_id: incomingRequest.consultation_id })
    track('accept_consultation', { consultation_id: incomingRequest.consultation_id })
    const newConsultation = {
      id: incomingRequest.consultation_id,
      user_name: incomingRequest.user?.name,
      type: incomingRequest.type,
      status: 'active',
      duration_seconds: 0,
      placeholder: true,
    }
    setConsultations(prev => [newConsultation, ...prev])
    setIncomingRequest(null)
    if (newConsultation.type === 'voice' || newConsultation.type === 'video') {
      // Calls need the call screen (microphone/camera), not the text chat
      setActiveCall({ id: newConsultation.id, type: newConsultation.type, user_name: newConsultation.user_name, socket })
      return
    }
    setSelected(newConsultation)
    setShowGreetings(true)
  }

  // Professional ends the running chat. The server stops billing and sends
  // consultation_ended, which marks it completed here.
  function endChat() {
    const socket = getSocket()
    if (!socket || !selected || selected.status !== 'active' || ending) return
    if (!window.confirm(`End the chat with ${selected.user_name || 'this user'}? Billing stops now.`)) return
    setEnding(true)
    socket.emit('end_consultation', { consultation_id: selected.id })
    track('end_consultation', { consultation_id: selected.id })
    // If the confirmation event is missed, re-read the status from the server
    const id = selected.id
    setTimeout(() => {
      professionalAPI.getConsultationHistory().then(res => {
        const rows = res.data.data || []
        setConsultations(rows)
        const row = rows.find(c => c.id === id)
        if (row && row.status !== 'active') {
          setSelected(s => (s?.id === id ? { ...s, status: row.status } : s))
          clearInterval(timerRef.current)
          setTimerSeconds(0)
        }
      }).catch(() => {}).finally(() => setEnding(false))
    }, 4000)
  }

  function openConsultation(c) {
    // A voice/video session still running reopens the call screen
    if (c.status === 'active' && (c.type === 'voice' || c.type === 'video')) {
      setActiveCall({ id: c.id, type: c.type, user_name: c.user_name, socket: getSocket() })
      return
    }
    setShowGreetings(false)
    setSelected(c)
  }

  // Sends text or a photo payload — sealed end-to-end when the user's app supports it
  function emitPayload(payload, plain) {
    const socket = getSocket()
    if (!socket || !selected) return false
    if (isChatReady() && peerKeyRef.current) {
      lastSentRef.current = { id: selected.id, payload }
      socket.emit('send_message', { consultation_id: selected.id, content: seal(payload, peerKeyRef.current), message_type: 'e2e' })
      return true
    }
    if (!plain) return false
    socket.emit('send_message', { consultation_id: selected.id, content: plain, message_type: 'text' })
    return true
  }

  // Phone numbers / email addresses may not be shared. The server can't read
  // encrypted chats, so the check runs here and the attempt is reported.
  function sendText(text) {
    const check = detectContactInfo(text)
    if (check.blocked) {
      setNotice(blockedMessageText(check.detected))
      getSocket()?.emit('report_blocked_message', { consultation_id: selected.id, detected: check.detected, content: text })
      return false
    }
    setNotice('')
    return emitPayload({ t: 'text', b: text }, text)
  }

  function sendGreeting(text) {
    if (!selected) return
    sendText(text)
    setShowGreetings(false)
  }

  async function sendImage(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !file.type.startsWith('image/') || !selected) return
    setSendingImage(true)
    try {
      emitPayload(await uploadEncryptedImage(file))
    } catch {
      setNotice('Photo could not be sent. Please try again.')
    } finally {
      setSendingImage(false)
    }
  }

  const voice = useVoiceRecorder()
  const [sendingVoice, setSendingVoice] = useState(false)

  async function startVoice() {
    setNotice('')
    try {
      await voice.start(finishVoice)
    } catch (err) {
      setNotice(err?.name === 'NotAllowedError' ? 'Allow microphone access to send voice notes.' : err?.message || 'Could not start recording.')
    }
  }

  // Voice note: sealed end-to-end like photos when the user's app supports it, else a plain upload
  async function finishVoice() {
    const rec = await voice.stop()
    if (!rec || !selected) return
    setSendingVoice(true)
    try {
      if (isChatReady() && peerKeyRef.current) {
        emitPayload(await uploadEncryptedAudio(rec.blob, rec.durationMs))
      } else {
        const url = await uploadPlainAudio(rec.blob)
        getSocket()?.emit('send_message', { consultation_id: selected.id, content: url, message_type: 'audio' })
      }
    } catch {
      setNotice('Voice note could not be sent. Please try again.')
    } finally {
      setSendingVoice(false)
    }
  }

  function rejectRequest() {
    const socket = getSocket()
    if (!socket || !incomingRequest) return
    socket.emit('reject_consultation', { consultation_id: incomingRequest.consultation_id })
    track('reject_consultation', { consultation_id: incomingRequest.consultation_id })
    setIncomingRequest(null)
  }

  function formatTime(s) {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }

  useEffect(() => {
    if (!selected) return
    let live = true
    setPeerKey(null)
    setNotice('')
    ;(async () => {
      try {
        const res = await professionalAPI.getConsultationMessages(selected.id)
        const rows = res.data.data || []
        if (rows.some(m => m.message_type === 'e2e') && !isChatReady()) await ensure()
        if (live) setMessages(rows.map(decodeMessage))
      } catch { /* ignore */ }
      const key = await fetchPeerKey(selected.id)
      if (live) setPeerKey(key)
    })()

    const socket = getSocket()
    if (socket && selected.status === 'active') {
      socket.emit('join_consultation', { consultation_id: selected.id })
      const handler = (msg) => {
        if (msg.consultation_id === selected.id) setMessages(p => [...p, decodeMessage(msg)])
      }
      // A chat key changed (someone reset their chat PIN): reload keys and resend once
      const onStale = async () => {
        const last = lastSentRef.current
        lastSentRef.current = null
        await chatKeyStatus().catch(() => {})
        const key = await fetchPeerKey(selected.id)
        setPeerKey(key)
        peerKeyRef.current = key
        if (last && last.id === selected.id && isChatReady() && key) {
          socket.emit('send_message', { consultation_id: selected.id, content: seal(last.payload, key), message_type: 'e2e' })
        }
      }
      const onBlocked = (data) => setNotice(data?.message || 'Message not sent.')
      const onContactError = (data) => { if (data?.consultation_id === selected.id) toast.error(data?.message || 'Could not send the request') }
      socket.on('contact_error', onContactError)
      socket.on('new_message', handler)
      socket.on('e2e_key_stale', onStale)
      socket.on('message_blocked', onBlocked)
      return () => {
        live = false
        socket.off('new_message', handler)
        socket.off('e2e_key_stale', onStale)
        socket.off('message_blocked', onBlocked)
        socket.off('contact_error', onContactError)
      }
    }
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, selected?.status])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  function sendMessage() {
    if (!input.trim() || !selected) return
    if (sendText(input.trim())) setInput('') // keep blocked text so it can be edited
  }

  const isEmpty = !loading && consultations.length === 0 && !selected

  return (
    <div className={`flex flex-col gap-4 ${isEmpty ? '' : 'h-[calc(100vh-14rem)] min-h-[520px]'}`}>
      {modal}
      {activeCall && <CallScreen consultation={activeCall} onEnd={() => setActiveCall(null)} />}

      {/* Incoming Request Banner */}
      {incomingRequest && (
        <div className="flex items-center justify-between gap-4 bg-brand/15 border border-brand/40 rounded-2xl px-5 py-4 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-brand/30 flex items-center justify-center text-brand font-bold">
              {incomingRequest.user?.name?.[0]?.toUpperCase()}
            </div>
            <div>
              <p className="font-semibold text-text-primary">{incomingRequest.user?.name} is requesting a consultation</p>
              <p className="text-sm text-text-muted capitalize">
                {incomingRequest.type === 'chat' ? '💬 Chat' : incomingRequest.type === 'voice' ? '📞 Voice Call' : '📹 Video Call'}
                {' · '}{incomingRequest.is_free ? 'Free session' : `₹${incomingRequest.rate}/min`}
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button onClick={rejectRequest}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-error/20 text-error hover:bg-error/30 transition-colors text-sm font-medium">
              <PhoneOff size={15} /> Reject
            </button>
            <button onClick={acceptRequest}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-success text-white hover:bg-success/90 transition-colors text-sm font-medium">
              {incomingRequest.type === 'voice' ? <Phone size={15} /> : incomingRequest.type === 'video' ? <Video size={15} /> : <MessageSquare size={15} />}
              Accept
            </button>
          </div>
        </div>
      )}

      {/* Active session timer */}
      {timerSeconds > 0 && (
        <div className="flex items-center gap-3 bg-success/10 border border-success/30 rounded-xl px-4 py-2 text-sm">
          <Clock size={14} className="text-success" />
          <span className="text-success font-mono font-bold">{formatTime(timerSeconds)}</span>
          <span className="text-text-muted">Session in progress</span>
        </div>
      )}

    {isEmpty ? <NoConsultations /> : (
    <div className="flex gap-4 flex-1 min-h-0">
      {/* Consultation List */}
      <div className={`flex flex-col ${selected ? 'hidden lg:flex' : 'flex'} w-full lg:w-72 shrink-0`}>
        <h2 className="text-lg font-bold mb-4">Consultations</h2>
        {loading ? (
          <div className="flex items-center justify-center flex-1">
            <div className="w-6 h-6 border-2 border-brand border-t-transparent rounded-full animate-spin" />
          </div>
        ) : consultations.length === 0 ? (
          <div className="flex flex-col items-center justify-center flex-1 gap-3">
            <MessageSquare size={36} className="text-text-muted" />
            <p className="text-text-secondary text-sm text-center">No consultations yet</p>
          </div>
        ) : (
          <div className="flex flex-col gap-1 overflow-y-auto">
            {consultations.map(c => (
              <button key={c.id} onClick={() => openConsultation(c)}
                className={`flex items-center gap-3 p-3 rounded-xl text-left transition-colors ${
                  selected?.id === c.id ? 'bg-brand/15 border border-brand/30' : 'hover:bg-surface-light border border-transparent'
                }`}>
                <div className="w-10 h-10 rounded-full bg-brand/20 flex items-center justify-center text-brand font-semibold shrink-0">
                  {c.user_name?.[0]?.toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{c.user_name}</p>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs text-text-muted capitalize">{c.type}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full capitalize ${
                      c.status === 'active' ? 'bg-success/20 text-success'
                      : c.status === 'completed' ? 'bg-blue-500/20 text-blue-400'
                      : c.status === 'cancelled' ? 'bg-red-500 text-white'
                      : 'bg-brand/20 text-brand'
                    }`}>{c.status}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Chat Window */}
      {selected ? (
        <div className="flex flex-col flex-1 min-w-0">
          {/* Header */}
          <div className="flex items-center gap-3 pb-4 border-b border-border mb-4">
            <button onClick={() => setSelected(null)} className="lg:hidden text-text-muted hover:text-text-primary">←</button>
            <div className="w-10 h-10 rounded-full bg-brand/20 flex items-center justify-center text-brand font-semibold">
              {selected.user_name?.[0]?.toUpperCase()}
            </div>
            <div>
              <p className="font-semibold">{selected.user_name}</p>
              <p className="text-xs text-text-muted capitalize">{selected.type} · {selected.status}</p>
            </div>
            <div className="ml-auto flex items-center gap-3">
              <div className="flex items-center gap-1 text-text-muted text-xs">
                <Clock size={12} />
                {Math.round((selected.duration_seconds || 0) / 60)}m
              </div>
              {selected.status === 'active' && (
                <button onClick={() => setAskContact(true)} title="Ask the client for their phone number or email"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand/15 text-brand hover:bg-brand/25 transition-colors text-xs font-medium">
                  <Contact size={12} /> Request contact
                </button>
              )}
              {askContact && (
                <RequestContactDialog
                  onClose={() => setAskContact(false)}
                  onSend={(fields) => {
                    setAskContact(false)
                    getSocket()?.emit('request_contact', { consultation_id: selected.id, fields })
                  }}
                />
              )}
              {selected.status === 'active' && (
                <button onClick={endChat} disabled={ending}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-error/15 text-error hover:bg-error/25 transition-colors text-xs font-medium disabled:opacity-50">
                  <Square size={12} /> {ending ? 'Ending…' : 'End chat'}
                </button>
              )}
            </div>
          </div>

          {/* Greeting quick-send overlay */}
          {showGreetings && messages.length === 0 && (
            <div className="mb-4 p-4 bg-brand/5 border border-brand/20 rounded-2xl space-y-2">
              <p className="text-xs text-text-muted font-medium mb-3">👋 Send a greeting to {selected.user_name}</p>
              {greetingMessages(selected.user_name || 'there').map((msg, i) => (
                <button key={i} onClick={() => sendGreeting(msg)}
                  className="w-full text-left text-sm px-4 py-3 rounded-xl bg-surface hover:bg-brand/10 hover:border-brand/40 border border-border transition-colors text-text-secondary hover:text-text-primary">
                  {msg}
                </button>
              ))}
              <button onClick={() => setShowGreetings(false)}
                className="text-xs text-text-muted hover:text-text-primary mt-1 w-full text-center">
                Skip, I'll type my own
              </button>
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            <p className="mx-auto max-w-sm flex items-start gap-2 text-[11px] leading-snug text-text-secondary bg-surface-light border border-border rounded-xl px-3 py-2 text-center">
              <Lock size={12} className="mt-0.5 shrink-0 text-brand" />
              {peerKey
                ? 'Messages are end-to-end encrypted. No one outside this chat, not even CounselA, can read them.'
                : 'Your chats are secure and encrypted in transit. Your conversation stays private.'}
            </p>
            {messages.length === 0 && !showGreetings && (
              <p className="text-text-muted text-sm text-center py-8">No messages yet</p>
            )}
            {messages.map((m, idx) => (m.type === 'contact_request' || m.type === 'contact_share') ? (
              <div key={m.id} className={`flex ${m.sender_type === 'professional' ? 'justify-end' : 'justify-start'} animate-message-in`}>
                {m.type === 'contact_request'
                  ? <ContactRequestCard
                      body={contactBody(m.content || m.message)}
                      answered={messages.some(x => x.type === 'contact_share' && contactBody(x.content || x.message).rid === contactBody(m.content || m.message).rid)} />
                  : <ContactShareCard body={contactBody(m.content || m.message)} />}
              </div>
            ) : (
              <div
                key={m.id}
                style={{ animationDelay: `${idx === messages.length - 1 ? 0 : 0}ms` }}
                className={`flex ${m.sender_type === 'professional' ? 'justify-end' : 'justify-start'} animate-message-in`}
              >
                <div className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm ${
                  m.sender_type === 'professional'
                    ? 'bg-brand text-white rounded-br-sm'
                    : 'bg-surface-light text-text-primary rounded-bl-sm border border-border'
                }`}>
                  {m.type === 'e2e_audio' || m.type === 'audio'
                    ? <VoiceNote payload={m.type === 'e2e_audio' ? m.payload : undefined} url={m.type === 'audio' ? (m.content || m.message) : undefined} />
                    : m.type === 'e2e_image'
                    ? <EncryptedImage payload={m.payload} />
                    : m.type === 'image'
                      ? <img src={m.content || m.message} alt="Shared in chat" className="max-w-[240px] max-h-[240px] rounded-xl object-cover" />
                      : <p>{m.content || m.message}</p>}
                  <p className={`text-xs mt-1 ${m.sender_type === 'professional' ? 'text-white/60' : 'text-text-muted'}`}>
                    {format(new Date(m.created_at), 'h:mm a')}
                  </p>
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          {selected.status === 'active' && notice && (
            <p className="mt-3 rounded-xl bg-error/10 border border-error/20 px-3 py-2 text-xs text-error">{notice}</p>
          )}
          {selected.status === 'active' && voice.recording && (
            <div className="flex items-center gap-3 pt-4 border-t border-border mt-4">
              <button onClick={voice.cancel} aria-label="Cancel voice note"
                className="w-12 h-12 bg-surface-light border border-border rounded-xl flex items-center justify-center text-text-secondary">
                <Trash2 size={18} />
              </button>
              <div className="flex-1 flex items-center gap-2 px-4 h-12 rounded-xl bg-surface-light border border-border text-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                <span className="font-medium tabular-nums">{fmtDuration(voice.elapsed)}</span>
                <span className="text-text-muted">Recording…</span>
              </div>
              <button onClick={finishVoice} aria-label="Send voice note"
                className="w-12 h-12 bg-brand rounded-xl flex items-center justify-center hover:bg-brand-light transition-colors">
                <Send size={18} className="text-white" />
              </button>
            </div>
          )}
          {selected.status === 'active' && !voice.recording && (
            <div className="flex items-center gap-3 pt-4 border-t border-border mt-4">
              {peerKey && (
                <>
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={sendImage} />
                  <button onClick={() => fileRef.current?.click()} disabled={sendingImage} aria-label="Send a photo"
                    className="w-12 h-12 bg-surface-light border border-border rounded-xl flex items-center justify-center text-text-secondary disabled:opacity-40">
                    <ImagePlus size={18} />
                  </button>
                </>
              )}
              <input
                className="input-field flex-1"
                placeholder="Type a message..."
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendMessage()}
              />
              {input.trim() ? (
                <button onClick={sendMessage} aria-label="Send message"
                  className="w-12 h-12 bg-brand rounded-xl flex items-center justify-center hover:bg-brand-light transition-colors">
                  <Send size={18} className="text-white" />
                </button>
              ) : (
                <button onClick={startVoice} disabled={sendingVoice} aria-label="Record a voice note"
                  className="w-12 h-12 bg-brand rounded-xl flex items-center justify-center hover:bg-brand-light transition-colors disabled:opacity-40">
                  <Mic size={18} className="text-white" />
                </button>
              )}
            </div>
          )}
          {selected.status !== 'active' && (
            <p className="text-center text-text-muted text-sm pt-4 border-t border-border mt-4">
              This consultation has ended
            </p>
          )}
        </div>
      ) : (
        <div className="hidden lg:flex flex-1 items-center justify-center flex-col gap-3">
          <div className="w-16 h-16 rounded-2xl bg-brand/10 flex items-center justify-center">
            <MessageSquare size={30} className="text-brand" />
          </div>
          <p className="font-semibold">Pick a consultation</p>
          <p className="text-text-secondary text-sm text-center max-w-xs">Choose one on the left to read its messages and voice notes, or to carry on an active chat.</p>
        </div>
      )}
    </div>
    )}
    </div>
  )
}
