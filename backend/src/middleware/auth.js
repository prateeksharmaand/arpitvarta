const jwt = require('jsonwebtoken');
const db = require('../config/database');

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const result = await db.query('SELECT id, email, name, subscription_plan, role, is_banned, hold_until FROM users WHERE id = $1', [decoded.userId]);
    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, message: 'User not found' });
    }
    if (result.rows[0].is_banned) {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        message: 'Your account has been locked. Please contact support@arpitvarta.com for assistance.',
      });
    }

    req.user = result.rows[0];
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
};

/** Sets req.user when a valid token is sent; carries on as a guest otherwise. */
const optionalAuthenticate = async (req, _res, next) => {
  try {
    const h = req.headers.authorization;
    if (h && h.startsWith('Bearer ')) {
      const decoded = jwt.verify(h.split(' ')[1], process.env.JWT_SECRET);
      const r = await db.query('SELECT id, email, name, role, is_banned FROM users WHERE id = $1', [decoded.userId]);
      if (r.rows.length && !r.rows[0].is_banned) req.user = r.rows[0];
    }
  } catch { /* guest */ }
  next();
};

const requirePremium = (req, res, next) => {
  if (req.user.subscription_plan === 'free') {
    return res.status(403).json({ success: false, message: 'Premium subscription required' });
  }
  next();
};

module.exports = { authenticate, optionalAuthenticate, requirePremium };
// Older name used by the categories/dashboard routes
module.exports.optionalAuth = optionalAuthenticate;
