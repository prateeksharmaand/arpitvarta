// Onboarding slides shown in the apps before sign-in, managed from the admin panel.
const db = require('../config/database');

const APPS = ['user', 'professional'];
const cleanList = (v, max) => (Array.isArray(v) ? v : String(v || '').split(/[\n,]/))
  .map(s => String(s).trim()).filter(Boolean).slice(0, max);

function validate(b, partial) {
  const out = {};
  if (!partial || b.app !== undefined) {
    if (!APPS.includes(b.app)) return { error: 'App must be "user" or "professional"' };
    out.app = b.app;
  }
  if (!partial || b.title !== undefined) {
    const t = String(b.title || '').trim();
    if (t.length < 2 || t.length > 120) return { error: 'Title must be 2–120 characters' };
    out.title = t;
  }
  if (b.subtitle !== undefined) {
    const s = String(b.subtitle || '').trim();
    if (s.length > 400) return { error: 'Subtitle must be at most 400 characters' };
    out.subtitle = s;
  }
  if (b.icon !== undefined) out.icon = String(b.icon || '💼').trim().slice(0, 16) || '💼';
  if (b.image_url !== undefined) {
    const u = String(b.image_url || '').trim();
    if (u && !/^https?:\/\/\S+$/.test(u) && !u.startsWith('/uploads/')) return { error: 'Image must be a web link (https://…)' };
    out.image_url = u || null;
  }
  if (b.pills !== undefined) out.pills = cleanList(b.pills, 4);
  if (b.symbols !== undefined) out.symbols = cleanList(b.symbols, 16);
  if (b.sort_order !== undefined) out.sort_order = parseInt(b.sort_order, 10) || 0;
  if (b.is_active !== undefined) out.is_active = Boolean(b.is_active);
  return { data: out };
}

// GET /api/onboarding?app=user — active slides, in order (no sign-in needed)
exports.listPublic = async (req, res) => {
  const app = APPS.includes(req.query.app) ? req.query.app : 'user';
  try {
    const r = await db.query(
      `SELECT id, icon, image_url, title, subtitle, pills, symbols, sort_order
       FROM onboarding_slides WHERE app = $1 AND is_active ORDER BY sort_order, id`, [app]);
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: r.rows });
  } catch (err) {
    console.error('onboarding listPublic', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// GET /api/admin/onboarding-slides?app=user
exports.adminList = async (req, res) => {
  try {
    const params = [];
    let where = '';
    if (APPS.includes(req.query.app)) { params.push(req.query.app); where = 'WHERE app = $1'; }
    const r = await db.query(`SELECT * FROM onboarding_slides ${where} ORDER BY app, sort_order, id`, params);
    res.json({ success: true, data: r.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminCreate = async (req, res) => {
  const { error, data } = validate(req.body || {}, false);
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const cols = Object.keys(data);
    const r = await db.query(
      `INSERT INTO onboarding_slides (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      cols.map(c => data[c]));
    res.status(201).json({ success: true, data: r.rows[0] });
  } catch (err) {
    console.error('onboarding create', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminUpdate = async (req, res) => {
  const { error, data } = validate(req.body || {}, true);
  if (error) return res.status(400).json({ success: false, message: error });
  const cols = Object.keys(data);
  if (!cols.length) return res.status(400).json({ success: false, message: 'Nothing to update' });
  try {
    const r = await db.query(
      `UPDATE onboarding_slides SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = NOW()
       WHERE id = $${cols.length + 1} RETURNING *`,
      [...cols.map(c => data[c]), req.params.id]);
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Slide not found' });
    res.json({ success: true, data: r.rows[0] });
  } catch (err) {
    console.error('onboarding update', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminDelete = async (req, res) => {
  try {
    const r = await db.query('DELETE FROM onboarding_slides WHERE id = $1 RETURNING id', [req.params.id]);
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Slide not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
