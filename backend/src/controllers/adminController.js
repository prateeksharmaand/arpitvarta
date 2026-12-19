const db = require('../config/database');
const { recordPresence } = require('../utils/presenceLog');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// ─── Auth ─────────────────────────────────────────────────────────────────────

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    let user = null;
    let isSubAdmin = false;

    const adminResult = await db.query(
      "SELECT id, email, name, password_hash, role FROM users WHERE email = $1 AND role = 'admin'",
      [email]
    );
    if (adminResult.rows.length) {
      user = adminResult.rows[0];
    } else {
      const subAdminResult = await db.query(
        "SELECT id, email, name, password_hash, permissions, is_active FROM sub_admins WHERE email = $1 AND is_active = TRUE",
        [email]
      );
      if (subAdminResult.rows.length) {
        user = subAdminResult.rows[0];
        isSubAdmin = true;
      }
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ success: false, message: 'Invalid credentials' });

    const tokenPayload = isSubAdmin ? { subAdminId: user.id, type: 'subadmin' } : { userId: user.id, type: 'admin' };
    const token = jwt.sign(tokenPayload, process.env.JWT_SECRET, { expiresIn: '7d' });

    const adminData = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: isSubAdmin ? 'subadmin' : 'superadmin',
    };
    if (isSubAdmin) {
      adminData.permissions = user.permissions;
    }

    res.json({ success: true, data: { token, admin: adminData } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Dashboard ────────────────────────────────────────────────────────────────

exports.getDashboardStats = async (req, res) => {
  try {
    const [users, professionals, consultations, wallet, pending, dau, mau, revenue] = await Promise.all([
      db.query("SELECT COUNT(*) FROM users WHERE role = 'user'"),
      db.query("SELECT COUNT(*) FROM professionals WHERE status = 'approved'"),
      db.query('SELECT COUNT(*) FROM consultations'),
      db.query('SELECT COALESCE(SUM(balance),0) AS total FROM wallets'),
      db.query("SELECT COUNT(*) FROM professionals WHERE status = 'pending'"),
      db.query("SELECT COUNT(DISTINCT user_id) FROM wallet_transactions WHERE created_at > NOW() - INTERVAL '1 day'"),
      db.query("SELECT COUNT(DISTINCT user_id) FROM wallet_transactions WHERE created_at > NOW() - INTERVAL '30 days'"),
      db.query(`
        SELECT
          COALESCE(SUM(amount) FILTER (WHERE type = 'credit'), 0) AS total_revenue,
          COALESCE(SUM(amount) FILTER (WHERE type = 'credit' AND created_at > NOW() - INTERVAL '30 days'), 0) AS revenue_this_month
        FROM wallet_transactions
      `),
    ]);

    const byCategory = await db.query(`
      SELECT c.name, c.icon, COUNT(DISTINCT p.id) AS professionals, COUNT(co.id) AS consultations
      FROM categories c
      LEFT JOIN professionals p ON p.category_id = c.id AND p.status = 'approved'
      LEFT JOIN consultations co ON co.professional_id = p.id
      GROUP BY c.id ORDER BY consultations DESC, professionals DESC
    `);

    const dauChart = await db.query(`
      SELECT DATE(created_at) AS date, COUNT(DISTINCT user_id) AS active_users
      FROM wallet_transactions
      WHERE created_at > NOW() - INTERVAL '30 days'
      GROUP BY DATE(created_at)
      ORDER BY date ASC
    `);

    const [byStatus, perMonth, recent, pendingWithdrawals] = await Promise.all([
      db.query('SELECT status, COUNT(*)::int AS count FROM consultations GROUP BY status ORDER BY count DESC'),
      db.query(`
        SELECT TO_CHAR(m.month, 'Mon YY') AS month, COALESCE(c.count, 0)::int AS consultations
        FROM generate_series(DATE_TRUNC('month', NOW()) - INTERVAL '5 months', DATE_TRUNC('month', NOW()), INTERVAL '1 month') AS m(month)
        LEFT JOIN (
          SELECT DATE_TRUNC('month', created_at) AS month, COUNT(*) AS count
          FROM consultations WHERE created_at >= DATE_TRUNC('month', NOW()) - INTERVAL '5 months'
          GROUP BY 1
        ) c ON c.month = m.month
        ORDER BY m.month
      `),
      db.query(`
        SELECT co.id, co.type, co.status, co.total_amount, co.duration_seconds, co.created_at,
               u.name AS user_name, p.display_name AS professional_name
        FROM consultations co
        LEFT JOIN users u ON u.id = co.user_id
        LEFT JOIN professionals p ON p.id = co.professional_id
        ORDER BY co.created_at DESC
        LIMIT 8
      `),
      db.query("SELECT COUNT(*)::int AS count FROM withdrawal_requests WHERE status IN ('pending','processing')"),
    ]);

    res.json({
      success: true,
      data: {
        total_users: parseInt(users.rows[0].count),
        active_professionals: parseInt(professionals.rows[0].count),
        total_consultations: parseInt(consultations.rows[0].count),
        wallet_balance_in_circulation: parseFloat(wallet.rows[0].total),
        pending_professionals: parseInt(pending.rows[0].count),
        by_category: byCategory.rows.map(r => ({ ...r, professionals: parseInt(r.professionals), consultations: parseInt(r.consultations) })),
        dau: parseInt(dau.rows[0].count),
        mau: parseInt(mau.rows[0].count),
        total_revenue: parseFloat(revenue.rows[0].total_revenue),
        revenue_this_month: parseFloat(revenue.rows[0].revenue_this_month),
        dau_chart: dauChart.rows,
        consultations_by_status: byStatus.rows,
        consultations_per_month: perMonth.rows,
        recent_consultations: recent.rows.map(r => ({ ...r, total_amount: parseFloat(r.total_amount || 0) })),
        pending_withdrawals: pendingWithdrawals.rows[0].count,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── User Management ──────────────────────────────────────────────────────────

exports.listUsers = async (req, res) => {
  try {
    const { page = 1, limit = 20, search, is_banned } = req.query;
    const offset = (page - 1) * limit;
    const params = [];
    let where = "WHERE u.role = 'user' AND NOT EXISTS (SELECT 1 FROM professionals a WHERE a.user_id = u.id)";

    if (search) {
      params.push(`%${search}%`);
      where += ` AND (u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`;
    }
    if (is_banned !== undefined) {
      params.push(is_banned === 'true');
      where += ` AND u.is_banned = $${params.length}`;
    }

    params.push(limit, offset);
    const result = await db.query(`
      SELECT u.id, u.name, u.email, u.phone, u.city, u.subscription_plan, u.is_banned, u.created_at,
             COALESCE(w.balance, 0) AS wallet_balance,
             (SELECT COUNT(*) FROM consultations c WHERE c.user_id = u.id) AS consultation_count
      FROM users u
      LEFT JOIN wallets w ON w.user_id = u.id
      ${where}
      ORDER BY u.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `, params);

    const countParams = params.slice(0, params.length - 2);
    const countResult = await db.query(`SELECT COUNT(*) FROM users u ${where}`, countParams);

    res.json({
      success: true,
      data: result.rows,
      total: parseInt(countResult.rows[0].count),
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getUser = async (req, res) => {
  try {
    const { id } = req.params;
    const [user, wallet, consultations] = await Promise.all([
      db.query('SELECT id, name, email, phone, gender, city, subscription_plan, is_banned, created_at FROM users WHERE id = $1', [id]),
      db.query('SELECT * FROM wallets WHERE user_id = $1', [id]),
      db.query(`
        SELECT c.*, a.display_name AS professional_name
        FROM consultations c
        JOIN professionals a ON c.professional_id = a.id
        WHERE c.user_id = $1
        ORDER BY c.created_at DESC LIMIT 20
      `, [id]),
    ]);

    if (!user.rows.length) return res.status(404).json({ success: false, message: 'User not found' });

    res.json({
      success: true,
      data: {
        ...user.rows[0],
        wallet: wallet.rows[0] || null,
        consultations: consultations.rows,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.banUser = async (req, res) => {
  try {
    const { id } = req.params;
    await db.query('UPDATE users SET is_banned = true WHERE id = $1', [id]);
    // Stop any running/queued consultation so a banned account isn't billed or served
    await req.io?.endConsultationsFor?.({ userId: id }, 'account_banned').catch(() => {});
    res.json({ success: true, message: 'User banned' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.unbanUser = async (req, res) => {
  try {
    const { id } = req.params;
    await db.query('UPDATE users SET is_banned = false WHERE id = $1', [id]);
    res.json({ success: true, message: 'User unbanned' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Professional Management ────────────────────────────────────────────────────

exports.listProfessionals = async (req, res) => {
  try {
    const { page = 1, limit = 20, status, category_id, search } = req.query;
    const offset = (page - 1) * limit;
    const params = [];
    let where = 'WHERE 1=1';

    if (category_id) { params.push(parseInt(category_id)); where += ` AND a.category_id = $${params.length}`; }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (a.display_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR a.profession_title ILIKE $${params.length})`;
    }

    if (status === 'banned') {
      where += ` AND a.is_banned = TRUE`;
    } else if (status) {
      params.push(status);
      where += ` AND a.status = $${params.length} AND (a.is_banned = FALSE OR a.is_banned IS NULL)`;
    }

    params.push(limit, offset);
    const result = await db.query(`
      SELECT a.*, u.name, u.email, u.phone, cat.name AS category_name, cat.icon AS category_icon,
             COALESCE((SELECT SUM(professional_earning) FROM consultations c WHERE c.professional_id = a.id AND c.status = 'completed'), 0) AS total_earnings
      FROM professionals a
      JOIN users u ON a.user_id = u.id
      LEFT JOIN categories cat ON cat.id = a.category_id
      ${where}
      ORDER BY a.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `, params);

    const countParams = params.slice(0, params.length - 2);
    const countResult = await db.query(`SELECT COUNT(*) FROM professionals a JOIN users u ON a.user_id = u.id ${where}`, countParams);

    res.json({
      success: true,
      data: result.rows,
      total: parseInt(countResult.rows[0].count),
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.approveProfessional = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query(
      "UPDATE professionals SET status = 'approved', is_verified = true WHERE id = $1 RETURNING user_id, display_name",
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Professional not found' });

    const { user_id, display_name } = result.rows[0];

    // Send FCM notification to the professional
    try {
      // Persist to notification inbox first, so it lands even if the push fails
      await persistNotifications(
        [user_id],
        '🎉 Profile Approved!',
        'Congratulations! Your professional profile has been approved. You can now go online and start accepting consultations.',
        'professional_approved',
        { type: 'professional_approved' }
      );
      const tokensRes = await db.query('SELECT token, app_type FROM push_tokens WHERE user_id = $1', [user_id]);
      if (tokensRes.rows.length) {
        await sendFCM(
          tokensRes.rows,
          '🎉 Profile Approved!',
          'Congratulations! Your professional profile has been approved. You can now go online and start accepting consultations.',
          { type: 'professional_approved' }
        );
      }
    } catch (notifErr) {
      console.error('FCM error (approve):', notifErr);
    }

    res.json({ success: true, message: 'Professional approved' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.rejectProfessional = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const result = await db.query(
      "UPDATE professionals SET status = 'rejected', rejection_reason = $2 WHERE id = $1 RETURNING user_id",
      [id, reason || null]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Professional not found' });

    const { user_id } = result.rows[0];

    // Send FCM notification to the professional
    try {
      const rejectMsg = reason
        ? `Your profile was not approved. Reason: ${reason}`
        : 'Your professional profile was not approved. Please contact support for more information.';
      await persistNotifications(
        [user_id],
        'Profile Not Approved',
        rejectMsg,
        'professional_rejected',
        { type: 'professional_rejected', reason: reason || '' }
      );
      const tokensRes = await db.query('SELECT token, app_type FROM push_tokens WHERE user_id = $1', [user_id]);
      if (tokensRes.rows.length) {
        await sendFCM(tokensRes.rows, 'Profile Not Approved', rejectMsg, { type: 'professional_rejected', reason: reason || '' });
      }
    } catch (notifErr) {
      console.error('FCM error (reject):', notifErr);
    }

    res.json({ success: true, message: 'Professional rejected' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Per-minute rates: positive rupees, capped to catch typos (e.g. 100000)
const MAX_RATE = 10000;
const badRate = (v) => v !== undefined && v !== null && v !== '' && !(Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= MAX_RATE);

exports.setProfessionalRates = async (req, res) => {
  try {
    const { id } = req.params;
    const { per_minute_rate_chat, per_minute_rate_call, per_minute_rate_video } = req.body;
    if ([per_minute_rate_chat, per_minute_rate_call, per_minute_rate_video].some(badRate)) {
      return res.status(400).json({ success: false, message: `Rates must be numbers between ₹1 and ₹${MAX_RATE} per minute` });
    }
    const updates = [];
    const params = [];

    if (per_minute_rate_chat !== undefined) { params.push(per_minute_rate_chat); updates.push(`per_minute_rate_chat = $${params.length}`); }
    if (per_minute_rate_call !== undefined) { params.push(per_minute_rate_call); updates.push(`per_minute_rate_call = $${params.length}`); }
    if (per_minute_rate_video !== undefined) { params.push(per_minute_rate_video); updates.push(`per_minute_rate_video = $${params.length}`); }

    if (!updates.length) return res.status(400).json({ success: false, message: 'No rates provided' });

    params.push(id);
    await db.query(`UPDATE professionals SET ${updates.join(', ')} WHERE id = $${params.length}`, params);
    res.json({ success: true, message: 'Rates updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.toggleProfessionalOnline = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query(
      'UPDATE professionals SET is_online = NOT is_online WHERE id = $1 RETURNING is_online',
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Professional not found' });
    await recordPresence(id, result.rows[0].is_online);
    res.json({ success: true, data: { is_online: result.rows[0].is_online } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.banProfessional = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const result = await db.query(
      `UPDATE professionals SET is_banned = TRUE, ban_reason = $1, is_online = FALSE, is_available = FALSE WHERE id = $2 RETURNING id, display_name`,
      [reason || null, id]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Professional not found' });
    await recordPresence(id, false);
    await req.io?.endConsultationsFor?.({ professionalId: id }, 'professional_banned').catch(() => {});
    res.json({ success: true, message: `${result.rows[0].display_name} has been banned` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.unbanProfessional = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query(
      `UPDATE professionals SET is_banned = FALSE, ban_reason = NULL WHERE id = $1 RETURNING id, display_name`,
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Professional not found' });
    res.json({ success: true, message: `${result.rows[0].display_name} has been unbanned` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getProfessionalEarnings = async (req, res) => {
  try {
    const { id } = req.params;
    const [summary, recent] = await Promise.all([
      db.query(`
        SELECT
          COALESCE(SUM(professional_earning), 0) AS total_earnings,
          COALESCE(SUM(professional_earning) FILTER (WHERE ended_at > NOW() - INTERVAL '30 days'), 0) AS earnings_this_month,
          COUNT(*) AS total_consultations
        FROM consultations
        WHERE professional_id = $1 AND status = 'completed'
      `, [id]),
      db.query(`
        SELECT id, type, status, started_at, ended_at, duration_seconds, professional_earning, total_amount
        FROM consultations
        WHERE professional_id = $1 AND status = 'completed'
        ORDER BY ended_at DESC LIMIT 20
      `, [id]),
    ]);

    res.json({ success: true, data: { summary: summary.rows[0], transactions: recent.rows } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Category Management ──────────────────────────────────────────────────────

exports.listCategories = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT c.*, COUNT(p.id) AS professional_count,
             COUNT(p.id) FILTER (WHERE p.status = 'pending') AS pending_count
      FROM categories c LEFT JOIN professionals p ON p.category_id = c.id
      GROUP BY c.id ORDER BY c.sort_order, c.name
    `);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

const slugify = (str) => String(str).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

exports.createCategory = async (req, res) => {
  try {
    const { name, slug, icon, description, sub_specialities, sort_order, is_active } = req.body;
    if (!name) return res.status(400).json({ success: false, message: 'name is required' });
    const result = await db.query(`
      INSERT INTO categories (name, slug, icon, description, sub_specialities, sort_order, is_active)
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *
    `, [name, slug ? slugify(slug) : slugify(name), icon || '💼', description || null,
        sub_specialities || [], parseInt(sort_order) || 0, is_active !== false]);
    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ success: false, message: 'A category with this slug already exists' });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const fields = ['name', 'slug', 'icon', 'description', 'sub_specialities', 'sort_order', 'is_active'];
    const updates = [];
    const params = [];
    for (const f of fields) {
      if (req.body[f] === undefined) continue;
      params.push(f === 'slug' ? slugify(req.body[f]) : req.body[f]);
      updates.push(`${f} = $${params.length}`);
    }
    if (!updates.length) return res.status(400).json({ success: false, message: 'No fields to update' });
    params.push(id);
    const result = await db.query(`UPDATE categories SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Category not found' });
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ success: false, message: 'A category with this slug already exists' });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const check = await db.query('SELECT COUNT(*) FROM professionals WHERE category_id = $1', [id]);
    if (parseInt(check.rows[0].count) > 0) {
      return res.status(400).json({ success: false, message: `Cannot delete — ${check.rows[0].count} professional(s) use this category. Deactivate it instead.` });
    }
    const result = await db.query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Category not found' });
    res.json({ success: true, message: 'Category deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.setProfessionalCategory = async (req, res) => {
  try {
    const { category_id } = req.body;
    const result = await db.query('UPDATE professionals SET category_id = $1 WHERE id = $2 RETURNING id', [category_id || null, req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Professional not found' });
    res.json({ success: true, message: 'Category updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Wallet & Transactions ────────────────────────────────────────────────────

exports.listTransactions = async (req, res) => {
  try {
    const { page = 1, limit = 20, type, user_id, gateway } = req.query;
    const offset = (page - 1) * limit;
    const params = [];
    let where = 'WHERE 1=1';

    if (type) { params.push(type); where += ` AND wt.type = $${params.length}`; }
    if (user_id) { params.push(user_id); where += ` AND wt.user_id = $${params.length}`; }
    if (gateway) { params.push(gateway); where += ` AND wt.payment_gateway = $${params.length}`; }

    params.push(limit, offset);
    const result = await db.query(`
      SELECT wt.*, u.name AS user_name, u.email AS user_email
      FROM wallet_transactions wt
      JOIN users u ON wt.user_id = u.id
      ${where}
      ORDER BY wt.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `, params);

    const countParams = params.slice(0, params.length - 2);
    const countResult = await db.query(`SELECT COUNT(*) FROM wallet_transactions wt ${where}`, countParams);

    res.json({
      success: true,
      data: result.rows,
      total: parseInt(countResult.rows[0].count),
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Wallet mutations run in one transaction with the wallet row locked, so
// concurrent admin actions (double clicks, two tabs) can't double-apply.
async function walletTx(fn) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const sendError = (res, err) => {
  if (err instanceof HttpError) return res.status(err.status).json({ success: false, message: err.message });
  console.error(err);
  return res.status(500).json({ success: false, message: 'Server error' });
};

exports.manualCredit = async (req, res) => {
  try {
    const { user_id, description } = req.body;
    const amount = Number(req.body.amount);
    if (!user_id || !Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'user_id and positive amount required' });
    }
    await walletTx(async (client) => {
      const u = await client.query('SELECT id FROM users WHERE id = $1', [user_id]);
      if (!u.rows.length) throw new HttpError(404, 'User not found');
      await client.query('INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [user_id]);
      const w = (await client.query('SELECT * FROM wallets WHERE user_id = $1 FOR UPDATE', [user_id])).rows[0];
      await client.query('UPDATE wallets SET balance = balance + $1, total_added = total_added + $1 WHERE id = $2', [amount, w.id]);
      await client.query(`
        INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, balance_before, balance_after, description, status)
        VALUES ($1, $2, 'credit', $3, $4, $5, $6, 'success')
      `, [w.id, user_id, amount, w.balance, parseFloat(w.balance) + amount, description || 'Admin credit']);
    });
    res.json({ success: true, message: `₹${amount} credited to user` });
  } catch (err) {
    sendError(res, err);
  }
};

exports.manualDebit = async (req, res) => {
  try {
    const { user_id, description } = req.body;
    const amount = Number(req.body.amount);
    if (!user_id || !Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'user_id and positive amount required' });
    }
    await walletTx(async (client) => {
      const w = (await client.query('SELECT * FROM wallets WHERE user_id = $1 FOR UPDATE', [user_id])).rows[0];
      if (!w || parseFloat(w.balance) < amount) throw new HttpError(400, 'Insufficient balance');
      await client.query('UPDATE wallets SET balance = balance - $1, total_spent = total_spent + $1 WHERE id = $2', [amount, w.id]);
      await client.query(`
        INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, balance_before, balance_after, description, status)
        VALUES ($1, $2, 'debit', $3, $4, $5, $6, 'success')
      `, [w.id, user_id, amount, w.balance, parseFloat(w.balance) - amount, description || 'Admin debit']);
    });
    res.json({ success: true, message: `₹${amount} debited from user` });
  } catch (err) {
    sendError(res, err);
  }
};

exports.refundTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const amount = await walletTx(async (client) => {
      // Lock the original transaction row: a second concurrent refund waits here,
      // then sees status = 'refunded' and is rejected.
      const txRes = await client.query('SELECT * FROM wallet_transactions WHERE id = $1 FOR UPDATE', [id]);
      if (!txRes.rows.length) throw new HttpError(404, 'Transaction not found');
      const tx = txRes.rows[0];
      if (tx.status === 'refunded') throw new HttpError(400, 'Already refunded');
      if (tx.type !== 'debit') throw new HttpError(400, 'Only debit transactions can be refunded');

      const w = (await client.query('SELECT * FROM wallets WHERE user_id = $1 FOR UPDATE', [tx.user_id])).rows[0];
      await client.query('UPDATE wallets SET balance = balance + $1, total_refunded = total_refunded + $1 WHERE id = $2', [tx.amount, w.id]);
      await client.query(`
        INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, balance_before, balance_after, description, reference_type, status)
        VALUES ($1, $2, 'refund', $3, $4, $5, $6, 'refund', 'success')
      `, [w.id, tx.user_id, tx.amount, w.balance, parseFloat(w.balance) + parseFloat(tx.amount), reason || `Refund for transaction #${id}`]);
      await client.query("UPDATE wallet_transactions SET status = 'refunded' WHERE id = $1", [id]);
      return tx.amount;
    });
    res.json({ success: true, message: `₹${amount} refunded` });
  } catch (err) {
    sendError(res, err);
  }
};

// ─── Push Notifications ───────────────────────────────────────────────────────

// rows: push_tokens rows ({ token, app_type }). Goes through the Firebase apps
// set up in liveController (the default firebase-admin app is never initialised).
function sendFCM(rows, title, body, data = {}) {
  const { sendPushToTokenRows } = require('./liveController');
  return sendPushToTokenRows(rows, title, body, { ...data, click_action: 'FLUTTER_NOTIFICATION_CLICK' });
}

async function persistNotifications(userIds, title, body, type = 'general', data = {}) {
  if (!userIds.length) return;
  await db.query(
    `INSERT INTO user_notifications (user_id, title, body, type, data)
     SELECT u, $2, $3, $4, $5 FROM UNNEST($1::uuid[]) AS u`,
    [userIds, title, body, type, data]
  );
}

exports.sendBroadcastNotification = async (req, res) => {
  try {
    const { title, body, data } = req.body;
    if (!title || !body) return res.status(400).json({ success: false, message: 'title and body required' });

    // Persist to all users' notification inboxes
    const usersRes = await db.query('SELECT id FROM users WHERE role = $1', ['user']);
    const userIds = usersRes.rows.map(r => r.id);
    if (userIds.length) await persistNotifications(userIds, title, body, data?.type || 'broadcast', data || {});

    const tokensRes = await db.query('SELECT DISTINCT ON (token) token, app_type FROM push_tokens');
    if (!tokensRes.rows.length) return res.json({ success: true, message: 'No registered devices', sent: 0 });

    const delivered = await sendFCM(tokensRes.rows, title, body, data || {});
    res.json({ success: true, message: `Broadcast sent to ${delivered} of ${tokensRes.rows.length} devices`, sent: delivered, devices: tokensRes.rows.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to send notification' });
  }
};

exports.sendSegmentedNotification = async (req, res) => {
  try {
    const { title, body, data, segment } = req.body;
    if (!title || !body) return res.status(400).json({ success: false, message: 'title and body required' });

    let userQuery = 'SELECT DISTINCT u.id FROM users u WHERE u.role = $1';
    const userParams = ['user'];

    if (segment?.user_ids?.length) { userParams.push(segment.user_ids); userQuery += ` AND u.id = ANY($${userParams.length})`; }
    if (segment?.subscription_plan) { userParams.push(segment.subscription_plan); userQuery += ` AND u.subscription_plan = $${userParams.length}`; }
    if (segment?.city) { userParams.push(`%${segment.city}%`); userQuery += ` AND u.city ILIKE $${userParams.length}`; }

    const usersRes = await db.query(userQuery, userParams);
    const userIds = usersRes.rows.map(r => r.id);
    if (userIds.length) await persistNotifications(userIds, title, body, data?.type || 'broadcast', data || {});

    let tokenQuery = 'SELECT DISTINCT ON (pt.token) pt.token, pt.app_type FROM push_tokens pt JOIN users u ON pt.user_id = u.id WHERE 1=1';
    const tokenParams = [];

    if (segment?.user_ids?.length) { tokenParams.push(segment.user_ids); tokenQuery += ` AND pt.user_id = ANY($${tokenParams.length})`; }
    if (segment?.subscription_plan) { tokenParams.push(segment.subscription_plan); tokenQuery += ` AND u.subscription_plan = $${tokenParams.length}`; }
    if (segment?.city) { tokenParams.push(`%${segment.city}%`); tokenQuery += ` AND u.city ILIKE $${tokenParams.length}`; }

    const tokensRes = await db.query(tokenQuery, tokenParams);
    if (!tokensRes.rows.length) return res.json({ success: true, message: 'No matching devices', sent: userIds.length });

    const delivered = await sendFCM(tokensRes.rows, title, body, data || {});
    res.json({ success: true, message: `Notification sent to ${delivered} of ${tokensRes.rows.length} devices`, sent: delivered, devices: tokensRes.rows.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to send notification' });
  }
};

// ─── Withdrawal Requests ──────────────────────────────────────────────────────

exports.listWithdrawals = async (req, res) => {
  try {
    const { page = 1, limit = 20, status, category_id, search } = req.query;
    const offset = (page - 1) * limit;
    const params = [];
    let where = 'WHERE 1=1';

    if (category_id) { params.push(parseInt(category_id)); where += ` AND a.category_id = $${params.length}`; }
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (a.display_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR a.profession_title ILIKE $${params.length})`;
    }

    if (status) { params.push(status); where += ` AND wr.status = $${params.length}`; }

    params.push(limit, offset);
    const result = await db.query(`
      SELECT wr.*,
             a.display_name AS professional_name,
             u.email AS professional_email,
             apd.method AS payout_method,
             apd.upi_id, apd.paytm_number, apd.bank_account_number, apd.bank_ifsc, apd.bank_account_name, apd.bank_name
      FROM withdrawal_requests wr
      JOIN professionals a ON wr.professional_id = a.id
      JOIN users u ON a.user_id = u.id
      LEFT JOIN professional_payout_details apd ON apd.professional_id = wr.professional_id
      ${where}
      ORDER BY wr.requested_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `, params);

    const countParams = params.slice(0, params.length - 2);
    const countResult = await db.query(`SELECT COUNT(*) FROM withdrawal_requests wr ${where}`, countParams);

    res.json({
      success: true,
      data: result.rows,
      total: parseInt(countResult.rows[0].count),
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.approveWithdrawal = async (req, res) => {
  try {
    const { id } = req.params;
    const wr = await db.query("SELECT * FROM withdrawal_requests WHERE id = $1", [id]);
    if (!wr.rows.length) return res.status(404).json({ success: false, message: 'Request not found' });
    if (wr.rows[0].status !== 'pending') return res.status(400).json({ success: false, message: `Already ${wr.rows[0].status}` });

    await db.query("UPDATE withdrawal_requests SET status = 'processing', process_after = NOW() WHERE id = $1", [id]);
    res.json({ success: true, message: 'Withdrawal approved and queued for processing' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.rejectWithdrawal = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const wr = await db.query('SELECT * FROM withdrawal_requests WHERE id = $1', [id]);
    if (!wr.rows.length) return res.status(404).json({ success: false, message: 'Request not found' });
    if (wr.rows[0].status !== 'pending') return res.status(400).json({ success: false, message: `Already ${wr.rows[0].status}` });

    await db.query("UPDATE withdrawal_requests SET status = 'rejected', remarks = $2 WHERE id = $1", [id, reason || 'Rejected by admin']);

    // Refund amount back to professional wallet
    await db.query(
      'UPDATE professionals SET wallet_balance = wallet_balance + $1, on_hold_amount = GREATEST(on_hold_amount - $1, 0) WHERE id = $2',
      [wr.rows[0].amount, wr.rows[0].professional_id]
    );

    res.json({ success: true, message: 'Withdrawal rejected and amount refunded to professional' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Community Moderation ─────────────────────────────────────────────────────

exports.listCommunityPosts = async (req, res) => {
  try {
    const { status = 'pending', page = 1, limit = 30 } = req.query;
    const offset = (page - 1) * limit;
    const whereParts = [];
    const params = [];

    if (status) { params.push(status); whereParts.push(`cp.status = $${params.length}`); }
    const where = whereParts.length ? 'WHERE ' + whereParts.join(' AND ') : '';

    const result = await db.query(`
      SELECT cp.*, u.name as author_name, u.email as author_email, u.avatar_url as author_avatar
      FROM community_posts cp
      JOIN users u ON cp.user_id = u.id
      ${where}
      ORDER BY cp.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `, [...params, limit, offset]);

    const total = await db.query(
      `SELECT COUNT(*) FROM community_posts cp ${where}`, params
    );
    res.json({ success: true, data: result.rows, total: parseInt(total.rows[0].count) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.approvePost = async (req, res) => {
  try {
    const result = await db.query(
      "UPDATE community_posts SET status = 'approved' WHERE id = $1 RETURNING *",
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Post not found' });
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.rejectPost = async (req, res) => {
  try {
    const result = await db.query(
      "UPDATE community_posts SET status = 'rejected' WHERE id = $1 RETURNING id",
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Post not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.deletePostAdmin = async (req, res) => {
  try {
    await db.query('DELETE FROM community_posts WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Sub-admin Management ──────────────────────────────────────────────────────

exports.listSubAdmins = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT id, name, email, permissions, is_active, created_at
      FROM sub_admins
      ORDER BY created_at DESC
    `);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.createSubAdmin = async (req, res) => {
  try {
    const { name, email, password, permissions } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Missing required fields' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const result = await db.query(`
      INSERT INTO sub_admins (name, email, password_hash, permissions, created_by)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, name, email, permissions, is_active, created_at
    `, [name, email, passwordHash, permissions || [], req.admin.id]);
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error(err);
    if (err.message.includes('duplicate')) {
      return res.status(400).json({ success: false, message: 'Email already exists' });
    }
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.updateSubAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, password, permissions, is_active } = req.body;
    let passwordHash = null;
    if (password) {
      passwordHash = await bcrypt.hash(password, 10);
    }
    const updates = [];
    const values = [id];
    let paramIndex = 2;

    if (name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      values.push(name);
    }
    if (email !== undefined) {
      updates.push(`email = $${paramIndex++}`);
      values.push(email);
    }
    if (passwordHash !== null) {
      updates.push(`password_hash = $${paramIndex++}`);
      values.push(passwordHash);
    }
    if (permissions !== undefined) {
      updates.push(`permissions = $${paramIndex++}`);
      values.push(permissions);
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${paramIndex++}`);
      values.push(is_active);
    }

    if (updates.length === 0) {
      return res.status(400).json({ success: false, message: 'No fields to update' });
    }

    const result = await db.query(`
      UPDATE sub_admins SET ${updates.join(', ')}, updated_at = NOW()
      WHERE id = $1
      RETURNING id, name, email, permissions, is_active, created_at
    `, values);

    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: 'Sub-admin not found' });
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.deleteSubAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    await db.query('DELETE FROM sub_admins WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// ─── Professional profile editing ───────────────────────────────────────────────

const PRO_FIELDS = {
  display_name: 'text', bio: 'text', avatar_url: 'text', experience_years: 'int',
  languages: 'array', specializations: 'array', expertise_areas: 'array',
  per_minute_rate_chat: 'money', per_minute_rate_call: 'money', per_minute_rate_video: 'money',
  is_verified: 'bool', is_chat_available: 'bool', is_call_available: 'bool', is_video_available: 'bool',
  free_chat: 'bool', free_calls: 'bool', always_online: 'bool',
};
const USER_FIELDS = { phone: 'text', email: 'text' };

function normalizeField(kind, v) {
  if (kind === 'array') {
    const list = Array.isArray(v) ? v : String(v || '').split(',');
    return list.map(s => String(s).trim()).filter(Boolean);
  }
  if (kind === 'int') return Math.max(0, parseInt(v) || 0);
  if (kind === 'money') {
    const n = parseFloat(v);
    if (!Number.isFinite(n) || n < 0) throw new Error('Rates must be positive numbers');
    return n;
  }
  if (kind === 'bool') return v === true || v === 'true';
  return v === null ? null : String(v).trim();
}

const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  || String(a ?? '') === String(b ?? '');

// PUT /admin/professionals/:id  — edit any professional profile field
exports.updateProfessionalProfile = async (req, res) => {
  const client = await db.pool.connect();
  try {
    const { id } = req.params;
    const cur = await client.query(
      `SELECT a.*, u.email, u.phone FROM professionals a JOIN users u ON u.id = a.user_id WHERE a.id = $1`, [id]
    );
    if (!cur.rows.length) return res.status(404).json({ success: false, message: 'Professional not found' });
    const before = cur.rows[0];

    const changes = {};
    const proSets = []; const proParams = [];
    const userSets = []; const userParams = [];
    try {
      for (const [field, kind] of Object.entries(PRO_FIELDS)) {
        if (req.body[field] === undefined) continue;
        const v = normalizeField(kind, req.body[field]);
        if (field === 'display_name' && !v) throw new Error('Display name cannot be empty');
        const prev = kind === 'money' ? parseFloat(before[field]) : before[field];
        if (sameValue(prev, v)) continue;
        changes[field] = { from: prev, to: v };
        proParams.push(v); proSets.push(`${field} = $${proParams.length}`);
      }
      for (const [field, kind] of Object.entries(USER_FIELDS)) {
        if (req.body[field] === undefined) continue;
        let v = normalizeField(kind, req.body[field]);
        if (field === 'email') {
          v = (v || '').toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) throw new Error('Invalid email address');
        }
        if (sameValue(before[field], v)) continue;
        changes[field] = { from: before[field], to: v };
        userParams.push(v); userSets.push(`${field} = $${userParams.length}`);
      }
    } catch (e) {
      return res.status(400).json({ success: false, message: e.message });
    }

    if (!proSets.length && !userSets.length) return res.json({ success: true, message: 'No changes', data: before });

    await client.query('BEGIN');
    if (proSets.length) {
      proParams.push(id);
      await client.query(`UPDATE professionals SET ${proSets.join(', ')}, updated_at = NOW() WHERE id = $${proParams.length}`, proParams);
    }
    if (userSets.length || changes.display_name || changes.avatar_url) {
      // keep the login account's name/avatar in step with the public profile
      if (changes.display_name) { userParams.push(changes.display_name.to); userSets.push(`name = $${userParams.length}`); }
      if (changes.avatar_url) { userParams.push(changes.avatar_url.to); userSets.push(`avatar_url = $${userParams.length}`); }
      userParams.push(before.user_id);
      await client.query(`UPDATE users SET ${userSets.join(', ')}, updated_at = NOW() WHERE id = $${userParams.length}`, userParams);
    }
    // Always online switched on: show them online now (unless banned / not approved)
    if (changes.always_online?.to === true) {
      await client.query(
        `UPDATE professionals SET is_online = TRUE, is_available = TRUE WHERE id = $1 AND status = 'approved' AND NOT COALESCE(is_banned, FALSE)`, [id]
      );
    }
    await client.query('COMMIT');

    const after = await db.query(
      `SELECT a.*, u.name, u.email, u.phone FROM professionals a JOIN users u ON u.id = a.user_id WHERE a.id = $1`, [id]
    );
    if (['is_chat_available', 'is_call_available', 'is_video_available', 'always_online'].some(k => changes[k])) {
      const a = after.rows[0];
      req.io?.emit('professional_availability', {
        professional_id: a.id, is_online: a.is_online, is_available: a.is_available,
        is_chat_available: a.is_chat_available, is_call_available: a.is_call_available, is_video_available: a.is_video_available,
      });
    }
    req.auditChanges = changes;
    req.auditSummary = `Edited professional ${before.display_name}: ${Object.keys(changes).join(', ')}`;
    res.json({ success: true, data: after.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') return res.status(409).json({ success: false, message: 'That email is already used by another account' });
    console.error('updateProfessionalProfile error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  } finally {
    client.release();
  }
};

// ─── Audit logs ───────────────────────────────────────────────────────────────

// GET /admin/audit-logs?admin_id=&action=&entity_type=&entity_id=&q=&from=&to=&success=&page=&limit=
exports.listAuditLogs = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(200, parseInt(req.query.limit) || 50);
    const where = [];
    const params = [];
    const add = (sql, v) => { params.push(v); where.push(sql.split('?').join(`$${params.length}`)); };

    if (req.query.admin_id) add('admin_id = ?', req.query.admin_id);
    if (req.query.action) add('action = ?', req.query.action);
    if (req.query.entity_type) add('entity_type = ?', req.query.entity_type);
    if (req.query.entity_id) add('entity_id = ?', req.query.entity_id);
    if (req.query.success === 'true' || req.query.success === 'false') add('success = ?', req.query.success === 'true');
    if (req.query.from) add('created_at >= ?::date', req.query.from);
    if (req.query.to) add(`created_at < (?::date + INTERVAL '1 day')`, req.query.to);
    if (req.query.q) {
      add('(summary ILIKE ? OR admin_name ILIKE ? OR admin_email ILIKE ? OR path ILIKE ? OR entity_id ILIKE ?)', `%${req.query.q}%`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [rows, count] = await Promise.all([
      db.query(
        `SELECT * FROM admin_audit_logs ${whereSql} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, (page - 1) * limit]
      ),
      db.query(`SELECT COUNT(*)::int AS n FROM admin_audit_logs ${whereSql}`, params),
    ]);
    res.json({ success: true, data: rows.rows, total: count.rows[0].n, page, limit });
  } catch (err) {
    console.error('listAuditLogs error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// GET /admin/audit-logs/filters — distinct values for the filter dropdowns
exports.getAuditLogFilters = async (req, res) => {
  try {
    const [actions, entities, admins] = await Promise.all([
      db.query('SELECT DISTINCT action FROM admin_audit_logs ORDER BY action'),
      db.query('SELECT DISTINCT entity_type FROM admin_audit_logs WHERE entity_type IS NOT NULL ORDER BY entity_type'),
      db.query(`SELECT admin_id, MAX(admin_name) AS admin_name, MAX(admin_email) AS admin_email
                FROM admin_audit_logs WHERE admin_id IS NOT NULL GROUP BY admin_id ORDER BY MAX(admin_name)`),
    ]);
    res.json({
      success: true,
      data: {
        actions: actions.rows.map(r => r.action),
        entity_types: entities.rows.map(r => r.entity_type),
        admins: admins.rows,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
