const router = require('express').Router();
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');

const APP_ID = process.env.AGORA_APP_ID || 'cfc5ddec9cdd48f09a301aba96991a25';
const APP_CERT = process.env.AGORA_APP_CERTIFICATE || '';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Who may do what on a channel:
//  - live session (channel = session id or its agora_channel): only the hosting
//    professional publishes; everyone else gets a subscriber (audience) token.
//  - consultation (channel = consultation id): only its client and professional,
//    both as publishers.
//  - anything else: refused.
async function channelRole(channel, userId) {
  const isUuid = UUID_RE.test(channel);
  const live = await db.query(
    `SELECT a.user_id AS host_user_id FROM live_sessions ls
       JOIN professionals a ON a.id = ls.professional_id
      WHERE ls.agora_channel = $1 ${isUuid ? 'OR ls.id = $1::uuid' : ''}
      LIMIT 1`,
    [channel]
  );
  if (live.rows.length) return live.rows[0].host_user_id === userId ? 'publisher' : 'subscriber';

  if (isUuid) {
    const c = await db.query(
      `SELECT c.user_id, a.user_id AS pro_user_id FROM consultations c
         JOIN professionals a ON a.id = c.professional_id
        WHERE c.id = $1`,
      [channel]
    );
    if (c.rows.length) {
      const { user_id, pro_user_id } = c.rows[0];
      return user_id === userId || pro_user_id === userId ? 'publisher' : null;
    }
  }
  return null;
}

router.get('/token', authenticate, async (req, res) => {
  const { channel, uid = 0 } = req.query;
  if (!channel) return res.status(400).json({ success: false, message: 'channel is required' });

  let role;
  try {
    role = await channelRole(String(channel), req.user.id);
  } catch (e) {
    console.error('Agora channel lookup error:', e.message);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
  if (!role) return res.status(403).json({ success: false, message: 'You are not allowed to join this channel' });

  let token = null;
  if (APP_CERT) {
    try {
      const { RtcTokenBuilder, RtcRole } = require('agora-access-token');
      // 4h: a token expiring mid-session would drop long calls / live sessions
      const expiry = Math.floor(Date.now() / 1000) + 4 * 3600;
      const rtcRole = role === 'publisher' ? RtcRole.PUBLISHER : RtcRole.SUBSCRIBER;
      token = RtcTokenBuilder.buildTokenWithUid(APP_ID, APP_CERT, channel, parseInt(uid), rtcRole, expiry);
    } catch (e) {
      console.error('Agora token error:', e.message);
    }
  }

  res.json({ success: true, token, app_id: APP_ID, channel, uid: parseInt(uid), role });
});

module.exports = router;
