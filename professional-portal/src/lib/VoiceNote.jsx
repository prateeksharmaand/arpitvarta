import { useCallback, useEffect, useRef, useState } from 'react'
import { loadImage } from './chatCrypto'

/** Voice note in a chat: `payload` for an end-to-end encrypted one, `url` for a plain upload. */
export function VoiceNote({ payload, url }) {
  const [src, setSrc] = useState(url || null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!payload) return undefined
    let live = true
    loadImage(payload).then((u) => live && setSrc(u)).catch(() => live && setFailed(true))
    return () => { live = false }
  }, [payload])
  if (failed) return <span className="text-xs opacity-70">🎤 Voice note unavailable</span>
  if (!src) return <span className="block w-56 h-10 rounded-full bg-black/10 animate-pulse" />
  // eslint-disable-next-line jsx-a11y/media-has-caption
  return <audio controls preload="metadata" src={src} className="w-60 max-w-full h-10" onError={() => setFailed(true)} />
}

// Browsers record different formats: MP4/AAC plays everywhere (including the iPhone app),
// so it is preferred; Chrome and Firefox fall back to WebM/Ogg Opus.
const MIME_PREFS = ['audio/mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
const MAX_MS = 5 * 60 * 1000

/** Records one voice note at a time with the microphone. */
export function useVoiceRecorder() {
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const ref = useRef(null)

  const cleanup = () => {
    const r = ref.current
    if (!r) return
    clearInterval(r.timer)
    r.stream.getTracks().forEach((t) => t.stop())
    ref.current = null
    setRecording(false)
    setElapsed(0)
  }

  const stop = useCallback(() => new Promise((resolve) => {
    const r = ref.current
    if (!r) return resolve(null)
    const ms = Date.now() - r.startedAt
    r.recorder.onstop = () => {
      const blob = new Blob(r.chunks, { type: r.recorder.mimeType || r.mime || 'audio/webm' })
      cleanup()
      resolve(ms < 800 || !blob.size ? null : { blob, durationMs: ms })
    }
    r.recorder.stop()
  }), [])

  const start = useCallback(async (onMaxReached) => {
    if (ref.current) return true
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('Voice notes are not supported in this browser.')
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const mime = MIME_PREFS.find((m) => MediaRecorder.isTypeSupported?.(m))
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined)
    const r = { stream, recorder, mime, chunks: [], startedAt: Date.now(), timer: null }
    recorder.ondataavailable = (e) => { if (e.data?.size) r.chunks.push(e.data) }
    recorder.start(250)
    r.timer = setInterval(() => {
      const ms = Date.now() - r.startedAt
      setElapsed(ms)
      if (ms >= MAX_MS) onMaxReached?.()
    }, 250)
    ref.current = r
    setRecording(true)
    return true
  }, [])

  const cancel = useCallback(() => {
    const r = ref.current
    if (!r) return
    r.recorder.onstop = null
    try { r.recorder.stop() } catch { /* already stopped */ }
    cleanup()
  }, [])

  useEffect(() => () => cancel(), [cancel])

  return { recording, elapsed, start, stop, cancel }
}

export const fmtDuration = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
