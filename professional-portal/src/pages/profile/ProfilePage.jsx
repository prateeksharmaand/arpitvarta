import { useRef, useState } from 'react'
import { Star, Edit2, Save, X, Camera, Loader } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { authAPI } from '../../services/api'
import toast from 'react-hot-toast'
import { useFeatures } from '../../lib/features'
import { useNavigate, Link } from 'react-router-dom'
import OfficeLocationCard from './OfficeLocationCard'

export default function ProfilePage() {
  const { video_call_enabled: videoOn } = useFeatures()
  const { user, professional, fetchProfile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarPreview, setAvatarPreview] = useState(null)
  const [form, setForm] = useState({ name: user?.name || '', city: user?.city || '' })
  const fileInputRef = useRef(null)
  const navigate = useNavigate()

  async function saveProfile() {
    setLoading(true)
    try {
      await authAPI.updateProfile(form)
      await fetchProfile()
      setEditing(false)
      toast.success('Profile updated')
    } catch {
      toast.error('Update failed')
    } finally {
      setLoading(false)
    }
  }

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) { toast.error('Image must be under 5MB'); return }

    // Show local preview instantly
    setAvatarPreview(URL.createObjectURL(file))
    setAvatarUploading(true)
    try {
      await authAPI.uploadAvatar(file)
      await fetchProfile()
      toast.success('Profile photo updated!')
    } catch {
      toast.error('Upload failed')
      setAvatarPreview(null)
    } finally {
      setAvatarUploading(false)
    }
  }

  if (!professional) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <Star size={40} className="text-brand" />
        <p className="text-text-secondary">You haven't set up your professional profile yet.</p>
        <button onClick={() => navigate('/setup-profile')} className="btn-primary w-auto px-8">
          Setup Profile
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">My Profile</h2>
        {!editing
          ? <button onClick={() => setEditing(true)} className="btn-ghost flex items-center gap-2 py-2"><Edit2 size={16} /> Edit</button>
          : <div className="flex gap-2">
              <button onClick={() => setEditing(false)} className="btn-ghost flex items-center gap-2 py-2"><X size={16} /> Cancel</button>
              <button onClick={saveProfile} disabled={loading} className="btn-primary py-2 px-4 w-auto flex items-center gap-2">
                <Save size={16} />{loading ? 'Saving...' : 'Save'}
              </button>
            </div>
        }
      </div>

      {/* Avatar + Name */}
      <div className="card flex items-center gap-4">
        {/* Avatar with upload overlay */}
        <div className="relative shrink-0 group">
          <div className="w-20 h-20 rounded-full overflow-hidden bg-brand/20 flex items-center justify-center text-brand font-bold text-3xl">
            {(avatarPreview || user?.avatar_url)
              ? <img src={avatarPreview || user.avatar_url} alt="avatar" className="w-full h-full object-cover" />
              : <span>{user?.name?.[0]?.toUpperCase()}</span>
            }
          </div>
          {/* Upload overlay */}
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={avatarUploading}
            className="absolute inset-0 rounded-full bg-black/50 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
          >
            {avatarUploading
              ? <Loader size={18} className="text-white animate-spin" />
              : <><Camera size={18} className="text-white" /><span className="text-white text-xs mt-1">Change</span></>
            }
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
          {/* Small camera badge */}
          {!avatarUploading && (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="absolute bottom-0 right-0 w-6 h-6 bg-brand rounded-full flex items-center justify-center border-2 border-card"
            >
              <Camera size={12} className="text-white" />
            </button>
          )}
        </div>

        <div className="flex-1">
          {editing
            ? <input className="input-field mb-2" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
            : <h2 className="text-xl font-semibold">{user?.name}</h2>
          }
          <p className="text-text-secondary text-sm">{user?.email}</p>
          <div className="flex items-center gap-3 mt-2 flex-wrap">
            <span className={`badge ${professional.is_available ? 'badge-online' : 'badge-offline'}`}>
              {professional.is_available ? '● Online' : '● Offline'}
            </span>
            {professional.category_name && <span className="badge badge-brand">{professional.category_icon} {professional.category_name}</span>}
            {professional.is_verified && <span className="badge badge-online">✔ Verified</span>}
            {professional.status && professional.status !== 'approved' && <span className="badge badge-offline capitalize">{professional.status}</span>}
          </div>
        </div>

        <div className="hidden md:grid grid-cols-3 gap-3 shrink-0">
          <Stat label="Rating" value={`${Number(professional.rating || 0).toFixed(1)} ★`} sub={`${professional.review_count || 0} reviews`} />
          <Stat label="Consultations" value={professional.total_consultations || 0} />
          <Stat label="Experience" value={`${professional.experience_years || 0} yrs`} />
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 items-start">
      <div className="lg:col-span-2 space-y-6">

      {/* Professional Info */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Professional Details</h3>
          <Link to="/setup-profile" className="text-sm text-brand hover:text-brand-light font-medium">Edit profile</Link>
        </div>
        <div className="grid md:grid-cols-2 gap-x-10 gap-y-4">
        <Row label="Display Name" value={professional.display_name} />
        <Row label="Profession" value={professional.profession_title || '—'} />
        <Row label="Experience" value={`${professional.experience_years} years`} />
        <Row label="Qualifications" value={(professional.qualifications || []).join(', ') || '—'} />
        <Row label="License / Reg. No." value={professional.license_number || '—'} />
        <Row label="Organisation" value={professional.organization || '—'} />
        <Row label="City" value={professional.city || '—'} />
        <Row label="Rating" value={`${Number(professional.rating || 0).toFixed(1)} ★ (${professional.review_count || 0} reviews)`} />
        <Row label="Total Consultations" value={professional.total_consultations || 0} />
        </div>
        <div className="pt-4 border-t border-divider">
          <p className="text-sm text-text-secondary mb-1">Bio</p>
          <p className="text-text-primary text-sm">{professional.bio || '—'}</p>
        </div>
      </div>

      </div>

      <div className="space-y-6">
      {/* Office location for "Nearby" */}
      <OfficeLocationCard professional={professional} onSaved={fetchProfile} />

      {/* Rates */}
      <div className="card">
        <h3 className="font-semibold mb-4">Per Minute Rates</h3>
        <div className={`grid ${videoOn ? 'grid-cols-3' : 'grid-cols-2'} gap-3`}>
          <RateCard label="Chat" value={professional.per_minute_rate_chat} free={professional.free_chat} />
          <RateCard label="Call" value={professional.per_minute_rate_call} free={professional.free_calls} />
          {videoOn && <RateCard label="Video" value={professional.per_minute_rate_video} free={professional.free_calls} />}
        </div>
      </div>

      {/* Specializations */}
      {professional.specializations?.length > 0 && (
        <div className="card">
          <h3 className="font-semibold mb-3">Specializations</h3>
          <div className="flex flex-wrap gap-2">
            {professional.specializations.map(s => (
              <span key={s} className="badge badge-brand">{s}</span>
            ))}
          </div>
        </div>
      )}

      {/* Languages */}
      {professional.languages?.length > 0 && (
        <div className="card">
          <h3 className="font-semibold mb-3">Languages</h3>
          <div className="flex flex-wrap gap-2">
            {professional.languages.map(l => (
              <span key={l} className="px-3 py-1 bg-surface-light border border-border rounded-xl text-sm text-text-secondary">{l}</span>
            ))}
          </div>
        </div>
      )}
      </div>
      </div>
    </div>
  )
}

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-xl bg-surface-light px-4 py-3 text-center min-w-[110px]">
      <p className="text-lg font-bold text-text-primary">{value}</p>
      <p className="text-xs text-text-muted">{label}{sub ? ` · ${sub}` : ''}</p>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-sm text-text-secondary">{label}</span>
      <span className="text-sm font-medium text-text-primary">{value}</span>
    </div>
  )
}

function RateCard({ label, value, free }) {
  return (
    <div className="bg-surface-light border border-border rounded-xl p-3 text-center">
      <p className={`text-xl font-bold ${free ? 'text-success' : 'text-brand'}`}>{free ? 'Free' : `₹${value}`}</p>
      <p className="text-xs text-text-muted mt-1">{free ? label : `${label}/min`}</p>
    </div>
  )
}
