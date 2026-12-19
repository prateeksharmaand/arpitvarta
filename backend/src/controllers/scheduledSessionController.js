const db = require('../config/database');
const platformSettings = require('../utils/platformSettings');
const coupons = require('../utils/coupons');
const { debit, tx, bookingNo, InsufficientBalanceError } = require('../utils/walletOps');
const S = require('../utils/scheduledSessions');
const { clientName } = require('../utils/anonymity');

const MIN_LEAD_MINUTES = parseInt(process.env.SCHEDULED_MIN_LEAD_MIN || '60', 10);   // book at least 1 h ahead
const MAX_AHEAD_DAYS = parseInt(process.env.SCHEDULED_MAX_AHEAD_DAYS || '30', 10);
const USER_CANCEL_HOURS = parseFloat(process.env.SCHEDULED_USER_CANCEL_HOURS || '1');   // free cancel until 1 h before
const PRO_WITHDRAW_HOURS = parseFloat(process.env.SCHEDULED_PRO_WITHDRAW_HOURS || '2');
const TOPICS = ['health', 'legal', 'finance', 'tax', 'career', 'education', 'family', 'business', 'other'];

async function professionalFor(userId) {
  const r = await db.query(
    `SELECT a.id, a.display_name, a.status, a.is_banned, u.hold_until
     FROM professionals a JOIN users u ON u.id = a.user_id WHERE a.user_id = $1`,
    [userId]
  );
  return r.rows[0] || null;
}

async function priceFor(type, duration) {
  const r = await db.query(
    'SELECT * FROM session_prices WHERE type = $1 AND duration_minutes = $2 AND is_active LIMIT 1',
    [type, duration]
  );
  return r.rows[0] || null;
}

/** Is this kind of session free with this professional? (their own free chat / free calls setting) */
async function freeWith(professionalId, type) {
  if (!professionalId) return false;
  const r = await db.query('SELECT free_chat, free_calls FROM professionals WHERE id = $1', [professionalId]).catch(() => ({ rows: [] }));
  const a = r.rows[0];
  return !!a && (type === 'chat' ? a.free_chat === true : a.free_calls === true);
}

const couponFail = (res, e) => res.status(400).json({ success: false, code: e.code, message: e.message });

// ── User ─────────────────────────────────────────────────────────────────────

