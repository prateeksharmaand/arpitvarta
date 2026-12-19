const db = require('../config/database');
const { detectContactInfo, blockedMessageText } = require('../utils/contactFilter');
const { recordEnd } = require('../utils/consultationEnd');
const { clientNameSql, clientAvatarSql } = require('../utils/anonymity');

const PUBLIC_FILTER = `(a.is_banned = FALSE OR a.is_banned IS NULL) AND a.status = 'approved'`;

// ── Location ("Nearby") ─────────────────────────────────────────────────────
const num = (v) => (v === undefined || v === null || v === '' ? NaN : Number(v));
/** Valid {lat, lng} from a query/body, or null. */
function readPoint(src) {
  const lat = num(src?.lat ?? src?.latitude);
  const lng = num(src?.lng ?? src?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
/** Great-circle distance in km from the given point to a professional's office (SQL). */
const distanceSql = (latParam, lngParam) => `(6371 * acos(LEAST(1, GREATEST(-1,
  cos(radians(${latParam})) * cos(radians(a.latitude)) * cos(radians(a.longitude) - radians(${lngParam}))
  + sin(radians(${latParam})) * sin(radians(a.latitude))))))`;
/** Users see the distance and the address, never the exact coordinates. */
function publicLocation(row) {
  const { latitude, longitude, ...rest } = row;
  rest.has_location = latitude !== null && latitude !== undefined;
  if (rest.distance_km !== undefined && rest.distance_km !== null) rest.distance_km = Math.round(Number(rest.distance_km) * 10) / 10;
  return rest;
}

exports.listProfessionals = async (req, res) => {
  try {
    const { category, specialization, language, city, locality, q, sort = 'rating', online_only, page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;

    const where = [PUBLIC_FILTER];
    const params = [];
    const add = (v) => { params.push(v); return `$${params.length}`; };

    if (online_only === 'true') where.push('a.is_online = true');
    if (category) {
      // Accept a category slug or numeric id
      if (/^\d+$/.test(String(category))) where.push(`a.category_id = ${add(parseInt(category, 10))}`);
      else where.push(`c.slug = ${add(category)}`);
    }
    if (req.query.categories) {
      const ids = String(req.query.categories).split(',').map(v => parseInt(v, 10)).filter(n => n > 0).slice(0, 20);
      if (ids.length) where.push(`a.category_id = ANY(${add(ids)}::int[])`);
    }
    if (specialization) where.push(`${add(specialization)} = ANY(a.specializations)`);
    if (language) where.push(`${add(language)} = ANY(a.languages)`);
    if (city) where.push(`a.city ILIKE ${add(`%${city}%`)}`);
    if (locality) where.push(`a.locality ILIKE ${add(`%${locality}%`)}`);

    // Nearby: ?lat=&lng= gives each professional's distance; nearby=true keeps those
    // within radius_km (default 25, max 200); sort=distance puts the closest first.
    const point = readPoint(req.query);
    let distanceSelect = '';
    let dist = null;
    if (point) {
      dist = distanceSql(add(point.lat), add(point.lng));
      distanceSelect = `, CASE WHEN a.latitude IS NOT NULL THEN ${dist} END AS distance_km`;
      if (req.query.nearby === 'true') {
        const radius = Math.min(Math.max(num(req.query.radius_km) || 25, 1), 200);
        where.push(`a.latitude IS NOT NULL AND ${dist} <= ${add(radius)}`);
      }
    } else if (req.query.nearby === 'true') {
      where.push('a.latitude IS NOT NULL'); // a city/locality was chosen instead of a position
    }
    if (q) {
      const term = add(`%${q}%`);
      where.push(`(a.display_name ILIKE ${term} OR a.profession_title ILIKE ${term} OR a.bio ILIKE ${term}
                   OR c.name ILIKE ${term} OR array_to_string(a.specializations, ' ') ILIKE ${term})`);
    }

    const whereSql = where.join(' AND ');
    const sortMap = { distance: dist ? `${dist} ASC NULLS LAST, a.rating DESC` : 'a.is_online DESC, a.rating DESC', rating: 'a.is_online DESC, a.rating DESC', experience: 'a.experience_years DESC', price_low: 'a.per_minute_rate_chat ASC', price_high: 'a.per_minute_rate_chat DESC', popular: 'a.total_consultations DESC' };

    const result = await db.query(`
      SELECT a.*, u.name, u.email,
             c.slug AS category_slug, c.name AS category_name, c.icon AS category_icon,
             (SELECT COUNT(*) FROM professional_reviews ar WHERE ar.professional_id = a.id) AS review_count_live
             ${distanceSelect}
      FROM professionals a
      JOIN users u ON a.user_id = u.id
      LEFT JOIN categories c ON c.id = a.category_id
      WHERE ${whereSql}
      ORDER BY ${sortMap[sort] || sortMap.rating}
      LIMIT ${add(limit)} OFFSET ${add(offset)}
    `, params);

    const countResult = await db.query(`
      SELECT COUNT(*) FROM professionals a LEFT JOIN categories c ON c.id = a.category_id WHERE ${whereSql}
    `, params.slice(0, -2));
    res.json({ success: true, data: result.rows.map(publicLocation), total: parseInt(countResult.rows[0].count), page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getProfessional = async (req, res) => {
  try {
    const point = readPoint(req.query);
    const extra = point ? [point.lat, point.lng] : [];
    const result = await db.query(`
      SELECT a.*, u.name, u.email, u.avatar_url AS user_avatar_url,
             ${point ? `CASE WHEN a.latitude IS NOT NULL THEN ${distanceSql('$2', '$3')} END AS distance_km,` : ''}
             c.slug AS category_slug, c.name AS category_name, c.icon AS category_icon,
             COALESCE(json_agg(DISTINCT ar.*) FILTER (WHERE ar.id IS NOT NULL), '[]') AS reviews
      FROM professionals a
      JOIN users u ON a.user_id = u.id
      LEFT JOIN categories c ON c.id = a.category_id
      LEFT JOIN professional_reviews ar ON ar.professional_id = a.id
      WHERE a.id = $1
      GROUP BY a.id, u.name, u.email, u.avatar_url, c.slug, c.name, c.icon
    `, [req.params.id, ...extra]);

    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Professional not found' });
    const pro = result.rows[0];
    delete pro.license_number; // shown only as "verified" publicly
    delete pro.documents;
    res.json({ success: true, data: publicLocation(pro) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getProfessionalReviews = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT ar.*, (CASE WHEN ar.is_anonymous THEN 'Anonymous' ELSE ${clientNameSql('u')} END) as user_name,
             (ar.is_anonymous OR u.anonymous_mode) AS is_anonymous
      FROM professional_reviews ar
      JOIN users u ON ar.user_id = u.id
      WHERE ar.professional_id = $1
      ORDER BY ar.created_at DESC LIMIT 50
    `, [req.params.id]);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.submitReview = async (req, res) => {
  try {
    const { review_text, consultation_id, is_anonymous } = req.body;
    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be a whole number from 1 to 5' });
    }
    if (review_text != null && String(review_text).length > 2000) {
      return res.status(400).json({ success: false, message: 'Review is too long (max 2000 characters)' });
    }
    // Reviews are public: no phone numbers / email addresses
    if (review_text) {
      const contact = detectContactInfo(String(review_text));
      if (contact.blocked) return res.status(400).json({ success: false, code: 'contact_sharing', message: blockedMessageText(contact.detected) });
    }
    // Only someone who actually consulted this professional can review that session
    if (!consultation_id) return res.status(400).json({ success: false, message: 'consultation_id is required' });
    const own = await db.query(
      `SELECT 1 FROM consultations WHERE id = $1 AND user_id = $2 AND professional_id = $3 AND status = 'completed'`,
      [consultation_id, req.user.id, req.params.id]
    ).catch(() => ({ rows: [] }));
    if (!own.rows.length) {
      return res.status(403).json({ success: false, message: 'You can only review a completed consultation with this professional' });
    }

    await db.query(`
      INSERT INTO professional_reviews (professional_id, user_id, consultation_id, rating, review_text, is_anonymous)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (professional_id, user_id, consultation_id) DO UPDATE
      SET rating = $4, review_text = $5
    `, [req.params.id, req.user.id, consultation_id, rating, review_text, is_anonymous || false]);

    // Update professional aggregate rating
    await db.query(`
      UPDATE professionals SET
        rating = (SELECT AVG(rating) FROM professional_reviews WHERE professional_id = $1),
        review_count = (SELECT COUNT(*) FROM professional_reviews WHERE professional_id = $1)
      WHERE id = $1
    `, [req.params.id]);

    res.json({ success: true, message: 'Review submitted' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getConsultationHistory = async (req, res) => {
  try {
    const proResult = await db.query('SELECT id FROM professionals WHERE user_id = $1', [req.user.id]);
    if (!proResult.rows.length) return res.status(403).json({ success: false, message: 'Not a professional' });
    const result = await db.query(
      `SELECT c.*, ${clientNameSql('u')} as user_name, ${clientAvatarSql('u')} as user_avatar_url FROM consultations c
       JOIN users u ON c.user_id = u.id
       WHERE c.professional_id = $1
       ORDER BY c.created_at DESC LIMIT 50`,
      [proResult.rows[0].id]
    );
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getConsultationMessages = async (req, res) => {
  try {
    // Ownership check — without this, any authenticated user could read any
    // consultation's messages by ID (this endpoint has no other access
    // control). A caller must be either the consultation's user or the
    // professional it belongs to.
    const consultation = await db.query(
      `SELECT c.user_id, a.user_id AS professional_user_id
       FROM consultations c
       JOIN professionals a ON a.id = c.professional_id
       WHERE c.id = $1`,
      [req.params.id]
    );

    if (!consultation.rows.length) {
      return res.status(404).json({ success: false, message: 'Consultation not found' });
    }

    const { user_id, professional_user_id } = consultation.rows[0];
    if (req.user.id !== user_id && req.user.id !== professional_user_id) {
      return res.status(403).json({ success: false, message: 'Not authorized to view this consultation' });
    }

    const result = await db.query(
      `SELECT * FROM consultation_messages WHERE consultation_id = $1 ORDER BY created_at ASC`,
      [req.params.id]
    );
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

const PROFILE_FIELDS = ['display_name', 'profession_title', 'bio', 'experience_years', 'qualifications', 'license_number',
  'organization', 'city', 'office_address', 'locality', 'latitude', 'longitude', 'languages', 'specializations', 'expertise_areas', 'category_id',
  'per_minute_rate_chat', 'per_minute_rate_call', 'per_minute_rate_video', 'free_chat', 'free_calls'];
const BOOL_FIELDS = new Set(['free_chat', 'free_calls']);

// Per-minute rates: positive rupees, capped to catch typos (e.g. 100000)
const MAX_RATE = 10000;
const badRate = (v) => v !== undefined && v !== null && v !== '' && !(Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= MAX_RATE);

exports.registerAsProfessional = async (req, res) => {
  try {
    const b = req.body;
    if (!b.display_name) return res.status(400).json({ success: false, message: 'display_name is required' });

    const existing = await db.query('SELECT id FROM professionals WHERE user_id = $1', [req.user.id]);
    if (existing.rows.length) return res.status(409).json({ success: false, message: 'Already registered as professional' });

    // Same rules as the app's setup form
    const bad = (message) => res.status(400).json({ success: false, message });
    if (String(b.display_name).trim().length < 2) return bad('Display name is required');
    if (!b.bio || !String(b.bio).trim()) return bad('Bio is required');
    if (!Array.isArray(b.languages) || !b.languages.length) return bad('Please select at least one language');
    if (b.experience_years != null && b.experience_years !== '') {
      const y = Number(b.experience_years);
      if (!Number.isInteger(y) || y < 0 || y > 80) return bad('Experience must be between 0 and 80 years');
    }
    if ([b.per_minute_rate_chat, b.per_minute_rate_call, b.per_minute_rate_video].some(badRate)) {
      return bad(`Rates must be numbers between ₹1 and ₹${MAX_RATE} per minute`);
    }
    // Optional office pin for "Nearby": both coordinates or neither
    const hasPin = b.latitude != null || b.longitude != null;
    const pin = hasPin ? readPoint(b) : null;
    if (hasPin && !pin) return bad('Invalid office location. Drop the pin on the map again.');
    const clip = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

    const result = await db.query(`
      INSERT INTO professionals (user_id, display_name, profession_title, bio, experience_years, qualifications,
        license_number, organization, city, languages, specializations, expertise_areas, category_id,
        per_minute_rate_chat, per_minute_rate_call, per_minute_rate_video,
        office_address, locality, latitude, longitude, free_chat, free_calls)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING *
    `, [req.user.id, b.display_name, b.profession_title || null, b.bio || null, parseInt(b.experience_years) || 0,
        b.qualifications || [], b.license_number || null, b.organization || null, clip(b.city, 120),
        b.languages || ['English'], b.specializations || [], b.expertise_areas || [],
        b.category_id ? parseInt(b.category_id) : null,
        b.per_minute_rate_chat || 10, b.per_minute_rate_call || 15, b.per_minute_rate_video || 20,
        clip(b.office_address, 300), clip(b.locality, 120), pin?.lat ?? null, pin?.lng ?? null,
        // Free by default for now; a professional can switch it off at sign-up or later
        b.free_chat !== false, b.free_calls !== false]);

    // Mark user role as professional so login enforcement works
    await db.query(`UPDATE users SET role = 'professional' WHERE id = $1`, [req.user.id]);

    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error('registerAsProfessional', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getMyProfile = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT a.*, c.slug AS category_slug, c.name AS category_name, c.icon AS category_icon
      FROM professionals a LEFT JOIN categories c ON c.id = a.category_id
      WHERE a.user_id = $1`, [req.user.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Not a professional' });
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Professionals edit their own public profile. Rates are capped by admin
// via PUT /admin/professionals/:id/rates, so they are editable here too.
exports.updateMyProfile = async (req, res) => {
  try {
    if (['per_minute_rate_chat', 'per_minute_rate_call', 'per_minute_rate_video'].some((k) => badRate(req.body[k]))) {
      return res.status(400).json({ success: false, message: `Rates must be numbers between ₹1 and ₹${MAX_RATE} per minute` });
    }
    // Office location: both coordinates or neither (null clears it)
    const hasLat = req.body.latitude !== undefined;
    const hasLng = req.body.longitude !== undefined;
    if (hasLat || hasLng) {
      const clearing = req.body.latitude === null && req.body.longitude === null;
      if (!clearing && (!hasLat || !hasLng || !readPoint(req.body))) {
        return res.status(400).json({ success: false, message: 'Office location is not valid. Please set it again.' });
      }
      if (!clearing) { req.body.latitude = Number(req.body.latitude); req.body.longitude = Number(req.body.longitude); }
    }
    for (const f of ['office_address', 'locality', 'city']) {
      if (typeof req.body[f] === 'string') req.body[f] = req.body[f].trim().slice(0, f === 'office_address' ? 300 : 120) || null;
    }
    const sets = [];
    const params = [];
    for (const f of PROFILE_FIELDS) {
      if (req.body[f] === undefined) continue;
      let v = req.body[f];
      if (f === 'experience_years' || f === 'category_id') v = v === null || v === '' ? null : parseInt(v, 10);
      if (BOOL_FIELDS.has(f)) v = v === true || v === 'true';
      params.push(v);
      sets.push(`${f} = $${params.length}`);
    }
    if (!sets.length) return res.status(400).json({ success: false, message: 'Nothing to update' });
    params.push(req.user.id);
    const result = await db.query(
      `UPDATE professionals SET ${sets.join(', ')}, updated_at = NOW() WHERE user_id = $${params.length} RETURNING *`,
      params
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Not a professional' });
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error('updateMyProfile', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// PATCH /professionals/availability
// Body (all optional): { is_available, is_chat_available, is_call_available, is_video_available }
//  - is_available is the master Online/Offline switch
//  - the per-channel flags decide which of chat / voice call / video call users can start
exports.updateAvailability = async (req, res) => {
  try {
    const pro = await db.query(
      `SELECT a.id, a.status, a.is_banned, u.hold_until FROM professionals a JOIN users u ON u.id = a.user_id WHERE a.user_id = $1`,
      [req.user.id]
    );
    if (!pro.rows.length) return res.status(403).json({ success: false, message: 'Not a professional' });
    const a = pro.rows[0];
    if (a.status !== 'approved') {
      return res.status(403).json({ success: false, message: 'Your account is pending approval' });
    }
    const onHold = a.hold_until && new Date(a.hold_until).getTime() > Date.now();
    if (req.body.is_available === true && (a.is_banned || onHold)) {
      return res.status(403).json({
        success: false,
        code: onHold ? 'ACCOUNT_ON_HOLD' : 'ACCOUNT_BANNED',
        message: onHold ? 'Your account is on hold. You cannot go online until the hold ends.' : 'Your account has been banned.',
      });
    }

    const sets = [];
    const params = [];
    for (const k of ['is_available', 'is_chat_available', 'is_call_available', 'is_video_available']) {
      if (typeof req.body[k] === 'boolean') { params.push(req.body[k]); sets.push(`${k} = $${params.length}`); }
    }
    if (!sets.length) return res.status(400).json({ success: false, message: 'Nothing to update' });

    // Online = the master switch is on AND the professional app is actually connected
    const connected = req.io?.isProfessionalConnected ? req.io.isProfessionalConnected(a.id) : true;
    params.push(connected);
    sets.push(`is_online = (COALESCE(${typeof req.body.is_available === 'boolean' ? '$1' : 'is_available'}, FALSE) AND $${params.length})`);
    params.push(a.id);
    const updated = await db.query(
      `UPDATE professionals SET ${sets.join(', ')} WHERE id = $${params.length}
       RETURNING id, is_online, is_available, is_chat_available, is_call_available, is_video_available`,
      params
    );
    if (req.io?.broadcastProfessionalStatus) await req.io.broadcastProfessionalStatus(a.id);
    res.json({ success: true, message: 'Availability updated', data: updated.rows[0] });
  } catch (err) {
    console.error('updateAvailability error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Blocking users ───────────────────────────────────────────────────────────

async function myProfessionalId(userId) {
  const r = await db.query('SELECT id FROM professionals WHERE user_id = $1', [userId]);
  return r.rows[0]?.id || null;
}

// GET /professionals/me/blocked-users
exports.listBlockedUsers = async (req, res) => {
  try {
    const proId = await myProfessionalId(req.user.id);
    if (!proId) return res.status(403).json({ success: false, message: 'Not a professional' });
    const r = await db.query(
      `SELECT b.user_id, b.reason, b.created_at, ${clientNameSql('u')} AS user_name, ${clientAvatarSql('u')} AS user_avatar
       FROM professional_blocked_users b JOIN users u ON u.id = b.user_id
       WHERE b.professional_id = $1 ORDER BY b.created_at DESC`,
      [proId]
    );
    res.json({ success: true, data: r.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// POST /professionals/me/blocked-users/:userId  { reason? }
exports.blockUser = async (req, res) => {
  try {
    const proId = await myProfessionalId(req.user.id);
    if (!proId) return res.status(403).json({ success: false, message: 'Not a professional' });
    const { userId } = req.params;
    if (userId === req.user.id) return res.status(400).json({ success: false, message: 'You cannot block yourself' });
    const u = await db.query('SELECT id FROM users WHERE id = $1', [userId]);
    if (!u.rows.length) return res.status(404).json({ success: false, message: 'User not found' });

    await db.query(
      `INSERT INTO professional_blocked_users (professional_id, user_id, reason) VALUES ($1, $2, $3)
       ON CONFLICT (professional_id, user_id) DO UPDATE SET reason = EXCLUDED.reason`,
      [proId, userId, (req.body?.reason || '').trim() || null]
    );

    // Drop any waiting request from this user and end a session in progress
    const open = await db.query(
      `SELECT id, status FROM consultations WHERE professional_id = $1 AND user_id = $2 AND status IN ('queued', 'active')`,
      [proId, userId]
    );
    for (const c of open.rows) {
      if (c.status === 'queued') {
        await db.query(`UPDATE consultations SET status = 'cancelled', ended_at = NOW() WHERE id = $1`, [c.id]);
        await recordEnd(c.id, 'blocked', 'professional');
        await db.query(`UPDATE consultation_queue SET status = 'cancelled' WHERE consultation_id = $1`, [c.id]);
        await db.query('UPDATE professionals SET queue_count = GREATEST(queue_count - 1, 0) WHERE id = $1', [proId]);
        req.io?.to(`consultation:${c.id}`).emit('consultation_rejected', { consultation_id: c.id, reason: 'blocked' });
      }
    }
    res.json({ success: true, message: 'User blocked', active_consultation_ids: open.rows.filter(c => c.status === 'active').map(c => c.id) });
  } catch (err) {
    console.error('blockUser error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// DELETE /professionals/me/blocked-users/:userId
exports.unblockUser = async (req, res) => {
  try {
    const proId = await myProfessionalId(req.user.id);
    if (!proId) return res.status(403).json({ success: false, message: 'Not a professional' });
    await db.query('DELETE FROM professional_blocked_users WHERE professional_id = $1 AND user_id = $2', [proId, req.params.userId]);
    res.json({ success: true, message: 'User unblocked' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Call transcripts ─────────────────────────────────────────────────────────

// GET /professionals/consultations/:id/transcript — the professional of that consultation only
exports.getConsultationTranscript = async (req, res) => {
  try {
    const proId = await myProfessionalId(req.user.id);
    if (!proId) return res.status(403).json({ success: false, message: 'Not a professional' });
    const c = await db.query(
      `SELECT c.id, c.type, c.started_at, c.ended_at, c.duration_seconds, ${clientNameSql('u')} AS user_name
       FROM consultations c JOIN users u ON u.id = c.user_id
       WHERE c.id = $1 AND c.professional_id = $2`,
      [req.params.id, proId]
    );
    if (!c.rows.length) return res.status(404).json({ success: false, message: 'Consultation not found' });
    const t = await db.query(
      `SELECT id, speaker_role, text, language, start_ms, spoken_at FROM consultation_transcripts
       WHERE consultation_id = $1 ORDER BY spoken_at ASC, start_ms ASC NULLS LAST, id ASC`,
      [req.params.id]
    );
    res.json({ success: true, data: { consultation: c.rows[0], segments: t.rows } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getProfessionalDashboard = async (req, res) => {
  try {
    const proResult = await db.query('SELECT * FROM professionals WHERE user_id = $1', [req.user.id]);
    if (!proResult.rows.length) return res.status(404).json({ success: false, message: 'Not a professional' });
    const pro = proResult.rows[0];

    const [stats, recent, earnings] = await Promise.all([
      db.query(`SELECT
                  COUNT(*) as total,
                  AVG(duration_seconds) as avg_duration,
                  SUM(professional_earning) as total_revenue
                FROM consultations
                WHERE professional_id = $1 AND status = 'completed'`, [pro.id]),
      db.query(`SELECT c.*, ${clientNameSql('u')} as user_name, ${clientAvatarSql('u')} as user_avatar_url FROM consultations c JOIN users u ON c.user_id = u.id
                WHERE c.professional_id = $1 ORDER BY c.created_at DESC LIMIT 10`, [pro.id]),
      db.query(`SELECT DATE(c.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') as date, SUM(c.professional_earning) as daily_earning
                FROM consultations c
                WHERE c.professional_id = $1
                  AND c.status = 'completed'
                  AND c.created_at > NOW() - INTERVAL '30 days'
                GROUP BY DATE(c.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')
                ORDER BY date`, [pro.id]),
    ]);

    res.json({
      success: true,
      data: {
        professional: pro,
        stats: stats.rows[0],
        recent_consultations: recent.rows,
        earnings_chart: earnings.rows,
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getProfessionalWallet = async (req, res) => {
  try {
    const proResult = await db.query('SELECT * FROM professionals WHERE user_id = $1', [req.user.id]);
    if (!proResult.rows.length) return res.status(404).json({ success: false, message: 'Not a professional' });
    const pro = proResult.rows[0];
    const [totalEarned, thisMonth, thisWeek, today] = await Promise.all([
      db.query(`SELECT COALESCE(SUM(professional_earning), 0) as total FROM consultations WHERE professional_id = $1 AND professional_earning > 0`, [pro.id]),
      db.query(`SELECT COALESCE(SUM(professional_earning), 0) as amount FROM consultations WHERE professional_id = $1 AND professional_earning > 0 AND created_at >= DATE_TRUNC('month', NOW())`, [pro.id]),
      db.query(`SELECT COALESCE(SUM(professional_earning), 0) as amount FROM consultations WHERE professional_id = $1 AND professional_earning > 0 AND created_at >= DATE_TRUNC('week', NOW())`, [pro.id]),
      db.query(`SELECT COALESCE(SUM(professional_earning), 0) as amount FROM consultations WHERE professional_id = $1 AND professional_earning > 0 AND created_at >= DATE_TRUNC('day', NOW())`, [pro.id]),
    ]);
    res.json({ success: true, data: {
      wallet: { balance: parseFloat(pro.wallet_balance || 0), total_earned: parseFloat(totalEarned.rows[0].total) },
      stats: { this_month: parseFloat(thisMonth.rows[0].amount), this_week: parseFloat(thisWeek.rows[0].amount), today: parseFloat(today.rows[0].amount) },
    }});
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getProfessionalTransactions = async (req, res) => {
  try {
    const proResult = await db.query('SELECT id FROM professionals WHERE user_id = $1', [req.user.id]);
    if (!proResult.rows.length) return res.status(404).json({ success: false, message: 'Not a professional' });
    const proId = proResult.rows[0].id;
    const { page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;
    const result = await db.query(`
      SELECT c.id, c.created_at, c.duration_seconds, c.professional_earning as amount,
             c.type, ${clientNameSql('u')} as user_name, ${clientAvatarSql('u')} as user_avatar_url, 'credit' as type_label
      FROM consultations c JOIN users u ON c.user_id = u.id
      WHERE c.professional_id = $1 AND c.professional_earning > 0
      ORDER BY c.created_at DESC LIMIT $2 OFFSET $3
    `, [proId, limit, offset]);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getChatThreads = async (req, res) => {
  try {
    const proResult = await db.query('SELECT id FROM professionals WHERE user_id = $1', [req.user.id]);
    if (!proResult.rows.length) return res.status(403).json({ success: false, message: 'Not a professional' });
    const proId = proResult.rows[0].id;

    const result = await db.query(`
      SELECT
        ct.id AS thread_id,
        ct.user_id,
        ct.last_message,
        ct.last_message_at,
        ${clientNameSql('u')} AS user_name,
        ${clientAvatarSql('u')} AS user_avatar,
        EXISTS (SELECT 1 FROM professional_blocked_users b WHERE b.professional_id = ct.professional_id AND b.user_id = ct.user_id) AS is_blocked
      FROM chat_threads ct
      JOIN users u ON u.id = ct.user_id
      WHERE ct.professional_id = $1
      ORDER BY ct.last_message_at DESC NULLS LAST
    `, [proId]);

    res.json({ success: true, threads: result.rows });
  } catch (err) {
    console.error('[getChatThreads]', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getUserThreadMessages = async (req, res) => {
  try {
    const proResult = await db.query('SELECT id FROM professionals WHERE user_id = $1', [req.user.id]);
    if (!proResult.rows.length) return res.status(403).json({ success: false, message: 'Not a professional' });
    const proId = proResult.rows[0].id;

    const userId = req.params.userId;
    const limit = Math.min(parseInt(req.query.limit) || 50, 100);
    const before = req.query.before;

    const threadResult = await db.query(
      'SELECT id FROM chat_threads WHERE professional_id = $1 AND user_id = $2',
      [proId, userId]
    );
    if (!threadResult.rows.length) {
      return res.json({ success: true, messages: [], has_more: false });
    }
    const threadId = threadResult.rows[0].id;

    const params = [threadId, limit];
    const beforeClause = before ? `AND tm.created_at < $${params.push(before)}` : '';

    const result = await db.query(`
      SELECT * FROM (
        SELECT tm.id, tm.thread_id, tm.consultation_id, tm.sender_id, tm.sender_role,
               tm.message, tm.message_type, tm.created_at,
               c.type AS consultation_type, COALESCE(c.has_transcript, FALSE) AS has_transcript
        FROM thread_messages tm
        LEFT JOIN consultations c ON c.id = tm.consultation_id
        WHERE tm.thread_id = $1
          ${beforeClause}
        ORDER BY tm.created_at DESC
        LIMIT $2
      ) sub ORDER BY created_at ASC
    `, params);

    const countParams = [threadId];
    const countBefore = before ? `AND tm.created_at < $${countParams.push(before)}` : '';
    const countResult = await db.query(
      `SELECT COUNT(*) FROM thread_messages tm WHERE tm.thread_id = $1 ${countBefore}`,
      countParams
    );

    res.json({
      success: true,
      messages: result.rows,
      has_more: parseInt(countResult.rows[0].count) > limit,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** GET /api/professionals/locations — cities and their areas that have professionals
 *  with an office location, for the "Search locality" picker (with a rough centre). */
exports.listLocations = async (_req, res) => {
  try {
    const r = await db.query(`
      SELECT initcap(trim(a.city)) AS city, initcap(trim(a.locality)) AS locality,
             AVG(a.latitude) AS lat, AVG(a.longitude) AS lng
      FROM professionals a
      WHERE ${PUBLIC_FILTER} AND a.latitude IS NOT NULL AND COALESCE(trim(a.city), '') <> ''
      GROUP BY 1, 2 ORDER BY 1, 2`);
    const cities = new Map();
    for (const row of r.rows) {
      if (!cities.has(row.city)) cities.set(row.city, { city: row.city, localities: [], _lat: [], _lng: [] });
      const c = cities.get(row.city);
      c._lat.push(Number(row.lat)); c._lng.push(Number(row.lng));
      if (row.locality) c.localities.push({ name: row.locality, lat: Number(Number(row.lat).toFixed(3)), lng: Number(Number(row.lng).toFixed(3)) });
    }
    const avg = (xs) => Number((xs.reduce((t, x) => t + x, 0) / xs.length).toFixed(3));
    const data = [...cities.values()].map(({ _lat, _lng, ...c }) => ({ ...c, lat: avg(_lat), lng: avg(_lng) }));
    res.json({ success: true, data });
  } catch (err) {
    console.error('listLocations', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
