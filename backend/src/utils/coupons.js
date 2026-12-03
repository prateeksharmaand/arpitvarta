/**
 * Coupons: validation, benefit calculation and redemption.
 *
 * Rules (enforced here and by the database):
 *  - a coupon belongs to one place: recharge | consultation | scheduled_session
 *  - one coupon per recharge / call-chat / booking (the callers accept a single code)
 *  - each user can use a coupon once            → UNIQUE (coupon_id, user_id) on coupon_redemptions
 *  - max_uses (NULL = unlimited) is never passed → conditional UPDATE of used_count
 *  - starts_at / expires_at (NULL = never expires)
 */
const db = require('../config/database');

const CONTEXTS = ['recharge', 'consultation', 'scheduled_session'];
const CATEGORIES = ['general', 'festival', 'scheduled_session', 'new_user', 'special'];
const DISCOUNT_TYPES = ['percent', 'flat', 'free_minutes'];

class CouponError extends Error {
  constructor(message, code = 'coupon_invalid') {
    super(message);
    this.code = code;
  }
}

const normalizeCode = (code) => String(code || '').trim().toUpperCase();
const round2 = (n) => Math.round(Number(n) * 100) / 100;

const CONTEXT_LABEL = {
  recharge: 'wallet recharges',
  consultation: 'chat and call consultations',
  scheduled_session: 'advance session bookings',
};

/**
 * What the coupon gives for an amount.
 *  recharge          → { bonus }                     extra wallet credit
 *  scheduled         → { discount }                  ₹ off the price
 *  consultation      → { free_minutes } | { percent, cap } | { flat }   applied minute by minute
 */
function computeBenefit(coupon, context, amount = 0) {
  const value = parseFloat(coupon.discount_value);
  const cap = coupon.max_discount != null ? parseFloat(coupon.max_discount) : null;
  if (context === 'consultation') {
    if (coupon.discount_type === 'free_minutes') return { kind: 'free_minutes', free_minutes: Math.floor(value), summary: `First ${Math.floor(value)} min free` };
    if (coupon.discount_type === 'percent') return { kind: 'percent', percent: value, cap, summary: `${value}% off${cap ? ` (up to ₹${cap})` : ''}` };
    return { kind: 'flat', flat: value, summary: `₹${value} off` };
  }
  let off = coupon.discount_type === 'percent' ? (amount * value) / 100 : value;
  if (cap != null) off = Math.min(off, cap);
  off = round2(Math.max(0, off));
  if (context === 'recharge') return { kind: 'bonus', bonus: off, summary: `₹${off} extra credit` };
  off = Math.min(off, amount);
  return { kind: 'discount', discount: off, summary: `₹${off} off` };
}

/** Human summary of a coupon for lists and banners. */
function describe(coupon) {
  const v = parseFloat(coupon.discount_value);
  const cap = coupon.max_discount != null ? ` up to ₹${parseFloat(coupon.max_discount)}` : '';
  if (coupon.discount_type === 'free_minutes') return `First ${Math.floor(v)} min free`;
  if (coupon.applies_to === 'recharge') {
    return coupon.discount_type === 'percent' ? `${v}% extra on recharge${cap}` : `₹${v} extra on recharge`;
  }
  return coupon.discount_type === 'percent' ? `${v}% off${cap}` : `₹${v} off`;
}

/**
 * Checks a code for a user and place. Throws CouponError with a user-facing message.
 * `q` is a pg client or the pool. Returns { coupon, benefit }.
 */
