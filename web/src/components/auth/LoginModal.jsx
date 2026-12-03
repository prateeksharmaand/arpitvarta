import { useEffect, useState } from 'react'
import { Loader2, User, BriefcaseBusiness } from 'lucide-react'
import Modal from '../ui/Modal'
import { useAuth } from '../../context/AuthContext'
import { ApiError, API_URL } from '../../lib/api'

const emptyForm = { name: '', email: '', password: '' }

// The professional portal is served from this same domain and keeps its session
// under these keys, so a successful login here carries straight over to it.
const PORTAL_URL = '/professional-portal/'

async function professionalLogin(email, password) {
  let res
  try {
    res = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, login_as: 'professional' }),
    })
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body?.data?.token) throw new Error(body?.message || 'Login failed. Please try again.')
  localStorage.setItem('token', body.data.token)
  localStorage.setItem('user', JSON.stringify(body.data.user))
  window.location.href = `${PORTAL_URL}dashboard`
}

const ROLES = [
  { key: 'user', label: 'User', icon: User },
  { key: 'professional', label: 'Professional', icon: BriefcaseBusiness },
]

export default function LoginModal({ open, onClose, onSuccess, message, initialRole = 'user' }) {
  const { login, register } = useAuth()
  const [role, setRole] = useState(initialRole)
  // Opened again with a different starting tab (e.g. from a professional link)
  useEffect(() => { if (open) setRole(initialRole) }, [open, initialRole])
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  function handleClose() {
    setForm(emptyForm)
    setError('')
    setMode('login')
    setRole('user')
    onClose()
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (role === 'professional') {
        await professionalLogin(form.email.trim(), form.password)
        return // the page is moving to the professional portal
      }
      if (mode === 'login') {
        await login(form.email.trim(), form.password)
      } else {
        await register({ email: form.email.trim(), password: form.password, name: form.name.trim() })
      }
      setForm(emptyForm)
      onSuccess?.()
    } catch (err) {
      setError(err instanceof ApiError || role === 'professional' ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal open={open} onClose={handleClose} title={role === 'professional' ? 'Professional Log In' : mode === 'login' ? 'Log In' : 'Create Account'}>
      <div role="tablist" aria-label="Log in as" className="grid grid-cols-2 gap-1 p-1 mb-5 rounded-xl bg-surface-light border border-border">
        {ROLES.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={role === key}
            onClick={() => { setRole(key); setMode('login'); setError('') }}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
              role === key ? 'bg-brand text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>

      {role === 'professional' && (
        <p className="text-sm text-text-secondary mb-4">
          Log in with your professional account to manage consultations, go live and see your earnings.
        </p>
      )}
      {message && role === 'user' && (
        <p className="text-sm text-text-secondary mb-4 bg-surface-light rounded-xl px-3 py-2.5">{message}</p>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {role === 'user' && mode === 'register' && (
          <div>
            <label htmlFor="auth-name" className="block text-sm font-medium mb-1.5">Full Name</label>
            <input
              id="auth-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Enter your full name"
              className="input-field"
              required
            />
          </div>
        )}
        <div>
          <label htmlFor="auth-email" className="block text-sm font-medium mb-1.5">Email</label>
          <input
            id="auth-email"
            type="email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            placeholder="you@example.com"
            className="input-field"
            required
          />
        </div>
        <div>
          <label htmlFor="auth-password" className="block text-sm font-medium mb-1.5">Password</label>
          <input
            id="auth-password"
            type="password"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            placeholder="At least 6 characters"
            className="input-field"
            minLength={6}
            required
          />
        </div>

        {error && <p className="text-sm text-error">{error}</p>}

        <button type="submit" className="btn-primary w-full inline-flex items-center justify-center gap-2" disabled={loading}>
          {loading && <Loader2 size={16} className="animate-spin" />}
          {loading ? 'Please wait…' : role === 'professional' ? 'Log In as Professional' : mode === 'login' ? 'Log In' : 'Create Account'}
        </button>
      </form>

      <p className="text-sm text-text-secondary text-center mt-4">
        {role === 'professional' ? (
          <>
            New professional?{' '}
            <a href={PORTAL_URL} className="text-brand font-semibold hover:underline">
              Join CounselA
            </a>
          </>
        ) : mode === 'login' ? (
          <>
            New here?{' '}
            <button type="button" onClick={() => setMode('register')} className="text-brand font-semibold hover:underline">
              Create an account
            </button>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <button type="button" onClick={() => setMode('login')} className="text-brand font-semibold hover:underline">
              Log in
            </button>
          </>
        )}
      </p>
    </Modal>
  )
}