/** GET /api/scheduled-sessions/prices */
exports.listPrices = async (_req, res) => {
  try {
    const r = await db.query('SELECT id, type, duration_minutes, price FROM session_prices WHERE is_active ORDER BY sort_order, type, duration_minutes');
    const video = await platformSettings.videoEnabled();
    res.json({
      success: true,
      data: r.rows.filter(p => video || p.type !== 'video').map(p => ({ ...p, price: parseFloat(p.price) })),
      rules: { min_lead_minutes: MIN_LEAD_MINUTES, max_ahead_days: MAX_AHEAD_DAYS, user_cancel_hours: USER_CANCEL_HOURS, topics: TOPICS },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** POST /api/scheduled-sessions/quote {type, duration_minutes, coupon_code?} */
exports.quote = async (req, res) => {
  try {
    const { type, duration_minutes, coupon_code, professional_id } = req.body || {};
    if (type === 'video' && !(await platformSettings.videoEnabled())) return res.status(400).json({ success: false, code: 'video_disabled', message: 'Video sessions are not available right now.' });
    const p = await priceFor(type, parseInt(duration_minutes, 10));
    if (!p) return res.status(400).json({ success: false, message: 'This session option is not available' });
    // Booked with a professional who offers this for free: nothing to pay, no coupon
    if (await freeWith(professional_id, type)) {
      return res.json({ success: true, data: { price: 0, discount: 0, payable: 0, coupon: null, free: true } });
    }
    const price = parseFloat(p.price);
    let discount = 0;
    let coupon = null;
    if (coupon_code) {
      try {
        const v = await coupons.validateCoupon({ code: coupon_code, userId: req.user.id, context: 'scheduled_session', amount: price });
        discount = v.benefit.discount;
        coupon = coupons.publicCoupon(v.coupon);
      } catch (e) {
        if (e instanceof coupons.CouponError) return couponFail(res, e);
        throw e;
      }
    }
    res.json({ success: true, data: { price, discount, payable: coupons.round2(price - discount), coupon } });
  } catch (err) {
    console.error('quote:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** POST /api/scheduled-sessions — book and pay from the wallet. */
exports.create = async (req, res) => {
  try {
    const b = req.body || {};
    const type = b.type;
    const duration = parseInt(b.duration_minutes, 10);
    const when = new Date(b.scheduled_at);
    if (!['chat', 'voice', 'video'].includes(type)) return res.status(400).json({ success: false, message: 'Choose chat, call or video' });
    if (type === 'video' && !(await platformSettings.videoEnabled())) return res.status(400).json({ success: false, code: 'video_disabled', message: 'Video sessions are not available right now. Please choose chat or call.' });
    if (Number.isNaN(when.getTime())) return res.status(400).json({ success: false, message: 'Choose a date and time' });
    const lead = (when.getTime() - Date.now()) / 60000;
    if (lead < MIN_LEAD_MINUTES) return res.status(400).json({ success: false, message: `Please book at least ${MIN_LEAD_MINUTES >= 60 ? `${MIN_LEAD_MINUTES / 60} hour(s)` : `${MIN_LEAD_MINUTES} minutes`} in advance` });
    if (lead > MAX_AHEAD_DAYS * 1440) return res.status(400).json({ success: false, message: `You can book up to ${MAX_AHEAD_DAYS} days ahead` });
    const p = await priceFor(type, duration);
    if (!p) return res.status(400).json({ success: false, message: 'This session option is not available' });
    const topic = TOPICS.includes(b.topic) ? b.topic : 'other';

    // Free with the chosen professional (their free chat / free calls setting)
    const free = await freeWith(b.professional_id, type);
    const price = free ? 0 : parseFloat(p.price);
    let coupon = null;
    let discount = 0;
    if (b.coupon_code && !free) {
      try {
        const v = await coupons.validateCoupon({ code: b.coupon_code, userId: req.user.id, context: 'scheduled_session', amount: price });
        coupon = v.coupon;
        discount = v.benefit.discount;
      } catch (e) {
        if (e instanceof coupons.CouponError) return couponFail(res, e);
        throw e;
      }
    }
    const payable = coupons.round2(price - discount);

    // Booked with a chosen professional (e.g. from an offline professional's profile)
    let chosen = null;
    if (b.professional_id) {
      const r = await db.query(
        `SELECT a.id, a.user_id, a.display_name FROM professionals a JOIN users u ON u.id = a.user_id
         WHERE a.id = $1 AND a.status = 'approved' AND COALESCE(a.is_banned, FALSE) = FALSE AND a.user_id <> $2`,
        [b.professional_id, req.user.id]
      );
      chosen = r.rows[0];
      if (!chosen) return res.status(400).json({ success: false, message: 'This professional is not taking bookings right now' });
      const blocked = await db.query('SELECT 1 FROM professional_blocked_users WHERE professional_id = $1 AND user_id = $2', [chosen.id, req.user.id]);
      if (blocked.rows.length) return res.status(400).json({ success: false, message: 'This professional is not taking bookings right now' });
    }

    const session = await tx(db, async (client) => {
      if (chosen) {
        // Same overlap rule as a professional applying for a session
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sched_pro:${chosen.id}`]);
        const clash = await client.query(
          `SELECT 1 FROM scheduled_sessions
           WHERE professional_id = $1 AND status IN ('assigned', 'in_progress')
             AND scheduled_at < $2::timestamptz + make_interval(mins => $3)
             AND scheduled_at + make_interval(mins => duration_minutes) > $2::timestamptz
           LIMIT 1`,
          [chosen.id, when, duration]
        );
        if (clash.rows.length) {
          const e = new Error('time_clash'); e.code = 'time_clash'; throw e;
        }
      }
      const no = bookingNo('SS');
      const ins = await client.query(
        `INSERT INTO scheduled_sessions (booking_no, user_id, type, duration_minutes, scheduled_at, language, topic, notes,
                                         price, coupon_id, discount, amount_paid, professional_share_percent,
                                         status, professional_id, assigned_at, requested_professional_id, is_free)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $15, $17) RETURNING *`,
        [no, req.user.id, type, duration, when, b.language ? String(b.language).slice(0, 40) : null, topic,
         b.notes ? String(b.notes).slice(0, 1000) : null,
         price, coupon?.id || null, discount, payable, p.professional_share_percent,
         chosen ? 'assigned' : 'open', chosen?.id || null, chosen ? new Date() : null, free && !!chosen]
      );
      const s = ins.rows[0];
      await debit(client, {
        userId: req.user.id, amount: payable, referenceType: 'scheduled_session', referenceId: s.id,
        description: `Advance ${S.typeLabel(type).toLowerCase()} session ${no} (${duration} min)`,
      });
      if (coupon) await coupons.redeem(client, { couponId: coupon.id, userId: req.user.id, context: 'scheduled_session', referenceId: s.id, discountAmount: discount });
      if (chosen) {
        await S.addEvent(client, s.id, 'assigned', 'user', req.user.id,
          free ? `Booked with ${chosen.display_name} (free session).` : `Booked and paid with ${chosen.display_name}.`);
      } else {
        await S.addEvent(client, s.id, 'open', 'user', req.user.id, 'Booked and paid. Waiting for a professional to accept.');
      }
      return s;
    });

    if (chosen) {
      await S.broadcast(session.id, 'scheduled_session_taken');
      S.sendPush([chosen.user_id], free ? 'New free advance session booked with you' : 'New advance session booked with you',
        `${S.typeLabel(type)} · ${duration} min · ${S.fmtWhen(when)}. See it in Advance sessions.`,
        { type: 'scheduled_session', session_id: session.id });
      return res.status(201).json({ success: true, data: await S.getDetail(session.id) });
    }

    // Tell professionals there is a new session to take
    await S.broadcast(session.id, 'scheduled_session_new');
    db.query(`SELECT a.user_id FROM professionals a WHERE a.status = 'approved' AND COALESCE(a.is_banned, FALSE) = FALSE`)
      .then(r => S.sendPush(r.rows.map(x => x.user_id), 'New advance session available',
        `${S.typeLabel(type)} · ${duration} min · ${S.fmtWhen(when)}. Tap to apply.`,
        { type: 'scheduled_session_open', session_id: session.id }))
      .catch(() => {});

    res.status(201).json({ success: true, data: await S.getDetail(session.id) });
  } catch (err) {
    if (err instanceof InsufficientBalanceError) {
      return res.status(402).json({ success: false, code: 'insufficient_balance', message: `Insufficient wallet balance. You need ₹${err.required}.`, required: err.required, balance: err.balance });
    }
    if (err instanceof coupons.CouponError) return couponFail(res, err);
    if (err?.code === 'time_clash') {
      return res.status(409).json({ success: false, code: 'time_clash', message: 'This professional already has a session at that time. Please pick another time.' });
    }
    console.error('create scheduled session:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** GET /api/scheduled-sessions/mine */
exports.listMine = async (req, res) => {
  try {
    const r = await db.query(
      `SELECT s.*, a.display_name AS professional_name, a.avatar_url AS professional_avatar
       FROM scheduled_sessions s LEFT JOIN professionals a ON a.id = s.professional_id
       WHERE s.user_id = $1
       ORDER BY (s.status IN ('open','assigned','in_progress')) DESC, s.scheduled_at DESC LIMIT 100`,
      [req.user.id]
    );
    res.json({ success: true, data: r.rows.map(S.decorate) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** GET /api/scheduled-sessions/:id — the user's own, or (professional) open / assigned to them */
exports.getOne = async (req, res) => {
  try {
    const s = await S.getDetail(req.params.id);
    if (!s) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (s.user_id === req.user.id) return res.json({ success: true, data: s });
    const pro = await professionalFor(req.user.id);
    if (pro && (s.professional_id === pro.id || s.status === 'open')) {
      return res.json({ success: true, data: forProfessional(s, pro.id) });
    }
    res.status(404).json({ success: false, message: 'Booking not found' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** POST /api/scheduled-sessions/:id/cancel (user) */
exports.cancelByUser = async (req, res) => {
  try {
    const cur = await db.query('SELECT * FROM scheduled_sessions WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    const s = cur.rows[0];
    if (!s) return res.status(404).json({ success: false, message: 'Booking not found' });
    if (!['open', 'assigned'].includes(s.status)) return res.status(409).json({ success: false, message: 'This booking can no longer be cancelled' });
    const hoursLeft = (new Date(s.scheduled_at).getTime() - Date.now()) / 3600000;
    if (s.status === 'assigned' && hoursLeft < USER_CANCEL_HOURS) {
      return res.status(409).json({ success: false, message: `Bookings can be cancelled up to ${USER_CANCEL_HOURS} hour(s) before the start` });
    }
    const done = await S.cancelSession(s.id, { by: 'user', actorId: req.user.id, reason: req.body?.reason ? String(req.body.reason).slice(0, 300) : 'Cancelled by user' });
    if (!done) return res.status(409).json({ success: false, message: 'This booking can no longer be cancelled' });
    res.json({ success: true, message: `Booking cancelled. ₹${parseFloat(done.amount_paid)} refunded to your wallet.`, data: await S.getDetail(s.id) });
  } catch (err) {
    console.error('cancelByUser:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── Professional ───────────────────────────────────────────────────────────────

/** What a professional may see: no contact details; notes only once assigned. */
function forProfessional(s, proId) {
  const mine = s.professional_id === proId;
  const firstName = s.user_anonymous
    ? clientName({ id: s.user_id, anonymous_mode: true })
    : (String(s.user_name || '').split(' ')[0] || 'User');
  return {
    id: s.id,
    booking_no: s.booking_no,
    type: s.type,
    duration_minutes: s.duration_minutes,
    scheduled_at: s.scheduled_at,
    language: s.language,
    topic: s.topic,
    notes: mine ? s.notes : null,
    user_name: firstName,
    status: s.status,
    is_mine: mine,
    // The client chose this professional when booking (not taken from the open pool)
    booked_directly: mine && s.requested_professional_id === proId,
    your_earning: Math.round(parseFloat(s.price) * s.professional_share_percent) / 100,
    professional_earning: mine ? parseFloat(s.professional_earning || 0) : undefined,
    used_seconds: mine ? s.used_seconds : undefined,
    seconds_remaining: s.seconds_remaining,
    join_opens_at: s.join_opens_at,
    join_closes_at: s.join_closes_at,
    assigned_at: mine ? s.assigned_at : null,
    events: mine ? s.events : undefined,
    created_at: s.created_at,
  };
}

/** GET /api/scheduled-sessions/professional/open — sessions waiting for a professional */
exports.listOpenForProfessional = async (req, res) => {
  try {
    const pro = await professionalFor(req.user.id);
    if (!pro) return res.status(403).json({ success: false, message: 'Not a professional' });
    const r = await db.query(
      `SELECT s.*, u.name AS user_name, u.anonymous_mode AS user_anonymous FROM scheduled_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.status = 'open' AND s.scheduled_at > NOW()
         AND NOT EXISTS (SELECT 1 FROM professional_blocked_users b WHERE b.professional_id = $1 AND b.user_id = s.user_id)
       ORDER BY s.scheduled_at ASC LIMIT 200`,
      [pro.id]
    );
    res.json({ success: true, data: r.rows.map(row => forProfessional(S.decorate(row), pro.id)) });
  } catch (err) {
    console.error('listOpenForProfessional:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** GET /api/scheduled-sessions/professional/mine?scope=upcoming|past */
exports.listMineForProfessional = async (req, res) => {
  try {
    const pro = await professionalFor(req.user.id);
    if (!pro) return res.status(403).json({ success: false, message: 'Not a professional' });
    const past = req.query.scope === 'past';
    const r = await db.query(
      `SELECT s.*, u.name AS user_name, u.anonymous_mode AS user_anonymous FROM scheduled_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.professional_id = $1 AND ${past ? "s.status NOT IN ('assigned','in_progress')" : "s.status IN ('assigned','in_progress')"}
       ORDER BY s.scheduled_at ${past ? 'DESC' : 'ASC'} LIMIT 200`,
      [pro.id]
    );
    const rows = [];
    for (const row of r.rows) {
      const ev = await db.query('SELECT status, actor_type, note, created_at FROM scheduled_session_events WHERE session_id = $1 ORDER BY created_at, id', [row.id]);
      rows.push(forProfessional(S.decorate({ ...row, events: ev.rows }), pro.id));
    }
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/**
 * POST /api/scheduled-sessions/:id/apply — the professional takes the session.
 * Exactly one professional can win: the claim is a single conditional UPDATE
 * (`WHERE status = 'open' AND professional_id IS NULL`), so a second tap — on any device,
 * at the same moment — updates no row and gets 409 already_taken. An advisory lock per
 * professional stops one professional from taking two overlapping sessions at once.
 */
exports.apply = async (req, res) => {
  try {
    const pro = await professionalFor(req.user.id);
    if (!pro) return res.status(403).json({ success: false, message: 'Not a professional' });
    if (pro.status !== 'approved' || pro.is_banned || (pro.hold_until && new Date(pro.hold_until) > new Date())) {
      return res.status(403).json({ success: false, message: 'Your account cannot take sessions right now' });
    }
    const result = await tx(db, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sched_pro:${pro.id}`]);
      const target = await client.query('SELECT * FROM scheduled_sessions WHERE id = $1', [req.params.id]);
      const s = target.rows[0];
      if (!s) return { status: 404, body: { success: false, message: 'Session not found' } };
      if (s.professional_id === pro.id) return { status: 200, body: { success: true, message: 'You already have this session' } };
      const blocked = await client.query('SELECT 1 FROM professional_blocked_users WHERE professional_id = $1 AND user_id = $2', [pro.id, s.user_id]);
      if (blocked.rows.length) return { status: 403, body: { success: false, message: 'You cannot take this session' } };
      // Overlap with this professional's other booked sessions
      const clash = await client.query(
        `SELECT booking_no, scheduled_at FROM scheduled_sessions
         WHERE professional_id = $1 AND status IN ('assigned', 'in_progress')
           AND scheduled_at < $2::timestamptz + make_interval(mins => $3)
           AND scheduled_at + make_interval(mins => duration_minutes) > $2::timestamptz
         LIMIT 1`,
        [pro.id, s.scheduled_at, s.duration_minutes]
      );
      if (clash.rows.length) {
        return { status: 409, body: { success: false, code: 'time_clash', message: `You already have a session at ${S.fmtWhen(clash.rows[0].scheduled_at)} that overlaps this one` } };
      }
      const claim = await client.query(
        `UPDATE scheduled_sessions SET status = 'assigned', professional_id = $1, assigned_at = NOW(), updated_at = NOW()
         WHERE id = $2 AND status = 'open' AND professional_id IS NULL AND scheduled_at > NOW()
         RETURNING *`,
        [pro.id, req.params.id]
      );
      if (!claim.rows.length) {
        return { status: 409, body: { success: false, code: 'already_taken', message: 'Another professional has already taken this session' } };
      }
      await S.addEvent(client, s.id, 'assigned', 'professional', pro.id, `${pro.display_name} will take this session.`);
      return { status: 200, claimed: claim.rows[0] };
    });
    if (!result.claimed) return res.status(result.status).json(result.body);

    const s = result.claimed;
    await S.broadcast(s.id, 'scheduled_session_taken');
    S.sendPush([s.user_id], 'Professional confirmed ✅', `${pro.display_name} will take your ${S.typeLabel(s.type).toLowerCase()} session on ${S.fmtWhen(s.scheduled_at)}.`, { type: 'scheduled_session', session_id: s.id });
    const detail = await S.getDetail(s.id);
    res.json({ success: true, message: 'Session confirmed. It is now in your booked sessions.', data: forProfessional(detail, pro.id) });
  } catch (err) {
    console.error('apply scheduled session:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** POST /api/scheduled-sessions/:id/withdraw — the professional gives a session back (until 2 h before). */
exports.withdraw = async (req, res) => {
  try {
    const pro = await professionalFor(req.user.id);
    if (!pro) return res.status(403).json({ success: false, message: 'Not a professional' });
    const cur = await db.query('SELECT * FROM scheduled_sessions WHERE id = $1 AND professional_id = $2', [req.params.id, pro.id]);
    const s = cur.rows[0];
    if (!s || s.status !== 'assigned') return res.status(409).json({ success: false, message: 'This session cannot be withdrawn' });
    const hoursLeft = (new Date(s.scheduled_at).getTime() - Date.now()) / 3600000;
    if (hoursLeft < PRO_WITHDRAW_HOURS) {
      return res.status(409).json({ success: false, message: `Sessions can be withdrawn up to ${PRO_WITHDRAW_HOURS} hours before the start. Please contact support.` });
    }
    if (s.used_seconds > 0) return res.status(409).json({ success: false, message: 'This session has already started' });
    // A free booking was free because of this professional: cancel it instead of offering it to others
    if (s.is_free) {
      const c = await S.cancelSession(s.id, { by: 'professional', actorId: pro.id, reason: 'The professional withdrew from this free session.', allowedStatuses: ['assigned'] });
      if (!c) return res.status(409).json({ success: false, message: 'This session cannot be withdrawn' });
      return res.json({ success: true, message: 'Session withdrawn and cancelled' });
    }
    const ok = await tx(db, async (client) => {
      const r = await client.query(
        `UPDATE scheduled_sessions SET status = 'open', professional_id = NULL, assigned_at = NULL, reminder_sent = FALSE, updated_at = NOW()
         WHERE id = $1 AND professional_id = $2 AND status = 'assigned' RETURNING id`,
        [s.id, pro.id]
      );
      if (!r.rows.length) return false;
      await S.addEvent(client, s.id, 'open', 'professional', pro.id, 'The professional withdrew. Looking for another professional.');
      return true;
    });
    if (!ok) return res.status(409).json({ success: false, message: 'This session cannot be withdrawn' });
    await S.broadcast(s.id, 'scheduled_session_new');
    S.sendPush([s.user_id], 'Finding another professional', `Your professional can no longer take the session on ${S.fmtWhen(s.scheduled_at)}. We are finding another one.`, { type: 'scheduled_session', session_id: s.id });
    res.json({ success: true, message: 'Session withdrawn' });
  } catch (err) {
    console.error('withdraw:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── Admin ────────────────────────────────────────────────────────────────────

exports.adminList = async (req, res) => {
  try {
    const { status, q, from, to, page = 1, limit = 50 } = req.query;
    const where = [];
    const params = [];
    if (status) { params.push(status); where.push(`s.status = $${params.length}`); }
    if (from) { params.push(from); where.push(`s.scheduled_at >= $${params.length}`); }
    if (to) { params.push(to); where.push(`s.scheduled_at <= $${params.length}`); }
    if (q) { params.push(`%${q}%`); where.push(`(s.booking_no ILIKE $${params.length} OR u.name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR a.display_name ILIKE $${params.length})`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const lim = Math.min(parseInt(limit, 10) || 50, 200);
    const off = (Math.max(parseInt(page, 10) || 1, 1) - 1) * lim;
    const [rows, count, stats] = await Promise.all([
      db.query(
        `SELECT s.*, u.name AS user_name, u.email AS user_email, u.phone AS user_phone, a.display_name AS professional_name
         FROM scheduled_sessions s JOIN users u ON u.id = s.user_id LEFT JOIN professionals a ON a.id = s.professional_id
         ${w} ORDER BY s.scheduled_at DESC LIMIT ${lim} OFFSET ${off}`, params),
      db.query(`SELECT COUNT(*) FROM scheduled_sessions s JOIN users u ON u.id = s.user_id LEFT JOIN professionals a ON a.id = s.professional_id ${w}`, params),
      db.query(`SELECT status, COUNT(*)::int AS n FROM scheduled_sessions GROUP BY status`),
    ]);
    res.json({ success: true, data: rows.rows.map(S.decorate), total: parseInt(count.rows[0].count, 10), stats: Object.fromEntries(stats.rows.map(r => [r.status, r.n])) });
  } catch (err) {
    console.error('admin list scheduled:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminGet = async (req, res) => {
  const s = await S.getDetail(req.params.id).catch(() => null);
  if (!s) return res.status(404).json({ success: false, message: 'Booking not found' });
  res.json({ success: true, data: s });
};

/** POST /api/admin/scheduled-sessions/:id/assign {professional_id} — assign or reassign */
exports.adminAssign = async (req, res) => {
  try {
    const proId = req.body?.professional_id;
    const a = await db.query(`SELECT id, display_name, user_id FROM professionals WHERE id = $1 AND status = 'approved'`, [proId]);
    if (!a.rows.length) return res.status(400).json({ success: false, message: 'Choose an approved professional' });
    const out = await tx(db, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sched_pro:${proId}`]);
      const cur = await client.query('SELECT * FROM scheduled_sessions WHERE id = $1 FOR UPDATE', [req.params.id]);
      const s = cur.rows[0];
      if (!s) return { status: 404, message: 'Booking not found' };
      if (!['open', 'assigned'].includes(s.status)) return { status: 409, message: 'Only open or assigned bookings can be (re)assigned' };
      const clash = await client.query(
        `SELECT 1 FROM scheduled_sessions WHERE professional_id = $1 AND id <> $4 AND status IN ('assigned','in_progress')
           AND scheduled_at < $2::timestamptz + make_interval(mins => $3)
           AND scheduled_at + make_interval(mins => duration_minutes) > $2::timestamptz LIMIT 1`,
        [proId, s.scheduled_at, s.duration_minutes, s.id]
      );
      if (clash.rows.length) return { status: 409, message: 'This professional already has an overlapping session' };
      await client.query(
        `UPDATE scheduled_sessions SET status = 'assigned', professional_id = $1, assigned_at = NOW(), reminder_sent = FALSE, updated_at = NOW() WHERE id = $2`,
        [proId, s.id]
      );
      await S.addEvent(client, s.id, 'assigned', 'admin', req.admin?.id, `Assigned to ${a.rows[0].display_name} by support.`);
      return { status: 200, previous: s.professional_id, s };
    });
    if (out.status !== 200) return res.status(out.status).json({ success: false, message: out.message });
    await S.broadcast(req.params.id, 'scheduled_session_taken');
    S.sendPush([out.s.user_id], 'Professional confirmed ✅', `${a.rows[0].display_name} will take your session on ${S.fmtWhen(out.s.scheduled_at)}.`, { type: 'scheduled_session', session_id: out.s.id });
    S.sendPush([a.rows[0].user_id], 'New booked session', `You have been assigned a ${S.typeLabel(out.s.type).toLowerCase()} session on ${S.fmtWhen(out.s.scheduled_at)}.`, { type: 'scheduled_session', session_id: out.s.id });
    if (out.previous && out.previous !== proId) {
      const prev = await db.query('SELECT user_id FROM professionals WHERE id = $1', [out.previous]);
      if (prev.rows.length) S.sendPush([prev.rows[0].user_id], 'Booked session reassigned', `The session on ${S.fmtWhen(out.s.scheduled_at)} was moved to another professional.`, { type: 'scheduled_session', session_id: out.s.id });
    }
    res.json({ success: true, data: await S.getDetail(req.params.id) });
  } catch (err) {
    console.error('adminAssign:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminCancel = async (req, res) => {
  try {
    const done = await S.cancelSession(req.params.id, { by: 'admin', actorId: req.admin?.id, reason: req.body?.reason ? String(req.body.reason).slice(0, 300) : 'Cancelled by support' });
    if (!done) return res.status(409).json({ success: false, message: 'Only open or assigned bookings can be cancelled' });
    res.json({ success: true, data: await S.getDetail(req.params.id) });
  } catch (err) {
    console.error('adminCancel:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** Marks a booking completed and pays the professional (e.g. the session happened outside the app). */
exports.adminComplete = async (req, res) => {
  try {
    const done = await S.completeSession(req.params.id, { actorType: 'admin', actorId: req.admin?.id, note: req.body?.note || 'Marked completed by support' });
    if (!done) return res.status(409).json({ success: false, message: 'Only assigned or in-progress bookings with a professional can be completed' });
    res.json({ success: true, data: await S.getDetail(req.params.id) });
  } catch (err) {
    console.error('adminComplete:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Session prices
exports.adminListPrices = async (_req, res) => {
  const r = await db.query('SELECT * FROM session_prices ORDER BY sort_order, type, duration_minutes').catch(() => null);
  if (!r) return res.status(500).json({ success: false, message: 'Server error' });
  res.json({ success: true, data: r.rows });
};

function priceBody(b, partial) {
  const v = {};
  if (!partial || b.type !== undefined) { if (!['chat', 'voice', 'video'].includes(b.type)) return [null, 'Type must be chat, voice or video']; v.type = b.type; }
  if (!partial || b.duration_minutes !== undefined) { const d = parseInt(b.duration_minutes, 10); if (!(d >= 5 && d <= 240)) return [null, 'Duration must be 5–240 minutes']; v.duration_minutes = d; }
  if (!partial || b.price !== undefined) { const p = Number(b.price); if (!(p > 0 && p <= 100000)) return [null, 'Enter a valid price']; v.price = p; }
  if (b.professional_share_percent !== undefined) { const s = parseInt(b.professional_share_percent, 10); if (!(s >= 0 && s <= 100)) return [null, 'Share must be 0–100%']; v.professional_share_percent = s; }
  if (b.is_active !== undefined) v.is_active = !!b.is_active;
  if (b.sort_order !== undefined) v.sort_order = parseInt(b.sort_order, 10) || 0;
  return [v, null];
}

exports.adminCreatePrice = async (req, res) => {
  const [v, e] = priceBody(req.body || {}, false);
  if (e) return res.status(400).json({ success: false, message: e });
  try {
    const cols = Object.keys(v);
    const r = await db.query(`INSERT INTO session_prices (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, cols.map(k => v[k]));
    res.status(201).json({ success: true, data: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ success: false, message: 'An active price for this type and duration already exists' });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminUpdatePrice = async (req, res) => {
  const [v, e] = priceBody(req.body || {}, true);
  if (e) return res.status(400).json({ success: false, message: e });
  const cols = Object.keys(v);
  if (!cols.length) return res.status(400).json({ success: false, message: 'Nothing to update' });
  try {
    const r = await db.query(`UPDATE session_prices SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')} WHERE id = $${cols.length + 1} RETURNING *`, [...cols.map(k => v[k]), req.params.id]);
    if (!r.rows.length) return res.status(404).json({ success: false, message: 'Price not found' });
    res.json({ success: true, data: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ success: false, message: 'An active price for this type and duration already exists' });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.adminDeletePrice = async (req, res) => {
  const r = await db.query('DELETE FROM session_prices WHERE id = $1 RETURNING id', [req.params.id]).catch(() => null);
  if (!r) return res.status(500).json({ success: false, message: 'Server error' });
  if (!r.rows.length) return res.status(404).json({ success: false, message: 'Price not found' });
  res.json({ success: true });
};
