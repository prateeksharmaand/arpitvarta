/**
 * Advance (scheduled) consultations: shared state changes used by the REST controller,
 * the socket server (joining / ending) and the cron job.
 *
 * Lifecycle
 *   open ──apply (one professional, atomic)──▶ assigned ──user joins──▶ in_progress
 *     │                                        ▲   │                       │
 *     │                     professional withdraws   │      ended early: back to assigned
 *     │                     (→ open again)         │      (rejoin until the slot ends)
 *     ▼                                            ▼                       ▼
 *   expired (nobody applied; refunded)    cancelled (refunded)       completed (professional paid)
 *                                         missed (nobody joined; refunded)
 */
const db = require('../config/database');
const { refund, tx } = require('./walletOps');
const coupons = require('./coupons');

const LIVE_STATUSES = ['open', 'assigned', 'in_progress'];
const JOIN_EARLY_MIN = parseInt(process.env.SCHEDULED_JOIN_EARLY_MIN || '10', 10); // join from 10 min before
const GRACE_AFTER_MIN = parseInt(process.env.SCHEDULED_GRACE_MIN || '15', 10);     // and until 15 min after the slot
const COMPLETE_SLACK_SECONDS = 30;

let ioRef = null;
const setIo = (io) => { ioRef = io; };

function sendPush(...args) {
  const { sendPushNotification } = require('../controllers/liveController');
  return sendPushNotification(...args).catch(() => {});
}

const typeLabel = (t) => (t === 'chat' ? 'Chat' : t === 'voice' ? 'Call' : 'Video call');
const fmtWhen = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** End of the window in which the session can still be joined. */
function windowEnd(s) {
  return new Date(new Date(s.scheduled_at).getTime() + (s.duration_minutes + GRACE_AFTER_MIN) * 60000);
}
function joinOpensAt(s) {
  return new Date(new Date(s.scheduled_at).getTime() - JOIN_EARLY_MIN * 60000);
}

async function addEvent(q, sessionId, status, actorType, actorId = null, note = null) {
  await q.query(
    'INSERT INTO scheduled_session_events (session_id, status, actor_type, actor_id, note) VALUES ($1, $2, $3, $4, $5)',
    [sessionId, status, actorType, actorId ? String(actorId) : null, note]
  );
}

/** Tells the user's devices, the assigned professional and every professional's list that something changed. */
async function broadcast(sessionId, event = 'scheduled_session_updated') {
  const io = ioRef;
  if (!io) return;
  const r = await db.query('SELECT id, user_id, professional_id, status, scheduled_at FROM scheduled_sessions WHERE id = $1', [sessionId]).catch(() => ({ rows: [] }));
  const s = r.rows[0];
  if (!s) return;
  const payload = { id: s.id, status: s.status, professional_id: s.professional_id, scheduled_at: s.scheduled_at };
  io.to(`user:${s.user_id}`).emit('scheduled_session_updated', payload);
  io.to('professionals').emit(event, payload);
}

/** Full detail incl. professional and timeline. */
async function getDetail(id) {
  const r = await db.query(
    `SELECT s.*, a.display_name AS professional_name, a.avatar_url AS professional_avatar, a.user_id AS professional_user_id,
            u.name AS user_name, u.anonymous_mode AS user_anonymous
     FROM scheduled_sessions s
     LEFT JOIN professionals a ON a.id = s.professional_id
     JOIN users u ON u.id = s.user_id
     WHERE s.id = $1`,
    [id]
  );
  if (!r.rows.length) return null;
  const ev = await db.query('SELECT status, actor_type, note, created_at FROM scheduled_session_events WHERE session_id = $1 ORDER BY created_at ASC, id ASC', [id]);
  return decorate({ ...r.rows[0], events: ev.rows });
}

/** Adds join window and remaining time for the apps. */
function decorate(s) {
  const now = Date.now();
  const remaining = Math.max(0, s.duration_minutes * 60 - (s.used_seconds || 0));
  return {
    ...s,
    join_opens_at: joinOpensAt(s),
    join_closes_at: windowEnd(s),
    seconds_remaining: remaining,
    can_join: s.status === 'assigned' && now >= joinOpensAt(s).getTime() && now < windowEnd(s).getTime() && remaining > 0,
  };
}

/** " ₹200 has been refunded." — nothing for a free booking. */
const refundNote = (s, where = '') => (parseFloat(s.amount_paid) > 0 ? ` ₹${parseFloat(s.amount_paid)} has been refunded${where}.` : '');

