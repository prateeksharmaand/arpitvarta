const db = require('../config/database');
const C = require('../utils/coupons');

const LIVE = `is_active AND starts_at <= NOW() AND (expires_at IS NULL OR expires_at > NOW())
              AND (max_uses IS NULL OR used_count < max_uses)`;

// ── User ─────────────────────────────────────────────────────────────────────

/** GET /api/coupons — "Get Coupons" tab: what the user can use now, plus upcoming offers. */
exports.listForUser = async (req, res) => {
  try {
    const [avail, upcoming] = await Promise.all([
      db.query(
        `SELECT c.* FROM coupons c
         WHERE ${LIVE}
           AND NOT EXISTS (SELECT 1 FROM coupon_redemptions r WHERE r.coupon_id = c.id AND r.user_id = $1)
         ORDER BY (c.category = 'festival') DESC, c.expires_at ASC NULLS LAST, c.created_at DESC`,
        [req.user.id]
      ),
      db.query(
        `SELECT * FROM coupons WHERE is_active AND starts_at > NOW() AND starts_at < NOW() + INTERVAL '60 days'
         ORDER BY starts_at ASC LIMIT 20`
      ),
    ]);
    const used = await db.query(
      `SELECT c.*, r.created_at AS used_at, r.context AS used_for FROM coupon_redemptions r JOIN coupons c ON c.id = r.coupon_id
       WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 20`,
      [req.user.id]
    );
    res.json({
      success: true,
      data: {
        available: avail.rows.map(c => C.publicCoupon(c, { status: 'available' })),
        upcoming: upcoming.rows.map(c => C.publicCoupon(c, { status: 'upcoming' })),
        used: used.rows.map(c => C.publicCoupon(c, { status: 'used', used_at: c.used_at, used_for: c.used_for })),
      },
    });
  } catch (err) {
    console.error('listForUser coupons:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** GET /api/coupons/home — banner on the home screen (signed-in users: hides coupons already used). */
exports.homeBanner = async (req, res) => {
  try {
    const params = [];
    let notUsed = '';
    if (req.user?.id) {
      params.push(req.user.id);
      notUsed = 'AND NOT EXISTS (SELECT 1 FROM coupon_redemptions r WHERE r.coupon_id = c.id AND r.user_id = $1)';
    }
    const r = await db.query(
      `SELECT c.* FROM coupons c WHERE ${LIVE} AND show_on_home ${notUsed}
       ORDER BY (c.category = 'festival') DESC, c.expires_at ASC NULLS LAST, c.created_at DESC LIMIT 10`,
      params
    );
    res.json({ success: true, data: r.rows.map(c => C.publicCoupon(c, { status: 'available' })) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** POST /api/coupons/validate {code, context, amount?, consultation_type?} — preview before paying. */
exports.validate = async (req, res) => {
  try {
    const { code, context, amount = 0, consultation_type = null } = req.body || {};
    const { coupon, benefit } = await C.validateCoupon({ code, userId: req.user.id, context, amount: Number(amount) || 0, consultationType: consultation_type });
    res.json({ success: true, data: { coupon: C.publicCoupon(coupon), benefit } });
  } catch (err) {
    if (err instanceof C.CouponError) return res.status(400).json({ success: false, code: err.code, message: err.message });
    console.error('validate coupon:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── Admin ────────────────────────────────────────────────────────────────────

/** Validates and normalises an admin coupon body. Returns [values, error]. */
function parseCoupon(b, partial = false) {
  const v = {};
  const has = (k) => b[k] !== undefined;
  if (!partial || has('code')) {
    v.code = C.normalizeCode(b.code);
    if (!/^[A-Z0-9_-]{3,40}$/.test(v.code)) return [null, 'Code: 3–40 letters, digits, - or _'];
  }
  if (!partial || has('title')) {
    v.title = String(b.title || '').trim();
    if (!v.title || v.title.length > 120) return [null, 'Title is required (max 120 characters)'];
  }
  if (has('description')) v.description = b.description ? String(b.description).slice(0, 1000) : null;
  if (!partial || has('category')) {
    v.category = b.category || 'general';
    if (!C.CATEGORIES.includes(v.category)) return [null, 'Unknown category'];
  }
  if (has('festival_name')) v.festival_name = b.festival_name ? String(b.festival_name).slice(0, 80) : null;
  if (!partial || has('applies_to')) {
    v.applies_to = b.applies_to;
    if (!C.CONTEXTS.includes(v.applies_to)) return [null, 'Choose where the coupon applies'];
  }
  if (has('consultation_types')) {
    const t = Array.isArray(b.consultation_types) ? b.consultation_types.filter(x => ['chat', 'voice', 'video'].includes(x)) : [];
    v.consultation_types = t.length && t.length < 3 ? t : null;
  }
  if (!partial || has('discount_type')) {
    v.discount_type = b.discount_type;
    if (!C.DISCOUNT_TYPES.includes(v.discount_type)) return [null, 'Choose a discount type'];
  }
  if (!partial || has('discount_value')) {
    v.discount_value = Number(b.discount_value);
    if (!Number.isFinite(v.discount_value) || v.discount_value <= 0 || v.discount_value > 100000) return [null, 'Enter a valid discount value'];
  }
  if (has('max_discount')) {
    v.max_discount = b.max_discount === null || b.max_discount === '' ? null : Number(b.max_discount);
    if (v.max_discount !== null && (!Number.isFinite(v.max_discount) || v.max_discount <= 0)) return [null, 'Max discount must be a positive amount'];
  }
  if (has('min_amount')) {
    v.min_amount = b.min_amount === null || b.min_amount === '' ? 0 : Number(b.min_amount);
    if (!Number.isFinite(v.min_amount) || v.min_amount < 0) return [null, 'Minimum amount must be 0 or more'];
  }
  if (has('max_uses')) {
    v.max_uses = b.max_uses === null || b.max_uses === '' ? null : parseInt(b.max_uses, 10);
    if (v.max_uses !== null && (!Number.isInteger(v.max_uses) || v.max_uses < 1)) return [null, 'Usage limit must be 1 or more (empty = unlimited)'];
  }
  if (has('starts_at')) {
    v.starts_at = b.starts_at ? new Date(b.starts_at) : new Date();
    if (Number.isNaN(v.starts_at.getTime())) return [null, 'Invalid start date'];
  }
  if (has('expires_at')) {
    v.expires_at = b.expires_at ? new Date(b.expires_at) : null;
    if (v.expires_at && Number.isNaN(v.expires_at.getTime())) return [null, 'Invalid expiry date'];
  }
  if (has('is_active')) v.is_active = !!b.is_active;
  if (has('show_on_home')) v.show_on_home = !!b.show_on_home;
  if (has('banner_color')) v.banner_color = b.banner_color && /^#[0-9a-fA-F]{6}$/.test(b.banner_color) ? b.banner_color : null;
  return [v, null];
}

function crossCheck(c) {
  if (c.discount_type === 'free_minutes' && c.applies_to !== 'consultation') return 'Free minutes only work for chat/call consultations';
  if (c.discount_type === 'percent' && Number(c.discount_value) > 100) return 'Percent cannot be more than 100';
  if (c.expires_at && c.starts_at && new Date(c.expires_at) <= new Date(c.starts_at)) return 'Expiry must be after the start';
  return null;
}

const ADMIN_SELECT = `SELECT c.*,
  CASE WHEN NOT c.is_active THEN 'inactive'
       WHEN c.starts_at > NOW() THEN 'upcoming'
       WHEN c.expires_at IS NOT NULL AND c.expires_at <= NOW() THEN 'expired'
       WHEN c.max_uses IS NOT NULL AND c.used_count >= c.max_uses THEN 'exhausted'
       ELSE 'live' END AS state
  FROM coupons c`;

exports.adminList = async (req, res) => {
  try {
    const { state, category, applies_to, q } = req.query;
    const where = [];
    const params = [];
    if (category) { params.push(category); where.push(`category = $${params.length}`); }
    if (applies_to) { params.push(applies_to); where.push(`applies_to = $${params.length}`); }
    if (q) { params.push(`%${q}%`); where.push(`(code ILIKE $${params.length} OR title ILIKE $${params.length} OR festival_name ILIKE $${params.length})`); }
    let sql = `SELECT * FROM (${ADMIN_SELECT}) x ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
    if (state) { params.push(state); sql += `${where.length ? ' AND' : ' WHERE'} state = $${params.length}`; }
    sql += ' ORDER BY created_at DESC';
    const r = await db.query(sql, params);
    res.json({ success: true, data: r.rows.map(c => ({ ...c, summary: C.describe(c) })) });
  } catch (err) {
    console.error('adminList coupons:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminCreate = async (req, res) => {
  try {
    const [v, error] = parseCoupon(req.body || {});
    if (error) return res.status(400).json({ success: false, message: error });
    v.starts_at = v.starts_at || new Date();
    const cross = crossCheck(v);
    if (cross) return res.status(400).json({ success: false, message: cross });
    const cols = Object.keys(v);
    const r = await db.query(
      `INSERT INTO coupons (${cols.join(', ')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}, $${cols.length + 1}) RETURNING *`,
      [...cols.map(k => v[k]), req.admin?.email || req.admin?.id || null]
    );
    res.status(201).json({ success: true, data: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ success: false, message: 'A coupon with this code already exists' });
    if (err.code === '23514') return res.status(400).json({ success: false, message: 'These coupon settings do not fit together' });
    console.error('adminCreate coupon:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminUpdate = async (req, res) => {
  try {
    const [v, error] = parseCoupon(req.body || {}, true);
    if (error) return res.status(400).json({ success: false, message: error });
    const cur = await db.query('SELECT * FROM coupons WHERE id = $1', [req.params.id]);
    if (!cur.rows.length) return res.status(404).json({ success: false, message: 'Coupon not found' });
    const cross = crossCheck({ ...cur.rows[0], ...v });
    if (cross) return res.status(400).json({ success: false, message: cross });
    const cols = Object.keys(v);
    if (!cols.length) return res.json({ success: true, data: cur.rows[0] });
    const r = await db.query(
      `UPDATE coupons SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_at = NOW() WHERE id = $${cols.length + 1} RETURNING *`,
      [...cols.map(k => v[k]), req.params.id]
    );
    res.json({ success: true, data: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ success: false, message: 'A coupon with this code already exists' });
    if (err.code === '23514') return res.status(400).json({ success: false, message: 'These coupon settings do not fit together' });
    console.error('adminUpdate coupon:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminDelete = async (req, res) => {
  try {
    // A coupon that was used is kept for the records and only switched off
    const used = await db.query('SELECT 1 FROM coupon_redemptions WHERE coupon_id = $1 LIMIT 1', [req.params.id]);
    if (used.rows.length) {
      await db.query('UPDATE coupons SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [req.params.id]);
      return res.json({ success: true, deactivated: true, message: 'This coupon was already used, so it was switched off instead of deleted' });
    }
    const r = await db.query('DELETE FROM coupons WHERE id = $1 RETURNING id', [req.params.id]);
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Coupon not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminRedemptions = async (req, res) => {
  try {
    const r = await db.query(
      `SELECT r.*, u.name AS user_name, u.email AS user_email, u.phone AS user_phone
       FROM coupon_redemptions r JOIN users u ON u.id = r.user_id
       WHERE r.coupon_id = $1 ORDER BY r.created_at DESC LIMIT 500`,
      [req.params.id]
    );
    res.json({ success: true, data: r.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