async function validateCoupon({ code, userId, context, amount = 0, consultationType = null }, q = db) {
  const c = normalizeCode(code);
  if (!c) throw new CouponError('Enter a coupon code');
  if (!CONTEXTS.includes(context)) throw new CouponError('Coupons cannot be used here');
  const r = await q.query('SELECT * FROM coupons WHERE UPPER(code) = $1', [c]);
  const coupon = r.rows[0];
  if (!coupon || !coupon.is_active) throw new CouponError('This coupon code is not valid', 'coupon_not_found');
  const now = Date.now();
  if (new Date(coupon.starts_at).getTime() > now) {
    throw new CouponError(`This coupon starts on ${new Date(coupon.starts_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}`, 'coupon_not_started');
  }
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() <= now) throw new CouponError('This coupon has expired', 'coupon_expired');
  if (coupon.max_uses != null && coupon.used_count >= coupon.max_uses) throw new CouponError('This coupon has been fully used', 'coupon_exhausted');
  if (coupon.applies_to !== context) {
    throw new CouponError(`This coupon is only for ${CONTEXT_LABEL[coupon.applies_to] || coupon.applies_to}`, 'coupon_wrong_place');
  }
  if (context === 'consultation' && consultationType && Array.isArray(coupon.consultation_types) && coupon.consultation_types.length
      && !coupon.consultation_types.includes(consultationType)) {
    const label = coupon.consultation_types.map(t => (t === 'voice' ? 'call' : t)).join(' / ');
    throw new CouponError(`This coupon is only for ${label} consultations`, 'coupon_wrong_type');
  }
  const min = parseFloat(coupon.min_amount || 0);
  if (context !== 'consultation' && min > 0 && Number(amount) < min) throw new CouponError(`This coupon needs a minimum amount of ₹${min}`, 'coupon_min_amount');
  if (userId) {
    const used = await q.query('SELECT 1 FROM coupon_redemptions WHERE coupon_id = $1 AND user_id = $2', [coupon.id, userId]);
    if (used.rows.length) throw new CouponError('You have already used this coupon', 'coupon_already_used');
  }
  return { coupon, benefit: computeBenefit(coupon, context, Number(amount) || 0) };
}

/**
 * Records the use inside the caller's transaction (`client` must be in BEGIN).
 * Throws CouponError when the user already used it or the use limit was just reached;
 * the caller then rolls back (or carries on without the coupon).
 */
async function redeem(client, { couponId, userId, context, referenceId = null, discountAmount = 0 }) {
  const ins = await client.query(
    `INSERT INTO coupon_redemptions (coupon_id, user_id, context, reference_id, discount_amount)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (coupon_id, user_id) DO NOTHING RETURNING id`,
    [couponId, userId, context, referenceId ? String(referenceId) : null, round2(discountAmount)]
  );
  if (!ins.rows.length) throw new CouponError('You have already used this coupon', 'coupon_already_used');
  const upd = await client.query(
    `UPDATE coupons SET used_count = used_count + 1, updated_at = NOW()
     WHERE id = $1 AND is_active AND (max_uses IS NULL OR used_count < max_uses)
       AND starts_at <= NOW() AND (expires_at IS NULL OR expires_at > NOW())
     RETURNING id`,
    [couponId]
  );
  if (!upd.rows.length) throw new CouponError('This coupon is no longer available', 'coupon_exhausted');
  return ins.rows[0].id;
}

/** Gives a coupon back to the user (refunded booking): they can use it again. */
async function release(client, { couponId, userId }) {
  if (!couponId) return;
  const del = await client.query('DELETE FROM coupon_redemptions WHERE coupon_id = $1 AND user_id = $2 RETURNING id', [couponId, userId]);
  if (del.rows.length) await client.query('UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id = $1', [couponId]);
}

/** Final discount amount of a consultation's coupon use (for reports). */
async function setRedemptionAmount(couponId, userId, amount) {
  await db.query('UPDATE coupon_redemptions SET discount_amount = $3 WHERE coupon_id = $1 AND user_id = $2', [couponId, userId, round2(amount)]).catch(() => {});
}

/** Shape sent to apps. */
function publicCoupon(c, extra = {}) {
  return {
    id: c.id,
    code: c.code,
    title: c.title,
    description: c.description,
    category: c.category,
    festival_name: c.festival_name,
    applies_to: c.applies_to,
    consultation_types: c.consultation_types,
    discount_type: c.discount_type,
    discount_value: parseFloat(c.discount_value),
    max_discount: c.max_discount != null ? parseFloat(c.max_discount) : null,
    min_amount: parseFloat(c.min_amount || 0),
    starts_at: c.starts_at,
    expires_at: c.expires_at,
    uses_left: c.max_uses != null ? Math.max(0, c.max_uses - c.used_count) : null,
    banner_color: c.banner_color,
    summary: describe(c),
    ...extra,
  };
}

module.exports = {
  CONTEXTS, CATEGORIES, DISCOUNT_TYPES, CouponError,
  normalizeCode, computeBenefit, describe, validateCoupon, redeem, release, setRedemptionAmount, publicCoupon, round2,
};