/** Refunds the user and gives the coupon back. Must run inside tx (client). */
async function refundBooking(client, s, reason) {
  const amount = parseFloat(s.amount_paid);
  if (amount > 0) {
    await refund(client, {
      userId: s.user_id, amount, referenceType: 'scheduled_session', referenceId: s.id,
      description: `Refund: ${typeLabel(s.type).toLowerCase()} session ${s.booking_no || ''} (${reason})`.trim(),
    });
  }
  await coupons.release(client, { couponId: s.coupon_id, userId: s.user_id });
  await client.query('UPDATE scheduled_sessions SET refunded_amount = $2, refunded_at = NOW() WHERE id = $1', [s.id, amount]);
}

/**
 * Pays the professional for a booking and marks it completed (once: guarded by the status change).
 * The professional's share is on the full price; any coupon discount is borne by the platform.
 */
async function completeSession(id, { actorType = 'system', actorId = null, note = null } = {}) {
  const done = await tx(db, async (client) => {
    const r = await client.query(
      `UPDATE scheduled_sessions SET status = 'completed', completed_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND status IN ('assigned', 'in_progress') AND professional_id IS NOT NULL
       RETURNING *`,
      [id]
    );
    if (!r.rows.length) return null;
    const s = r.rows[0];
    const earning = Math.round(parseFloat(s.price) * s.professional_share_percent) / 100;
    await client.query('UPDATE scheduled_sessions SET professional_earning = $2 WHERE id = $1', [id, earning]);
    await client.query('UPDATE professionals SET wallet_balance = wallet_balance + $1 WHERE id = $2', [earning, s.professional_id]);
    if (s.consultation_id) {
      await client.query(
        `UPDATE consultations SET professional_earning = $2, platform_fee = $3, total_amount = $4, user_wallet_deducted = $4, coupon_discount = $5
         WHERE id = $1`,
        [s.consultation_id, earning, Math.round((parseFloat(s.amount_paid) - earning) * 100) / 100, s.amount_paid, s.discount]
      );
    }
    await addEvent(client, id, 'completed', actorType, actorId, note);
    return { ...s, professional_earning: earning };
  });
  if (done) {
    await broadcast(id);
    sendPush([done.user_id], 'Session completed', `Your ${typeLabel(done.type).toLowerCase()} session is complete. Thank you!`, { type: 'scheduled_session', session_id: id });
    const a = await db.query('SELECT user_id FROM professionals WHERE id = $1', [done.professional_id]);
    if (a.rows.length) sendPush([a.rows[0].user_id], 'Booked session completed',
      done.is_free || !(done.professional_earning > 0) ? 'Your free session is complete. Thank you!' : `₹${done.professional_earning} has been added to your earnings.`, { type: 'scheduled_session', session_id: id });
  }
  return done;
}

/** Cancels with a full refund. Returns the row or null if it could not be cancelled. */
async function cancelSession(id, { by, actorId = null, reason = null, allowedStatuses = ['open', 'assigned'] }) {
  const s = await tx(db, async (client) => {
    const r = await client.query(
      `UPDATE scheduled_sessions SET status = 'cancelled', cancelled_by = $2, cancel_reason = $3, updated_at = NOW()
       WHERE id = $1 AND status = ANY($4::text[]) RETURNING *`,
      [id, by, reason, allowedStatuses]
    );
    if (!r.rows.length) return null;
    await refundBooking(client, r.rows[0], 'cancelled');
    await addEvent(client, id, 'cancelled', by, actorId, reason);
    return r.rows[0];
  });
  if (s) {
    await broadcast(id, 'scheduled_session_removed');
    if (by !== 'user') {
      sendPush([s.user_id], 'Session cancelled', `Your ${typeLabel(s.type).toLowerCase()} session on ${fmtWhen(s.scheduled_at)} was cancelled.${refundNote(s, ' to your wallet')}`, { type: 'scheduled_session', session_id: id });
    }
    if (s.professional_id) {
      const a = await db.query('SELECT user_id FROM professionals WHERE id = $1', [s.professional_id]);
      if (a.rows.length) sendPush([a.rows[0].user_id], 'Booked session cancelled', `The ${typeLabel(s.type).toLowerCase()} session on ${fmtWhen(s.scheduled_at)} was cancelled.`, { type: 'scheduled_session', session_id: id });
    }
  }
  return s;
}

/**
 * Called by the billing engine when a booked session's consultation ends: adds the time used,
 * then completes the booking (all minutes used) or puts it back to "assigned" so it can be rejoined.
 */
