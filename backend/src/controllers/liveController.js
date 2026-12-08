const db = require('../config/database');
const { clientNameSql, clientAvatarSql } = require('../utils/anonymity');
const { detectContactInfo, blockedMessageText } = require('../utils/contactFilter');
const admin = require('firebase-admin');

// Both apps (com.arpitvarta.user and com.arpitvarta.pro) are in the same
// Firebase project, so a single Admin SDK instance handles FCM for both.
// Set FIREBASE_SERVICE_ACCOUNT to the service account JSON for the arpitvarta-pro project.
// FIREBASE_SERVICE_ACCOUNT_PROFESSIONAL is kept as a fallback for the professional tokens.
let userAppFcm = null;
let professionalAppFcm = null;

if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  try {
    const userApp = admin.initializeApp(
      { credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) },
      'user_app'
    );
    userAppFcm = userApp.messaging();
    // If no separate professional key, reuse the same FCM instance (same Firebase project)
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_PROFESSIONAL) {
      professionalAppFcm = userAppFcm;
    }
  } catch (e) {
    console.warn('Firebase user app not configured — push notifications disabled:', e.message);
  }
}

if (process.env.FIREBASE_SERVICE_ACCOUNT_PROFESSIONAL) {
  try {
    const professionalApp = admin.initializeApp(
      { credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_PROFESSIONAL)) },
      'professional_app'
    );
    professionalAppFcm = professionalApp.messaging();
  } catch (e) {
    console.warn('Firebase professional app not configured — professional push notifications disabled:', e.message);
  }
}

const _channelIdByApp = {
  user_app: 'arpitvarta_high_importance',
  professional_app: 'arpitvarta_pro_high_importance',
};

async function _sendToTokens(messagingInstance, tokenList, title, body, data, appLabel, opts = {}) {
  if (!messagingInstance || !tokenList.length) {
    console.log(`[FCM][${appLabel}] Skipping — no instance or no tokens (tokens=${tokenList.length}, instance=${!!messagingInstance})`);
    return 0;
  }
  // The professional app can pick its ringtone per request type (its own Android channels)
  const channelId = (appLabel === 'professional_app' && opts.professionalChannelId) || _channelIdByApp[appLabel] || 'arpitvarta_high_importance';
  const sound = appLabel === 'professional_app' && opts.silent ? undefined : 'default';
  const stringData = {};
  for (const [k, v] of Object.entries({ ...data })) {
    stringData[k] = v == null ? '' : String(v);
  }
  const payload = {
    tokens: tokenList,
    notification: { title, body },
    data: stringData,
    android: { priority: 'high', notification: { channelId, priority: 'high', ...(sound ? { sound } : {}) } },
    apns: { payload: { aps: { ...(sound ? { sound } : {}), contentAvailable: true } } },
  };
  console.log(`[FCM][${appLabel}] Sending to ${tokenList.length} token(s): title="${title}" data=${JSON.stringify(stringData)}`);
  try {
    const result = await messagingInstance.sendEachForMulticast(payload);
    console.log(`[FCM][${appLabel}] Result: successCount=${result.successCount} failureCount=${result.failureCount}`);
    const staleTokens = [];
    result.responses.forEach((r, i) => {
      if (r.success) {
        console.log(`[FCM][${appLabel}] token[${i}] OK — messageId=${r.messageId}`);
      } else {
        console.error(`[FCM][${appLabel}] token[${i}] FAILED — code=${r.error?.code} msg=${r.error?.message}`);
        // Remove tokens FCM says are invalid/unregistered
        const code = r.error?.code || '';
        if (code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token' ||
            code === 'messaging/invalid-argument') {
          staleTokens.push(tokenList[i]);
        }
      }
    });
    if (staleTokens.length) {
      await db.query('DELETE FROM push_tokens WHERE token = ANY($1)', [staleTokens]);
      console.log(`[FCM][${appLabel}] Removed ${staleTokens.length} stale token(s) from DB`);
    }
    return result.successCount;
  } catch (err) {
    console.error(`[FCM][${appLabel}] sendEachForMulticast threw:`, err.message || err);
    return 0;
  }
}

