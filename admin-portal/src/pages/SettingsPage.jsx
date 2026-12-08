import React, { useEffect, useState } from 'react';
import { Video, Smartphone } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import PageHeader from '../components/PageHeader';

// Platform-wide switches. Changes apply to the apps and website within a few seconds.
const SWITCHES = [
  {
    key: 'video_call_enabled',
    icon: Video,
    title: 'Video calling',
    on: 'Users can book and start video consultations. Professionals can set a video rate.',
    off: 'Video is hidden in the apps and website, and new video requests and bookings are refused. Chat and voice calls are not affected.',
  },
];

// Links the user app's "Join as a Professional" opens when CounselA Pro is not installed
const LINKS = [
  { key: 'pro_app_android_url', title: 'Professional app – Play Store link', placeholder: 'https://play.google.com/store/apps/details?id=com.arpitvarta.pro' },
  { key: 'pro_app_ios_url', title: 'Professional app – App Store link', placeholder: 'https://apps.apple.com/app/id…' },
];

function LinkSetting({ title, placeholder, value, disabled, onSave }) {
  const [text, setText] = useState(value || '');
  useEffect(() => { setText(value || ''); }, [value]);
  const dirty = text.trim() !== (value || '');
  return (
    <div>
      <label className="text-xs text-text-secondary mb-1 block">{title}</label>
      <div className="flex gap-2">
        <input className="input flex-1" placeholder={placeholder} value={text} onChange={e => setText(e.target.value)} />
        <button className="btn-primary" disabled={disabled || !dirty} onClick={() => onSave(text.trim())}>Save</button>
      </div>
    </div>
  );
}

function Toggle({ checked, disabled, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${checked ? 'bg-brand' : 'bg-surface-light border border-border'}`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  );
}

export default function SettingsPage() {
  const [values, setValues] = useState(null);
  const [saving, setSaving] = useState(null);

  useEffect(() => {
    api.get('/settings').then(r => setValues(r.data.data)).catch(() => setValues({}));
  }, []);

  const change = async (key, value) => {
    setSaving(key);
    try {
      const r = await api.put('/settings', { [key]: value });
      setValues(r.data.data);
      toast.success(r.data.message || 'Saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div>
      <PageHeader title="Settings" subtitle="Switch platform features on or off" />
      <div className="space-y-3 max-w-2xl">
        {SWITCHES.map(({ key, icon: Icon, title, on, off }) => {
          const checked = Boolean(values?.[key]);
          return (
            <div key={key} className="bg-card border border-border rounded-2xl p-5 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0"><Icon size={20} /></div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-text-primary font-semibold">{title}</p>
                  {values && (
                    <span className={`text-[11px] px-2 py-0.5 rounded-full ${checked ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}`}>
                      {checked ? 'On' : 'Off'}
                    </span>
                  )}
                </div>
                <p className="text-sm text-text-secondary mt-1">{checked ? on : off}</p>
              </div>
              <Toggle checked={checked} disabled={!values || saving === key} onChange={v => change(key, v)} />
            </div>
          );
        })}
        <div className="bg-card border border-border rounded-2xl p-5 flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0"><Smartphone size={20} /></div>
          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <p className="text-text-primary font-semibold">Join as a Professional</p>
              <p className="text-sm text-text-secondary mt-1">The user app opens CounselA Pro when it is installed, otherwise these store pages. Leave the App Store link empty until the iOS app is published.</p>
            </div>
            {LINKS.map(l => (
              <LinkSetting key={l.key} {...l} value={values?.[l.key]} disabled={!values || saving === l.key} onSave={v => change(l.key, v)} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
