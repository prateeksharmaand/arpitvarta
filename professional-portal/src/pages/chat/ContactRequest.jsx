import { useState } from 'react'
import { Contact, Phone, AtSign, Copy, X } from 'lucide-react'
import toast from 'react-hot-toast'

// Contact details are never sent as ordinary messages. The professional asks
// for them (contact_request); the client answers through a card (contact_share).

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

function Shell({ title, mine, children }) {
  return (
    <div className={`max-w-[75%] rounded-2xl border border-brand/35 p-3.5 text-sm ${mine ? 'bg-brand/10' : 'bg-surface-light'}`}>
      <p className="flex items-center gap-2 font-semibold text-text-primary">
        <Contact size={16} className="text-brand shrink-0" /> {title}
      </p>
      {children}
    </div>
  )
}

/** Picker for what to ask the client for. */
export function RequestContactDialog({ onClose, onSend }) {
  const [phone, setPhone] = useState(true)
  const [email, setEmail] = useState(true)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl bg-surface border border-border p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold">Request contact details</h3>
            <p className="text-xs text-text-secondary mt-1">The client chooses whether to share. Contact details typed in ordinary messages are still blocked.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-text-muted"><X size={18} /></button>
        </div>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={phone} onChange={(e) => setPhone(e.target.checked)} className="accent-brand" />
          <Phone size={14} className="text-brand" /> Phone number
        </label>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="accent-brand" />
          <AtSign size={14} className="text-brand" /> Email address
        </label>
        <button disabled={!phone && !email}
          onClick={() => onSend([phone && 'phone', email && 'email'].filter(Boolean))}
          className="btn-primary w-full disabled:opacity-40">Send request</button>
      </div>
    </div>
  )
}

export function ContactRequestCard({ body, answered }) {
  return (
    <Shell mine title={`You asked for their ${fieldsLabel(body.fields)}`}>
      <p className={`text-xs mt-1.5 ${answered ? 'text-success' : 'text-text-muted'}`}>
        {answered ? 'Answered' : 'Waiting for the client…'}
      </p>
    </Shell>
  )
}

function Row({ icon: Icon, value, href }) {
  return (
    <p className="flex items-center gap-2 mt-2">
      <Icon size={14} className="text-text-secondary" />
      <a href={href} className="text-brand underline break-all">{value}</a>
      <button aria-label="Copy" className="text-text-muted hover:text-text-primary"
        onClick={() => { navigator.clipboard?.writeText(value); toast.success('Copied') }}>
        <Copy size={13} />
      </button>
    </p>
  )
}

export function ContactShareCard({ body }) {
  if (body.declined) return <Shell title="Client chose not to share contact details" />
  return (
    <Shell title="Contact details shared">
      {body.phone && <Row icon={Phone} value={body.phone} href={`tel:${body.phone}`} />}
      {body.email && <Row icon={AtSign} value={body.email} href={`mailto:${body.email}`} />}
    </Shell>
  )
}