// Push to raw push_tokens rows ({ token, app_type }), each through its own app's
// Firebase instance, 500 tokens per request. Used by the admin broadcast/segment
// sends and approve/reject. Returns how many devices FCM accepted.
async function sendPushToTokenRows(rows, title, body, data = {}) {
  if (!userAppFcm && !professionalAppFcm) {
    throw new Error('Push notifications are not configured (FIREBASE_SERVICE_ACCOUNT missing)');
  }
  const byApp = { user_app: [], professional_app: [] };
  for (const r of rows) {
    (r.app_type === 'professional_app' ? byApp.professional_app : byApp.user_app).push(r.token);
  }
  let delivered = 0;
  for (const [appLabel, list] of Object.entries(byApp)) {
    const instance = appLabel === 'professional_app' ? professionalAppFcm : userAppFcm;
    for (let i = 0; i < list.length; i += 500) {
      delivered += await _sendToTokens(instance, list.slice(i, i + 500), title, body, data, appLabel);
    }
  }
  return delivered;
}

async function sendPushNotification(userIds, title, body, data = {}, opts = {}) {
  const type = data.type || 'general';
  console.log(`[FCM] sendPushNotification: userIds=${JSON.stringify(userIds)} title="${title}" type=${type}`);

  // Always persist to DB so users see it in the notifications screen
  try {
    await Promise.all(userIds.map(uid =>
      db.query(
        'INSERT INTO user_notifications (user_id, title, body, type, data) VALUES ($1, $2, $3, $4, $5)',
        [uid, title, body, type, data]
      )
    ));
  } catch (err) {
    console.error('Notification DB insert error:', err);
  }

  if (!userAppFcm && !professionalAppFcm) {
    console.warn('[FCM] Both FCM instances are null — push skipped. Check FIREBASE_SERVICE_ACCOUNT env vars.');
    return;
  }

  try {
    const tokens = await db.query(
      'SELECT user_id, token, app_type FROM push_tokens WHERE user_id = ANY($1)',
      [userIds]
    );
    console.log(`[FCM] Found ${tokens.rows.length} token(s) in DB for userIds=${JSON.stringify(userIds)}`);
    tokens.rows.forEach(r => console.log(`[FCM]   user=${r.user_id} app_type=${r.app_type} token=${r.token.substring(0, 20)}...`));

    if (!tokens.rows.length) {
      console.warn('[FCM] No tokens found — notification not sent via FCM (stored in DB only)');
      return;
    }

    const userTokens = tokens.rows.filter(r => r.app_type === 'user_app').map(r => r.token);
    const professionalTokens = tokens.rows.filter(r => r.app_type === 'professional_app').map(r => r.token);
    console.log(`[FCM] userTokens=${userTokens.length} professionalTokens=${professionalTokens.length}`);

    await Promise.all([
      _sendToTokens(userAppFcm, userTokens, title, body, data, 'user_app'),
      _sendToTokens(professionalAppFcm, professionalTokens, title, body, data, 'professional_app', opts),
    ]);
  } catch (err) {
    console.error('[FCM] sendPushNotification error:', err);
  }
}

