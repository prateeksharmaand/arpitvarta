/**
 * Wallet debits and refunds inside a caller's transaction (`client` in BEGIN).
 * The wallet row is locked (FOR UPDATE) so concurrent bookings cannot overspend.
 */
class InsufficientBalanceError extends Error {
  constructor(required, balance) {
    super('Insufficient wallet balance');
    this.code = 'insufficient_balance';
    this.required = required;
    this.balance = balance;
  }
}

async function lockWallet(client, userId) {
  await client.query('INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  const w = await client.query('SELECT id, balance FROM wallets WHERE user_id = $1 FOR UPDATE', [userId]);
  return { id: w.rows[0].id, balance: parseFloat(w.rows[0].balance || 0) };
}

async function debit(client, { userId, amount, description, referenceType, referenceId }) {
  const amt = Math.round(Number(amount) * 100) / 100;
  const w = await lockWallet(client, userId);
  if (amt <= 0) return w.balance;
  if (w.balance < amt) throw new InsufficientBalanceError(amt, w.balance);
  await client.query('UPDATE wallets SET balance = balance - $1, total_spent = total_spent + $1, updated_at = NOW() WHERE user_id = $2', [amt, userId]);
  await client.query(
    `INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, balance_before, balance_after, description, reference_id, reference_type, status)
     VALUES ($1, $2, 'debit', $3, $4, $5, $6, $7, $8, 'success')`,
    [w.id, userId, amt, w.balance, w.balance - amt, description, referenceId ? String(referenceId) : null, referenceType]
  );
  return w.balance - amt;
}

async function refund(client, { userId, amount, description, referenceType, referenceId }) {
  const amt = Math.round(Number(amount) * 100) / 100;
  const w = await lockWallet(client, userId);
  if (amt <= 0) return w.balance;
  await client.query('UPDATE wallets SET balance = balance + $1, total_spent = GREATEST(total_spent - $1, 0), updated_at = NOW() WHERE user_id = $2', [amt, userId]);
  await client.query(
    `INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, balance_before, balance_after, description, reference_id, reference_type, status)
     VALUES ($1, $2, 'refund', $3, $4, $5, $6, $7, $8, 'success')`,
    [w.id, userId, amt, w.balance, w.balance + amt, description, referenceId ? String(referenceId) : null, referenceType]
  );
  return w.balance + amt;
}

/** Runs fn(client) in a transaction. */
async function tx(db, fn) {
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

/** Short human booking number, e.g. GV-SS-7K3Q9P */
function bookingNo(prefix) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += alphabet[require('crypto').randomInt(alphabet.length)];
  return `GV-${prefix}-${s}`;
}

module.exports = { InsufficientBalanceError, lockWallet, debit, refund, tx, bookingNo };
