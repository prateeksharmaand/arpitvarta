import { useState } from 'react'
import { Contact, Phone, AtSign, X } from 'lucide-react'

// Contact details are never sent as ordinary messages. The professional may ask
// for them (contact_request); the client answers here (contact_share).

export function contactBody(content) {
  try {
    const v = typeof content === 'string' ? JSON.parse(content) : content
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

const fieldsLabel = (fields = []) =>
  fields.length >= 2 ? 'phone number & email' : fields.includes('phone') ? 'phone number' : 'email'

// Keep in step with contactConsentText in user_app/lib/widgets/contact_request.dart
export const consentText = (name) =>
  `I agree that I am sharing my personal and contact details with ${name} for professional use, ` +
  'including communication and financial transactions outside the CounselA platform.'

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
const validPhone = (v) => /^\+?[\d\s\-().]{8,20}$/.test(v.trim()) && (() => {
  const d = v.replace(/\D/g, '')
  return d.length >= 10 && d.length <= 13
})()

function Shell({ title, mine, children }) {
  return (
    <div className={`max-w-[85%] rounded-2xl border border-brand/35 p-3.5 text-sm ${mine ? 'self-end bg-brand/10' : 'self-start bg-surface-light'}`}>
      <p className="flex items-center gap-2 font-semibold text-text-primary">
        <Contact size={16} className="text-brand shrink-0" /> {title}
      </p>
      {children}
    </div>
  )
}

function ShareDialog({ professionalName, fields, user, onClose, onSubmit }) {
  const askPhone = fields.includes('phone')
  const askEmail = fields.includes('email')
  const [phone, setPhone] = useState(user?.phone || '')
  const [email, setEmail] = useState(user?.email || '')
  const [agreed, setAgreed] = useState(false)
  const [error, setError] = useState('')

  function submit(e) {
    e.preventDefault()
    const p = phone.trim()
    const m = email.trim()
    if (askPhone && p && !validPhone(p)) return setError('Enter a valid phone number')
    if (askEmail && m && !EMAIL_RE.test(m)) return setError('Enter a valid email address')
    if ((!askPhone || !p) && (!askEmail || !m)) return setError('Enter the details to share')
    if (!agreed) return setError('Please tick the box to agree before sharing')
    onSubmit({
      phone: askPhone && p ? p : undefined,
      email: askEmail && m ? m : undefined,
      consent: true,
      consent_text: consentText(professionalName),
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-surface border border-border p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-text-primary">Share contact details</h3>
            <p className="text-xs text-text-secondary mt-1">Only {professionalName} will see these. You can edit them before sharing.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-text-muted"><X size={18} /></button>
        </div>
        {askPhone && (
          <label className="block text-xs text-text-secondary">Phone number
            <input className="input-field mt-1" type="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setError('') }} />
          </label>
        )}
        {askEmail && (
          <label className="block text-xs text-text-secondary">Email address
            <input className="input-field mt-1" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} />
          </label>
        )}
        <label className="flex items-start gap-2 text-xs text-text-secondary leading-relaxed cursor-pointer">
          <input type="checkbox" className="mt-0.5 accent-brand" checked={agreed}
            onChange={(e) => { setAgreed(e.target.checked); setError('') }} />
          <span>{consentText(professionalName)}</span>
        </label>
        {error && <p className="text-xs text-error">{error}</p>}
        <button type="submit" disabled={!agreed}
          className="w-full rounded-xl bg-brand text-white py-2.5 text-sm font-semibold disabled:opacity-40">Share</button>
        <button type="button" onClick={() => onSubmit({ declined: true })}
          className="w-full py-2 text-sm text-text-secondary">Don&apos;t share</button>
      </form>
    </div>
  )
}

/** The professional's request, shown to the client with a Respond button while open. */
export function ContactRequestCard({ body, professionalName, answered, canAnswer, user, onRespond }) {
  const [open, setOpen] = useState(false)
  const fields = body.fields || []
  return (
    <Shell title={`${professionalName} is asking for your ${fieldsLabel(fields)}`}>
      <p className="text-xs text-text-secondary mt-1.5">
        Sharing is optional. Contact details typed in messages are blocked — use this instead.
      </p>
      <div className="mt-2.5">
        {answered
          ? <span className="text-xs font-semibold text-success">Answered</span>
          : canAnswer
            ? <button type="button" onClick={() => setOpen(true)} className="rounded-xl bg-brand text-white px-4 py-1.5 text-xs font-semibold">Respond</button>
            : <span className="text-xs text-text-muted">This consultation has ended</span>}
      </div>
      {open && (
        <ShareDialog
          professionalName={professionalName}
          fields={fields}
          user={user}
          onClose={() => setOpen(false)}
          onSubmit={(data) => { setOpen(false); onRespond({ rid: body.rid, ...data }) }}
        />
      )}
    </Shell>
  )
}

/** What the client shared, or that they declined. */
export function ContactShareCard({ body }) {
  if (body.declined) return <Shell mine title="You chose not to share contact details" />
  return (
    <Shell mine title="You shared your contact details">
      {body.phone && <p className="flex items-center gap-2 mt-2 text-text-primary"><Phone size={14} className="text-text-secondary" />{body.phone}</p>}
      {body.email && <p className="flex items-center gap-2 mt-1.5 text-text-primary"><AtSign size={14} className="text-text-secondary" />{body.email}</p>}
    </Shell>
  )
}
