// Records when professionals are online, for the performance scorecard.
const db = require('../config/database');

/** Opens an online stretch when online, closes the open one when offline. */
async function recordPresence(professionalId, isOnline) {
  if (!professionalId) return;
  const q = isOnline
    ? `INSERT INTO professional_online_sessions (professional_id) VALUES ($1) ON CONFLICT DO NOTHING`
    : `UPDATE professional_online_sessions SET ended_at = NOW() WHERE professional_id = $1 AND ended_at IS NULL`;
  await db.query(q, [professionalId]).catch((err) => console.error('[presenceLog]', err.message));
}

/** Server start: nobody is online any more, so close every open stretch. */
async function closeAllOpen() {
  await db.query('UPDATE professional_online_sessions SET ended_at = NOW() WHERE ended_at IS NULL')
    .catch((err) => console.error('[presenceLog] closeAll', err.message));
}

module.exports = { recordPresence, closeAllOpen };
