import { useState } from 'react'
import { Info, Wallet, Lock, ShieldCheck } from 'lucide-react'
import AnonymousButton from './AnonymousButton'

// Asked on the chat page before a new chat is requested. The statement the user
// agrees to is sent with the request and stored on the consultation.
// Keep in step with user_app/lib/widgets/chat_consent_sheet.dart.

export const chatConsentText = (name) =>
  `I agree to consult ${name} by chat on CounselA. I understand that their advice is based only on ` +
  'what I share, does not replace an in-person consultation or emergency care, and that I will be charged as ' +
  `shown until I end the chat. I consent to sharing the information I give in this chat with ${name}.`

const POINTS = [
  [Info, "Advice is based only on what you share here and doesn't replace an in-person visit or examination."],
  [Wallet, 'Charges apply as shown, and you can end the chat at any time.'],
  [Lock, 'Never share passwords, OTPs or card details in the chat.'],
]

export default function ChatConsent({ professionalName, onAgree, onCancel }) {
  const [agreed, setAgreed] = useState(false)
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-surface border border-border p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div>
          <h3 className="font-bold text-text-primary flex items-center gap-2"><ShieldCheck size={18} className="text-brand" /> Before you start</h3>
          <p className="text-xs text-text-secondary mt-1">Please read and agree to continue your chat with {professionalName}.</p>
        </div>
        <ul className="space-y-2.5">
          {POINTS.map(([Icon, text]) => (
            <li key={text} className="flex gap-2.5 text-sm text-text-primary leading-snug">
              <Icon size={16} className="text-brand shrink-0 mt-0.5" /> <span>{text}</span>
            </li>
          ))}
        </ul>
        {/* Before the request goes out, so the professional never sees the name */}
        <AnonymousButton professionalName={professionalName} />
        <label className="flex items-start gap-2 text-xs text-text-secondary leading-relaxed cursor-pointer">
          <input type="checkbox" className="mt-0.5 accent-brand" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>{chatConsentText(professionalName)}</span>
        </label>
        <button type="button" disabled={!agreed} onClick={() => onAgree(chatConsentText(professionalName))}
          className="w-full rounded-xl bg-brand text-white py-2.5 text-sm font-semibold disabled:opacity-40">
          Agree &amp; start chat
        </button>
        <button type="button" onClick={onCancel} className="w-full py-2 text-sm text-text-secondary">Cancel</button>
      </div>
    </div>
  )
}
