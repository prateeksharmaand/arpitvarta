const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { uploadUrl } = require('../utils/publicUrl');
const { clientName } = require('../utils/anonymity');

// Up to 10 existing, active category ids (the professional services a user is looking for).
async function cleanInterests(raw) {
  if (!Array.isArray(raw)) return null;
  const ids = [...new Set(raw.map(v => parseInt(v, 10)).filter(n => Number.isInteger(n) && n > 0))].slice(0, 10);
  if (!ids.length) return [];
  const r = await db.query('SELECT id FROM categories WHERE id = ANY($1::int[]) AND is_active', [ids]);
  const valid = new Set(r.rows.map(x => x.id));
  return ids.filter(id => valid.has(id));
}

const PROFILE_COLUMNS = `id, email, name, avatar_url, phone, gender, date_of_birth, city, role,
  subscription_plan, created_at, must_change_password, anonymous_mode, interest_category_ids`;

function generateToken(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '30d' });
}

exports.register = async (req, res) => {
  try {
    const { email, password, name, phone, gender, date_of_birth, city } = req.body;
    // 'professional' = signing up in the professional app (no client wallet credit)
    const asProfessional = req.body.account_type === 'professional';
    const interests = (await cleanInterests(req.body.interest_category_ids)) || [];

    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ success: false, message: 'Email already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await db.query(
      `INSERT INTO users (email, password_hash, name, phone, gender, date_of_birth, city, interest_category_ids)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, email, name, phone, gender, date_of_birth, city, role, subscription_plan, created_at,
                 anonymous_mode, interest_category_ids`,
      [email, passwordHash, name, phone || null, gender || null, date_of_birth || null, city || null, interests]
    );
    await db.query('INSERT INTO wallets (user_id, balance) VALUES ($1, 0) ON CONFLICT DO NOTHING', [result.rows[0].id]);

    const user = result.rows[0];
    const token = generateToken(user.id);

    // Testing: credit the new user's wallet (see walletController.grantTestCredit)
    if (!asProfessional) await require('./walletController').grantTestCredit(user.id);

    res.status(201).json({ success: true, data: { user, token } });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password, login_as = 'user' } = req.body;

    const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    if (user.is_banned) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been locked. Please contact support@arpitvarta.com for assistance.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    // Role-based access control
    if (login_as === 'admin') {
      if (user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Access denied. Admin credentials required.' });
      }
    } else if (login_as === 'professional') {
      const proCheck = await db.query('SELECT id, is_banned FROM professionals WHERE user_id = $1', [user.id]);
      // Professionals sign up in the app themselves: an account that has not
      // submitted its professional profile yet may sign in to finish it.
      if (!proCheck.rows.length && user.role !== 'user') {
        return res.status(403).json({ success: false, message: 'No professional account found for this email.' });
      }
      if (proCheck.rows[0]?.is_banned) {
        return res.status(403).json({
          success: false,
          message: 'Your account has been banned by admin. Please contact support@arpitvarta.com for assistance.',
          code: 'ACCOUNT_BANNED',
        });
      }
    } else {
      // login_as === 'user'
      if (user.role === 'admin') {
        return res.status(403).json({ success: false, message: 'Admin accounts must use the admin portal.' });
      }
      if (user.role === 'professional') {
        return res.status(403).json({ success: false, message: 'Professional accounts must use the professional portal.' });
      }
    }

    const token = generateToken(user.id);
    delete user.password_hash;

    res.json({ success: true, data: { user, token } });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getProfile = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT ${PROFILE_COLUMNS} FROM users WHERE id = $1`,
      [req.user.id]
    );
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const { name, phone, gender, date_of_birth, city, avatar_url } = req.body;
    if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100)) {
      return res.status(400).json({ success: false, message: 'Name must be 2–100 characters' });
    }
    const { bio } = req.body;
    if (bio !== undefined && (typeof bio !== 'string' || bio.length > 2000)) {
      return res.status(400).json({ success: false, message: 'Bio must be text up to 2000 characters' });
    }

    // Only change the fields the client actually sent (a partial update such as
    // the professional app's {bio} used to null out everything else and fail).
    const sets = [];
    const params = [];
    const set = (col, val) => { params.push(val); sets.push(`${col}=$${params.length}`); };
    if (name !== undefined) set('name', name.trim());
    if (phone !== undefined) set('phone', phone || null);
    if (gender !== undefined) set('gender', gender || null);
    if (date_of_birth !== undefined) set('date_of_birth', date_of_birth || null);
    if (city !== undefined) set('city', city || null);
    if (avatar_url) set('avatar_url', avatar_url);
    if (req.body.anonymous_mode !== undefined) {
      if (typeof req.body.anonymous_mode !== 'boolean') return res.status(400).json({ success: false, message: 'anonymous_mode must be true or false' });
      set('anonymous_mode', req.body.anonymous_mode);
    }
    if (req.body.interest_category_ids !== undefined) {
      const interests = await cleanInterests(req.body.interest_category_ids);
      if (interests === null) return res.status(400).json({ success: false, message: 'interest_category_ids must be a list' });
      set('interest_category_ids', interests);
    }
    if (sets.length) {
      params.push(req.user.id);
      await db.query(`UPDATE users SET ${sets.join(', ')}, updated_at=NOW() WHERE id=$${params.length}`, params);
    }
    // The professional app edits its public bio through this same endpoint
    if (bio !== undefined) {
      await db.query('UPDATE professionals SET bio=$1 WHERE user_id=$2', [bio.trim(), req.user.id]);
    }
    const result = await db.query(
      `SELECT ${PROFILE_COLUMNS} FROM users WHERE id=$1`,
      [req.user.id]
    );

    // Open sockets keep the name they connected with: switch them to the alias
    // (or back) now so the next consultation request already uses it.
    if (req.body.anonymous_mode !== undefined && req.io) {
      const u = result.rows[0];
      for (const sock of req.io.sockets.sockets.values()) {
        if (sock.user?.id === u.id) {
          sock.user.name = clientName(u);
          sock.user.is_anonymous = u.anonymous_mode;
        }
      }
      // Switched during a chat or call: the professional's open screen changes too
      const live = await db.query(
        `SELECT c.id, a.user_id AS pro_user_id FROM consultations c JOIN professionals a ON a.id = c.professional_id
         WHERE c.user_id = $1 AND c.status IN ('queued', 'active')`,
        [u.id]
      ).catch(() => ({ rows: [] }));
      for (const c of live.rows) {
        req.io.to(`user:${c.pro_user_id}`).emit('client_identity', {
          consultation_id: c.id, user_id: u.id, name: clientName(u), is_anonymous: u.anonymous_mode,
        });
      }
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.uploadAvatar = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });

    const avatarUrl = uploadUrl('avatars', req.file.filename);

    await db.query('UPDATE users SET avatar_url=$1, updated_at=NOW() WHERE id=$2', [avatarUrl, req.user.id]);
    // Keep professionals table in sync so a.* returns the correct avatar
    await db.query('UPDATE professionals SET avatar_url=$1 WHERE user_id=$2', [avatarUrl, req.user.id]);

    res.json({ success: true, avatar_url: avatarUrl });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) {
      return res.status(400).json({ success: false, message: 'Both current and new password are required' });
    }
    if (new_password.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }
    if (new_password === current_password) {
      return res.status(400).json({ success: false, message: 'New password must be different from the current one' });
    }

    const result = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const isMatch = await bcrypt.compare(current_password, result.rows[0].password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });
    }

    const newHash = await bcrypt.hash(new_password, 10);
    await db.query(
      'UPDATE users SET password_hash = $1, must_change_password = FALSE WHERE id = $2',
      [newHash, req.user.id]
    );

    res.json({ success: true, message: 'Password changed successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ── Forgot password (email code) ─────────────────────────────────────────────
const crypto = require('crypto');
const RESET_TTL_MIN = 15;
const RESET_MAX_ATTEMPTS = 5;
const hashResetCode = (userId, code) => crypto.createHash('sha256').update(`${userId}:${code}`).digest('hex');

/** POST /api/auth/forgot-password {email} — always the same answer, so it cannot be used to
 * find out which emails have accounts. Sends a 6-digit code to a real account (at most once a minute). */
exports.forgotPassword = async (req, res) => {
  const generic = { success: true, message: 'If an account exists for this email, we have sent a 6-digit code to it.' };
  try {
    const r = await db.query('SELECT id, name, email FROM users WHERE email = $1', [req.body.email]);
    const u = r.rows[0];
    if (!u) return res.json(generic);
    const recent = await db.query(`SELECT 1 FROM password_resets WHERE user_id = $1 AND created_at > NOW() - INTERVAL '60 seconds' LIMIT 1`, [u.id]);
    if (recent.rows.length) return res.json(generic);
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await db.query('UPDATE password_resets SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [u.id]); // older codes stop working
    await db.query(`INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES ($1, $2, NOW() + make_interval(mins => $3))`, [u.id, hashResetCode(u.id, code), RESET_TTL_MIN]);
    try {
      await require('../utils/mailer').sendPasswordResetCode({ to: u.email, name: u.name, code });
    } catch (mailErr) {
      console.error('[forgot-password] email failed:', mailErr.message);
      return res.status(502).json({ success: false, message: 'We could not send the email right now. Please try again in a few minutes.' });
    }
    res.json(generic);
  } catch (err) {
    console.error('forgotPassword:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/** POST /api/auth/reset-password {email, code, new_password} */
exports.resetPassword = async (req, res) => {
  const bad = (message) => res.status(400).json({ success: false, message });
  try {
    const { email, code, new_password: pw } = req.body;
    if (typeof pw !== 'string' || pw.length < 6) return bad('Password must be at least 6 characters');
    const u = (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0];
    if (!u) return bad('That code is not valid. Request a new one.');
    const r = await db.query(
      `SELECT id, code_hash, attempts FROM password_resets
       WHERE user_id = $1 AND used_at IS NULL AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1`,
      [u.id]
    );
    const row = r.rows[0];
    if (!row || row.attempts >= RESET_MAX_ATTEMPTS) return bad('This code has expired or was tried too many times. Request a new one.');
    const ok = /^\d{6}$/.test(String(code || '')) && crypto.timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hashResetCode(u.id, String(code))));
    if (!ok) {
      await db.query('UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1', [row.id]);
      const left = RESET_MAX_ATTEMPTS - row.attempts - 1;
      return bad(left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code is not right. Request a new one.');
    }
    const hash = await bcrypt.hash(pw, 10);
    await db.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [hash, u.id]);
    await db.query('UPDATE password_resets SET used_at = NOW() WHERE id = $1', [row.id]);
    res.json({ success: true, message: 'Your password has been changed. Sign in with your new password.' });
  } catch (err) {
    console.error('resetPassword:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