// Live Sessions
// ?mine=1 → only the caller's own sessions (the professional's management screens).
// Every row carries is_mine so clients never offer host controls on someone else's session.
exports.getLiveSessions = async (req, res) => {
  try {
    const mine = req.query.mine === '1' || req.query.mine === 'true';
    const result = await db.query(`
      SELECT ls.*, a.display_name as professional_name, a.specializations, u.avatar_url,
             (a.user_id = $1) AS is_mine
      FROM live_sessions ls
      JOIN professionals a ON ls.professional_id = a.id
      JOIN users u ON a.user_id = u.id
      WHERE ${mine ? 'a.user_id = $1' : "ls.status IN ('scheduled','live','ended')"}
      ORDER BY CASE ls.status WHEN 'live' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
               ${mine ? 'ls.created_at DESC' : 'ls.scheduled_at ASC'}
      LIMIT ${mine ? 50 : 20}
    `, [req.user.id]);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.createLiveSession = async (req, res) => {
  try {
    const { title, description, thumbnail_url, scheduled_at } = req.body;

    const proResult = await db.query('SELECT id FROM professionals WHERE user_id = $1', [req.user.id]);
    if (!proResult.rows.length) return res.status(403).json({ success: false, message: 'Not a professional' });

    const channel = `live_${proResult.rows[0].id}_${Date.now()}`;
    const result = await db.query(`
      INSERT INTO live_sessions (professional_id, title, description, thumbnail_url, agora_channel, scheduled_at)
      VALUES ($1, $2, $3, $4, $5, $6) RETURNING *
    `, [proResult.rows[0].id, title, description, thumbnail_url, channel, scheduled_at || new Date()]);

    // Notify followers
    const session = result.rows[0];
    const followers = await db.query('SELECT DISTINCT user_id FROM user_bookmarks WHERE content_type = $1', ['professional']);
    if (followers.rows.length) {
      const userIds = followers.rows.map(r => r.user_id);
      await sendPushNotification(userIds, `🔴 ${req.user.name} is going Live!`, title, { session_id: session.id, type: 'live_started' });
    }

    res.status(201).json({ success: true, data: session });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Only the hosting professional may start/end their own session
const ownSessionFilter = `professional_id = (SELECT id FROM professionals WHERE user_id = $2)`;

exports.startLiveSession = async (req, res) => {
  try {
    const result = await db.query(`
      UPDATE live_sessions SET status = 'live', started_at = NOW()
      WHERE id = $1 AND ${ownSessionFilter} AND status = 'scheduled' RETURNING *
    `, [req.params.id, req.user.id]);

    const session = result.rows[0];
    if (!session) return res.status(404).json({ success: false, message: 'Live session not found or already started' });

    // Push to all users when live session actually starts
    const allUsers = await db.query('SELECT DISTINCT user_id FROM push_tokens');
    if (allUsers.rows.length) {
      const userIds = allUsers.rows.map(r => r.user_id);
      await sendPushNotification(
        userIds,
        '🔴 Live Session Started!',
        session.title,
        { type: 'live_started', session_id: session.id }
      );
    }

    res.json({ success: true, data: session });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.endLiveSession = async (req, res) => {
  try {
    const result = await db.query(`
      UPDATE live_sessions SET
        status = 'ended',
        ended_at = NOW(),
        duration_seconds = EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER
      WHERE id = $1 AND ${ownSessionFilter} AND status IN ('scheduled', 'live') RETURNING *
    `, [req.params.id, req.user.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Live session not found or already ended' });
    // Tell everyone watching so their screens close instead of freezing
    req.io?.to(`live:${req.params.id}`).emit('live_ended', { session_id: req.params.id });
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Community
exports.getCommunityPosts = async (req, res) => {
  try {
    const { category, page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;

    let query = `
      SELECT cp.*, ${clientNameSql('u')} as author_name, ${clientAvatarSql('u')} as author_avatar,
             a.display_name as professional_name, a.profession_title as professional_title, a.is_verified,
             EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id = cp.id AND pl.user_id = $1) AS is_liked
      FROM community_posts cp
      JOIN users u ON cp.user_id = u.id
      LEFT JOIN professionals a ON cp.professional_id = a.id
      WHERE (cp.status = 'approved' OR cp.user_id = $1)
    `;
    const params = [req.user.id];

    if (category) { query += ` AND cp.category = $${params.length + 1}`; params.push(category); }

    query += ` ORDER BY cp.is_pinned DESC, cp.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.createPost = async (req, res) => {
  try {
    const { category, media_url, media_type } = req.body;
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content && !media_url) return res.status(400).json({ success: false, message: 'Write something to post' });
    if (content.length > 2000) return res.status(400).json({ success: false, message: 'Post is too long (max 2000 characters)' });
    // Same rule as chat: no phone numbers / email addresses in public posts
    const contact = detectContactInfo(content);
    if (contact.blocked) return res.status(400).json({ success: false, code: 'contact_sharing', message: blockedMessageText(contact.detected) });
    const pro = await db.query('SELECT id FROM professionals WHERE user_id = $1', [req.user.id]);
    const result = await db.query(`
      INSERT INTO community_posts (user_id, professional_id, content, category, media_url, media_type, status)
      VALUES ($1, $2, $3, $4, $5, $6, 'pending') RETURNING *
    `, [req.user.id, pro.rows[0]?.id || null, content, category, media_url, media_type]);

    const post = result.rows[0];
    res.status(201).json({ success: true, data: post });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.deletePost = async (req, res) => {
  try {
    const result = await db.query(
      'DELETE FROM community_posts WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.post_id, req.user.id]
    );
    if (!result.rows.length) return res.status(403).json({ success: false, message: 'Not found or unauthorized' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.toggleLike = async (req, res) => {
  try {
    const { post_id } = req.params;
    const existing = await db.query('SELECT 1 FROM post_likes WHERE user_id = $1 AND post_id = $2', [req.user.id, post_id]);

    if (existing.rows.length) {
      await db.query('DELETE FROM post_likes WHERE user_id = $1 AND post_id = $2', [req.user.id, post_id]);
      await db.query('UPDATE community_posts SET likes_count = likes_count - 1 WHERE id = $1', [post_id]);
      res.json({ success: true, liked: false });
    } else {
      await db.query('INSERT INTO post_likes (user_id, post_id) VALUES ($1, $2)', [req.user.id, post_id]);
      await db.query('UPDATE community_posts SET likes_count = likes_count + 1 WHERE id = $1', [post_id]);
      res.json({ success: true, liked: true });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getComments = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT pc.*, ${clientNameSql('u')} as user_name, ${clientAvatarSql('u')} as user_avatar
      FROM post_comments pc JOIN users u ON pc.user_id = u.id
      WHERE pc.post_id = $1 ORDER BY pc.created_at ASC
    `, [req.params.post_id]);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.addComment = async (req, res) => {
  try {
    const result = await db.query(
      'INSERT INTO post_comments (post_id, user_id, content) VALUES ($1, $2, $3) RETURNING *',
      [req.params.post_id, req.user.id, req.body.content]
    );
    await db.query('UPDATE community_posts SET comments_count = comments_count + 1 WHERE id = $1', [req.params.post_id]);
    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Notifications
exports.getNotifications = async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM user_notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
      [req.user.id]
    );
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.markAllRead = async (req, res) => {
  try {
    await db.query('UPDATE user_notifications SET is_read = true WHERE user_id = $1', [req.user.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.registerPushToken = async (req, res) => {
  try {
    const { token, platform, app_type = 'user_app' } = req.body;
    if (!token) return res.status(400).json({ success: false, message: 'Token required' });
    if (!['user_app', 'professional_app'].includes(app_type)) {
      return res.status(400).json({ success: false, message: "app_type must be 'user_app' or 'professional_app'" });
    }

    // Remove all old tokens for this user+app_type, then insert fresh
    await db.query('DELETE FROM push_tokens WHERE user_id = $1 AND app_type = $2', [req.user.id, app_type]);
    await db.query(
      `INSERT INTO push_tokens (user_id, token, platform, app_type)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, token, app_type) DO UPDATE SET platform = $3`,
      [req.user.id, token, platform, app_type]
    );
    console.log(`[PUSH TOKEN] Registered for user=${req.user.id} app_type=${app_type} token=${token.substring(0, 20)}...`);
    res.json({ success: true });
  } catch (err) {
    console.error('[PUSH TOKEN] DB error:', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

module.exports.sendPushNotification = sendPushNotification;
module.exports.sendPushToTokenRows = sendPushToTokenRows;