async function onConsultationEnded(sessionId, secondsUsed) {
  const r = await db.query(
    `UPDATE scheduled_sessions SET used_seconds = used_seconds + $2, updated_at = NOW()
     WHERE id = $1 AND status = 'in_progress' RETURNING *`,
    [sessionId, Math.max(0, parseInt(secondsUsed, 10) || 0)]
  );
  const s = r.rows[0];
  if (!s) return;
  const remaining = s.duration_minutes * 60 - s.used_seconds;
  if (remaining <= COMPLETE_SLACK_SECONDS || Date.now() >= windowEnd(s).getTime()) {
    await completeSession(sessionId, { note: `${Math.ceil(s.used_seconds / 60)} min used` });
  } else {
    await db.query(`UPDATE scheduled_sessions SET status = 'assigned' WHERE id = $1 AND status = 'in_progress'`, [sessionId]);
    await addEvent(db, sessionId, 'paused', 'system', null, `${Math.ceil(remaining / 60)} min left. You can rejoin until ${fmtWhen(windowEnd(s))}.`);
    await broadcast(sessionId);
  }
}

/** Cron (every minute): reminders, expiry of unclaimed bookings, closing past slots. */
async function runScheduler() {
  try {
    // 1) Nobody applied before the start time → expired + refund
    const expired = await db.query(
      `SELECT id FROM scheduled_sessions WHERE status = 'open' AND scheduled_at <= NOW() LIMIT 100`
    );
    for (const row of expired.rows) {
      const s = await tx(db, async (client) => {
        const r = await client.query(
          `UPDATE scheduled_sessions SET status = 'expired', updated_at = NOW() WHERE id = $1 AND status = 'open' RETURNING *`, [row.id]
        );
        if (!r.rows.length) return null;
        await refundBooking(client, r.rows[0], 'no professional was available');
        await addEvent(client, row.id, 'expired', 'system', null, 'No professional took this session. Full refund issued.');
        return r.rows[0];
      });
      if (s) {
        await broadcast(row.id, 'scheduled_session_removed');
        sendPush([s.user_id], 'Session could not be arranged', `Sorry, no professional was available for your ${typeLabel(s.type).toLowerCase()} session on ${fmtWhen(s.scheduled_at)}.${refundNote(s)}`, { type: 'scheduled_session', session_id: s.id });
      }
    }

    // 2) Reminder 15 minutes before
    const soon = await db.query(
      `UPDATE scheduled_sessions SET reminder_sent = TRUE
       WHERE status = 'assigned' AND NOT reminder_sent AND scheduled_at <= NOW() + INTERVAL '15 minutes' AND scheduled_at > NOW() - INTERVAL '5 minutes'
       RETURNING id, user_id, professional_id, type, scheduled_at`
    );
    for (const s of soon.rows) {
      sendPush([s.user_id], 'Your session starts soon', `Your ${typeLabel(s.type).toLowerCase()} session starts at ${fmtWhen(s.scheduled_at)}. Open My Bookings to join.`, { type: 'scheduled_session', session_id: s.id });
      const a = await db.query('SELECT user_id FROM professionals WHERE id = $1', [s.professional_id]);
      if (a.rows.length) sendPush([a.rows[0].user_id], 'Booked session starts soon', `Please go online: your ${typeLabel(s.type).toLowerCase()} session starts at ${fmtWhen(s.scheduled_at)}.`, { type: 'scheduled_session', session_id: s.id });
    }

    // 3) Slot is over: used time → completed (professional paid); never joined → missed + refund
    const over = await db.query(
      `SELECT * FROM scheduled_sessions
       WHERE status = 'assigned' AND scheduled_at + make_interval(mins => duration_minutes + $1) <= NOW() LIMIT 100`,
      [GRACE_AFTER_MIN]
    );
    for (const s of over.rows) {
      if (s.used_seconds > 0) {
        await completeSession(s.id, { note: `${Math.ceil(s.used_seconds / 60)} min used` });
        continue;
      }
      const m = await tx(db, async (client) => {
        const r = await client.query(`UPDATE scheduled_sessions SET status = 'missed', updated_at = NOW() WHERE id = $1 AND status = 'assigned' RETURNING *`, [s.id]);
        if (!r.rows.length) return null;
        await refundBooking(client, r.rows[0], 'session did not take place');
        await addEvent(client, s.id, 'missed', 'system', null, 'The session did not take place. Full refund issued.');
        return r.rows[0];
      });
      if (m) {
        await broadcast(s.id);
        sendPush([m.user_id], 'Session missed', `Your ${typeLabel(m.type).toLowerCase()} session on ${fmtWhen(m.scheduled_at)} did not take place.${refundNote(m)}`, { type: 'scheduled_session', session_id: m.id });
      }
    }
  } catch (err) {
    console.error('[scheduler] error:', err.message);
  }
}

module.exports = {
  LIVE_STATUSES, setIo, addEvent, broadcast, getDetail, decorate, refundBooking, completeSession, cancelSession,
  onConsultationEnded, runScheduler, windowEnd, joinOpensAt, typeLabel, fmtWhen, sendPush,
};
