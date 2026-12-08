// Contact details exchanged on request: the professional asks (contact_request),
// the client answers (contact_share). Everything else in chat stays filtered.

const FIELDS = ['phone', 'email'];
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const MAX_REQUESTS_PER_CONSULTATION = 3;
const DEFAULT_CONSENT_TEXT = 'I agree that I am sharing my personal and contact details with this professional '
  + 'for professional use, including communication and financial transactions outside the CounselA platform.';

function cleanFields(fields) {
  const list = Array.isArray(fields) ? fields : [fields];
  return FIELDS.filter((f) => list.includes(f));
}

/** Returns a normalised phone number, or null when it is not one. */
function cleanPhone(v) {
  if (typeof v !== 'string') return null;
  const raw = v.trim();
  if (!/^\+?[\d\s\-().]{8,20}$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) return null;
  return (raw.startsWith('+') ? '+' : '') + digits;
}

function cleanEmail(v) {
  if (typeof v !== 'string') return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

const fieldLabel = (fields) =>
  fields.length === 2 ? 'phone number & email' : fields[0] === 'phone' ? 'phone number' : 'email';

function requestPreview(fields) {
  return `📇 Requested your ${fieldLabel(fields)}`;
}

function sharePreview(share) {
  return share.declined ? '📇 Declined to share contact details' : '📇 Shared contact details';
}

module.exports = {
  FIELDS, MAX_REQUESTS_PER_CONSULTATION, DEFAULT_CONSENT_TEXT, cleanFields, cleanPhone, cleanEmail, requestPreview, sharePreview,
};
