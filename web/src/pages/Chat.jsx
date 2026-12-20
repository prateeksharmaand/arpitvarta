import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, Navigate } from 'react-router-dom'
import { ArrowLeft, Send, PhoneOff, Wallet, Lock, ImagePlus, Mic, Trash2 } from 'lucide-react'
import { T } from '@i18n'
import { fetchProfessionalById } from '../lib/professionals'
import { normalizeProfessional } from '../lib/professionalDisplay'
import { useConsultation } from '../hooks/useConsultation'
import { useAuth } from '../context/AuthContext'
import Avatar from '../components/ui/Avatar'
import { setPageMeta } from '../lib/demo'
import { useChatUnlock } from '../lib/useChatUnlock'
import EncryptedImage from '../lib/EncryptedImage'
import { VoiceNote, useVoiceRecorder, fmtDuration } from '../lib/VoiceNote'
import { ContactRequestCard, ContactShareCard, contactBody } from '../components/chat/ContactRequest'
import ChatConsent from '../components/chat/ChatConsent'
import AnonymousButton from '../components/chat/AnonymousButton'

function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60).toString().padStart(2, '0')
  const s = (totalSeconds % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

const statusCopy = {
  connecting: 'Connecting…',
  queued: 'Waiting for the professional to accept…',
  rejected: 'Not available right now',
  insufficient_balance: 'Low wallet balance',
  ended: 'Chat ended',
  error: 'Connection problem',
}

export default function Chat() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [professional, setProfessional] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [text, setText] = useState('')
  const messagesEndRef = useRef(null)
  const typingTimeoutRef = useRef(null)
  const fileRef = useRef(null)
  const [sendingImage, setSendingImage] = useState(false)

  // Chats are end-to-end encrypted: unlock this browser's chat key (asking for
  // the chat PIN if needed) before the consultation is requested.
  // Consent comes first: nothing is requested or billed until the user agrees.
  const { ensure, modal } = useChatUnlock()
  const [consent, setConsent] = useState(null)
  const [unlocked, setUnlocked] = useState(false)
  useEffect(() => {
    if (!consent) return undefined
    let live = true
    ensure().then((ok) => {
      if (!live) return
      if (ok) setUnlocked(true)
      else navigate(-1)
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consent])

  const {
    status, errorMessage, messages, peerTyping, elapsedSeconds, sendMessage, sendImage, sendVoiceNote, respondContact, notice, endToEnd, setTyping, endConsultation,
  } = useConsultation({
    professionalId: id, type: 'chat', enabled: unlocked,
    extras: consent ? { consent: true, consent_text: consent } : undefined,
  })

  useEffect(() => {
    let cancelled = false
    fetchProfessionalById(id)
      .then((raw) => {
        if (!cancelled) setProfessional(normalizeProfessional(raw))
      })
      .catch(() => {
        if (!cancelled) setNotFound(true)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    if (professional) {
      setPageMeta(`Chat with ${professional.name} | CounselA`, `Live chat consultation with ${professional.name}.`)
    }
  }, [professional])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  if (notFound) {
    return <Navigate to="/professionals" replace />
  }

  function handleInputChange(e) {
    setText(e.target.value)
    setTyping(true)
    clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(() => setTyping(false), 1500)
  }

  function handleSend(e) {
    e.preventDefault()
    if (!text.trim()) return
    if (sendMessage(text)) setText('') // keep the text if it was blocked, so it can be edited
    setTyping(false)
  }

  async function handleImage(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !file.type.startsWith('image/')) return
    setSendingImage(true)
    try {
      await sendImage(file)
    } catch {
      // upload failed; nothing was sent
    } finally {
      setSendingImage(false)
    }
  }

  const voice = useVoiceRecorder()
  const [voiceError, setVoiceError] = useState('')
  const [sendingVoice, setSendingVoice] = useState(false)

  async function startVoice() {
    setVoiceError('')
    try {
      await voice.start(finishVoice)
    } catch (err) {
      setVoiceError(err?.name === 'NotAllowedError' ? 'Allow microphone access to send voice notes.' : err?.message || 'Could not start recording.')
    }
  }

  async function finishVoice() {
    const rec = await voice.stop()
    if (!rec) return
    setSendingVoice(true)
    try {
      await sendVoiceNote(rec.blob, rec.durationMs)
    } catch {
      setVoiceError('Voice note failed to send.')
    } finally {
      setSendingVoice(false)
    }
  }

  function handleEnd() {
    endConsultation()
  }

  const isOwnMessage = (msg) => (msg.sender_type ? msg.sender_type === 'user' : msg.sender_id === user?.id)

  return (
    <div className="container-page py-6 sm:py-8">
      {modal}
      {!consent && professional && (
        <ChatConsent professionalName={professional.name} onAgree={setConsent} onCancel={() => navigate(-1)} />
      )}
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1 text-sm text-text-secondary hover:text-brand mb-4"
      >
        <ArrowLeft size={16} /> Back
      </button>

      <div className="card flex flex-col h-[70vh] overflow-hidden !p-0">
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
          <Avatar src={professional?.photo} name={professional?.name} size={40} online={status === 'active'} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{professional?.name || 'Professional'}</p>
            <p className="text-xs text-text-muted">
              {status === 'active' ? `Live · ${formatTime(elapsedSeconds)}` : <T>{statusCopy[status] || status}</T>}
            </p>
          </div>
          {['connecting', 'queued', 'active'].includes(status) && <AnonymousButton professionalName={professional?.name} />}
          {status === 'active' && (
            <button
              type="button"
              onClick={handleEnd}
              className="w-9 h-9 rounded-xl bg-error/10 flex items-center justify-center text-error hover:bg-error/20 transition-colors"
              aria-label="End chat"
            >
              <PhoneOff size={16} />
            </button>
          )}
        </div>

        {/* Body */}
        {status === 'connecting' || status === 'queued' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
            <span className="w-12 h-12 rounded-full border-4 border-surface-light border-t-brand animate-spin" />
            <p className="text-sm text-text-secondary"><T>{statusCopy[status]}</T></p>
          </div>
        ) : status === 'rejected' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
            <p className="text-sm text-text-secondary">
              {professional?.name || 'This professional'} isn&apos;t available right now.
            </p>
            <button type="button" onClick={() => navigate(`/professional/profile/${id}`)} className="btn-outline">
              Back to Profile
            </button>
          </div>
        ) : status === 'insufficient_balance' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
            <Wallet size={28} className="text-brand" />
            <p className="text-sm text-text-secondary">
              You don&apos;t have enough wallet balance to start this consultation.
            </p>
            <button type="button" onClick={() => navigate('/account')} className="btn-primary">
              Add Money to Wallet
            </button>
          </div>
        ) : status === 'error' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
            <p className="text-sm text-error">{errorMessage || 'Something went wrong.'}</p>
            <button type="button" onClick={() => navigate(`/professional/profile/${id}`)} className="btn-outline">
              Back to Profile
            </button>
          </div>
        ) : status === 'ended' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-6">
            <p className="text-sm text-text-secondary">This consultation has ended.</p>
            <p className="text-xs text-text-muted">Duration: {formatTime(elapsedSeconds)}</p>
            <button type="button" onClick={() => navigate(`/professional/profile/${id}`)} className="btn-outline">
              Back to Profile
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-2.5">
            <p className="self-center max-w-xs flex items-start gap-2 text-[11px] leading-snug text-text-secondary bg-surface-light border border-border rounded-xl px-3 py-2 text-center">
              <Lock size={12} className="mt-0.5 shrink-0 text-brand" />
              {endToEnd
                ? 'Messages are end-to-end encrypted. No one outside this chat, not even CounselA, can read them.'
                : 'Your chats are secure and encrypted in transit. Your conversation stays private.'}
            </p>
            {messages.length === 0 && (
              <p className="text-xs text-text-muted text-center mt-4">
                You&apos;re connected — say hello to get started.
              </p>
            )}
            {messages.map((msg, i) => {
              const own = isOwnMessage(msg)
              if (msg.type === 'contact_request') {
                const body = contactBody(msg.content)
                return (
                  <ContactRequestCard
                    key={msg.id || i}
                    body={body}
                    professionalName={professional?.name || 'Your professional'}
                    answered={messages.some((m) => m.type === 'contact_share' && contactBody(m.content).rid === body.rid)}
                    canAnswer={status === 'active'}
                    user={user}
                    onRespond={respondContact}
                  />
                )
              }
              if (msg.type === 'contact_share') return <ContactShareCard key={msg.id || i} body={contactBody(msg.content)} />
              return (
                <div
                  key={msg.id || i}
                  className={`max-w-[80%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
                    own
                      ? 'self-end bg-brand text-white rounded-tr-sm'
                      : 'self-start bg-surface-light text-text-primary rounded-tl-sm'
                  }`}
                >
                  {msg.type === 'e2e_audio' || msg.type === 'audio'
                    ? <VoiceNote payload={msg.type === 'e2e_audio' ? msg.payload : undefined} url={msg.type === 'audio' ? msg.content : undefined} />
                    : msg.type === 'e2e_image'
                    ? <EncryptedImage payload={msg.payload} />
                    : msg.type === 'image'
                      ? <img src={msg.content} alt="Shared in chat" className="max-w-[240px] max-h-[240px] rounded-xl object-cover" />
                      : msg.content}
                </div>
              )
            })}
            {peerTyping && (
              <p className="text-xs text-text-muted italic">{professional?.name || 'Professional'} is typing…</p>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}

        {/* Input */}
        {status === 'active' && notice && (
          <p className="px-4 py-2 text-xs text-error bg-error/10 border-t border-error/20">{notice}</p>
        )}
        {status === 'active' && voiceError && (
          <p className="px-4 py-2 text-xs text-error bg-error/10 border-t border-error/20">{voiceError}</p>
        )}
        {status === 'active' && voice.recording && (
          <div className="flex items-center gap-2 px-3 py-3 border-t border-border shrink-0">
            <button type="button" onClick={voice.cancel} className="w-10 h-10 rounded-xl bg-surface-light text-text-secondary flex items-center justify-center shrink-0" aria-label="Cancel voice note">
              <Trash2 size={16} />
            </button>
            <div className="flex-1 flex items-center gap-2 px-4 h-10 rounded-xl bg-surface-light text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
              <span className="font-medium tabular-nums">{fmtDuration(voice.elapsed)}</span>
              <span className="text-text-muted">Recording…</span>
            </div>
            <button type="button" onClick={finishVoice} className="w-10 h-10 rounded-xl bg-brand text-white flex items-center justify-center shrink-0" aria-label="Send voice note">
              <Send size={16} />
            </button>
          </div>
        )}
        {status === 'active' && !voice.recording && (
          <form onSubmit={handleSend} className="flex items-center gap-2 px-3 py-3 border-t border-border shrink-0">
            {endToEnd && (
              <>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImage} />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={sendingImage}
                  className="w-10 h-10 rounded-xl bg-surface-light text-text-secondary flex items-center justify-center disabled:opacity-40 shrink-0"
                  aria-label="Send a photo"
                >
                  <ImagePlus size={16} />
                </button>
              </>
            )}
            <input
              type="text"
              value={text}
              onChange={handleInputChange}
              placeholder="Type a message…"
              className="input-field flex-1 !py-2.5"
            />
            {text.trim() ? (
              <button
                type="submit"
                className="w-10 h-10 rounded-xl bg-brand text-white flex items-center justify-center shrink-0"
                aria-label="Send message"
              >
                <Send size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={startVoice}
                disabled={sendingVoice}
                className="w-10 h-10 rounded-xl bg-brand text-white flex items-center justify-center disabled:opacity-40 shrink-0"
                aria-label="Record a voice note"
              >
                <Mic size={16} />
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
