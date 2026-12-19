const { recordEnd } = require('../utils/consultationEnd');
/**
 * Per-minute billing engine for live consultations.
 * Deducts from user wallet every 60 seconds and credits professional.
 */
class BillingEngine {
  /**
   * opts.coupon   { id, kind: 'free_minutes'|'percent'|'flat', free_minutes, percent, cap, flat }
   *               The user pays less; the professional still earns on the full rate (the platform
   *               bears the discount).
   * opts.prepaid  { scheduledSessionId, maxSeconds } — a booked (already
   *               paid) call: nothing
   *               is charged per minute; it ends by itself after maxSeconds, and the professional is
   *               paid when the booking completes (utils/scheduledSessions).
   */
  constructor(consultationId, ratePerMinute, db, io, sendPushNotification, opts = {}) {
    this.consultationId = consultationId;
    this.ratePerMinute = parseFloat(ratePerMinute);
    this.db = db;
    this.io = io;
    this.sendPush = sendPushNotification || (() => Promise.resolve());
    this.interval = null;
    this.secondsElapsed = 0;
    this.totalCharged = 0;
    this.totalDiscount = 0;
    this.professionalEarned = 0;
    this.PLATFORM_FEE_PERCENT = 20; // 20% platform commission
    this.coupon = opts.coupon || null;
    this.prepaid = opts.prepaid || null;
    // Free session (the professional made chat/calls free): nothing is ever
    // charged — no per-minute charge and no minimum.
    this.free = opts.free === true;
    if (this.free) this.ratePerMinute = 0;
    if (this.coupon?.kind === 'percent') this.capRemaining = this.coupon.cap != null ? parseFloat(this.coupon.cap) : Infinity;
    if (this.coupon?.kind === 'flat') this.flatRemaining = parseFloat(this.coupon.flat);
  }

  /** Coupon discount for the minute being charged (1-based). */
  _discountFor(minuteNo) {
    const c = this.coupon;
    if (!c) return 0;
    const rate = this.ratePerMinute;
    let d = 0;
    if (c.kind === 'free_minutes') d = minuteNo <= c.free_minutes ? rate : 0;
    else if (c.kind === 'percent') { d = Math.min((rate * parseFloat(c.percent)) / 100, this.capRemaining); this.capRemaining -= d; }
    else if (c.kind === 'flat') { d = Math.min(rate, this.flatRemaining); this.flatRemaining -= d; }
    return Math.max(0, Math.round(d * 100) / 100);
  }

  /** Discount the given minute would get, without using up the coupon. */
  _peekDiscount(minuteNo) {
    const c = this.coupon;
    if (!c) return 0;
    const rate = this.ratePerMinute;
    if (c.kind === 'free_minutes') return minuteNo <= c.free_minutes ? rate : 0;
    if (c.kind === 'percent') return Math.min((rate * parseFloat(c.percent)) / 100, this.capRemaining);
    return Math.min(rate, this.flatRemaining);
  }

  start(userId, professionalId) {
    this.userId = userId;
    this.professionalId = professionalId;
    this.startTime = new Date();
    this.lastActivityAt = Date.now();
    this.INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
    this._ticking = false; // guard against concurrent async ticks

    this.interval = setInterval(() => {
      if (this._ticking) return; // skip if previous tick still running
      this._ticking = true;
      this._tick().finally(() => { this._ticking = false; });
    }, 1000);
    console.log(`Billing started: consultation ${this.consultationId} @ ₹${this.ratePerMinute}/min`);
  }

  resetActivity() {
    this.lastActivityAt = Date.now();
  }

  async _tick() {
    this.secondsElapsed++;

    // Check inactivity
    if (Date.now() - this.lastActivityAt > this.INACTIVITY_TIMEOUT_MS) {
      console.log(`Consultation ${this.consultationId} ended due to inactivity`);
      await recordEnd(this.consultationId, 'inactivity', 'system');
      const duration = this.secondsElapsed;
      const total = this.totalCharged;
      await this.stop();
      // Force DB update in case stop() missed it
      await this.db.query(
        `UPDATE consultations SET status = 'completed', ended_at = NOW(), duration_seconds = $1, total_amount = $2 WHERE id = $3 AND status != 'completed'`,
        [duration, total, this.consultationId]
      );
      await this.db.query(
        `UPDATE consultation_queue SET status = 'cancelled' WHERE consultation_id = $1 AND status NOT IN ('cancelled', 'completed')`,
        [this.consultationId]
      );
      (this.io.emitToParties ? { emit: (e, d) => this.io.emitToParties(this.consultationId, e, d) } : this.io.to(`consultation:${this.consultationId}`)).emit('consultation_ended', {
        consultation_id: this.consultationId,
        reason: 'inactivity',
        duration,
        total_amount: total,
      });
      await this._notifyBothParties(duration, total);
      return;
    }

    // Emit live timer
    this.io.to(`consultation:${this.consultationId}`).emit('billing_tick', {
      seconds: this.secondsElapsed,
      amount_charged: this.totalCharged,
      ...(this.prepaid ? { seconds_left: Math.max(0, this.prepaid.maxSeconds - this.secondsElapsed), prepaid: true } : {}),
      ...(this.free ? { free: true } : {}),
    });

    if (this.free) return; // never billed

    if (this.prepaid) {
      // Booked session: already paid. Warn 2 minutes before the end, then close it.
      const left = this.prepaid.maxSeconds - this.secondsElapsed;
      if (left === 120) {
        this.io.to(`consultation:${this.consultationId}`).emit('session_time_warning', { consultation_id: this.consultationId, seconds_left: 120 });
      }
      if (left <= 0 && !this._ending) {
        this._ending = true;
        if (this.io.finishConsultation) {
          await this.io.finishConsultation(this.consultationId, { by: 'system', reason: 'booked_time_over' });
        } else {
          await recordEnd(this.consultationId, 'booked_time_over', 'system');
          await this.stop();
        }
      }
      return;
    }

    // Charge every 60 seconds
    if (this.secondsElapsed % 60 === 0) {
      await this._chargeMinute();
    }
  }

  async _chargeMinute() {
    try {
      const walletResult = await this.db.query(
        'SELECT id, balance FROM wallets WHERE user_id = $1 FOR UPDATE',
        [this.userId]
      );

      const minuteNo = Math.floor(this.secondsElapsed / 60);
      const charge = this.ratePerMinute - this._peekDiscount(minuteNo);
      if (!walletResult.rows.length || parseFloat(walletResult.rows[0].balance) < charge) {
        // Insufficient balance — refund last partial minute and end session
        await recordEnd(this.consultationId, 'insufficient_balance', 'system');
        if (this.secondsElapsed % 60 !== 0 && this.totalCharged > 0) {
          const partialSeconds = this.secondsElapsed % 60;
          const partialCharge = parseFloat(((partialSeconds / 60) * this.ratePerMinute).toFixed(2));
          if (partialCharge > 0) {
            await this.db.query('UPDATE wallets SET balance = balance + $1 WHERE user_id = $2', [partialCharge, this.userId]);
          }
        }
        await this.stop();
        (this.io.emitToParties ? { emit: (e, d) => this.io.emitToParties(this.consultationId, e, d) } : this.io.to(`consultation:${this.consultationId}`)).emit('consultation_ended', {
          consultation_id: this.consultationId,
          reason: 'insufficient_balance',
          duration: this.secondsElapsed,
          total_amount: this.totalCharged,
        });
        await this._notifyBothParties(this.secondsElapsed, this.totalCharged);
        return;
      }

      const wallet = walletResult.rows[0];
      const discount = this._discountFor(minuteNo);
      const userCharge = Math.round((this.ratePerMinute - discount) * 100) / 100;
      // The professional earns on the full rate; a coupon discount comes out of the platform's share
      const professionalEarning = this.ratePerMinute * (1 - this.PLATFORM_FEE_PERCENT / 100);
      const platformFee = this.ratePerMinute - professionalEarning - discount;

      if (userCharge > 0) {
        // Deduct from user wallet
        await this.db.query(
          'UPDATE wallets SET balance = balance - $1, total_spent = total_spent + $1 WHERE user_id = $2',
          [userCharge, this.userId]
        );

        // Record transaction
        await this.db.query(
          `INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, balance_before, balance_after, description, reference_id, reference_type)
           VALUES ($1, $2, 'debit', $3, $4, $5, $6, $7, 'consultation')`,
          [wallet.id, this.userId, userCharge, wallet.balance, wallet.balance - userCharge,
           discount > 0 ? `Consultation charge - 1 minute (coupon -₹${discount})` : `Consultation charge - 1 minute`, this.consultationId]
        );
      }

      // Credit professional
      await this.db.query(
        'UPDATE professionals SET wallet_balance = wallet_balance + $1 WHERE id = $2',
        [professionalEarning, this.professionalId]
      );

      this.totalCharged = Math.round((this.totalCharged + userCharge) * 100) / 100;
      this.totalDiscount = Math.round((this.totalDiscount + discount) * 100) / 100;
      this.professionalEarned += professionalEarning;

      // Update consultation totals
      await this.db.query(
        `UPDATE consultations SET
           duration_seconds = $1,
           total_amount = $2,
           user_wallet_deducted = $2,
           professional_earning = professional_earning + $3,
           platform_fee = platform_fee + $4,
           coupon_discount = $6
         WHERE id = $5`,
        [this.secondsElapsed, this.totalCharged, professionalEarning, platformFee, this.consultationId, this.totalDiscount]
      );

      this.io.to(`consultation:${this.consultationId}`).emit('billing_charged', {
        amount: userCharge,
        discount,
        total: this.totalCharged,
        total_discount: this.totalDiscount,
        balance_remaining: wallet.balance - userCharge,
      });

    } catch (err) {
      console.error('Billing error:', err);
    }
  }

  async stop({ waiveMinimum = false } = {}) {
    if (this._stopped) return;
    this._stopped = true;
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }

    const MINIMUM_CHARGE = 1;

    // Charge minimum ₹1 if call was connected but less than 1 minute elapsed
    // No minimum charge for a booked (prepaid) session or when a coupon covers the first minute
    const couponCoversStart = this.coupon && this._peekDiscount(1) >= this.ratePerMinute;
    if (!waiveMinimum && !this.free && !this.prepaid && !couponCoversStart && this.secondsElapsed > 0 && this.totalCharged === 0) {
      try {
        const walletResult = await this.db.query(
          'SELECT id, balance FROM wallets WHERE user_id = $1', [this.userId]
        );
        if (walletResult.rows.length && walletResult.rows[0].balance >= MINIMUM_CHARGE) {
          const wallet = walletResult.rows[0];
          const platformFee = MINIMUM_CHARGE * (this.PLATFORM_FEE_PERCENT / 100);
          const professionalEarning = MINIMUM_CHARGE - platformFee;

          await this.db.query(
            'UPDATE wallets SET balance = balance - $1, total_spent = total_spent + $1 WHERE user_id = $2',
            [MINIMUM_CHARGE, this.userId]
          );
          await this.db.query(
            'UPDATE professionals SET wallet_balance = wallet_balance + $1 WHERE id = $2',
            [professionalEarning, this.professionalId]
          );
          await this.db.query(
            `INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, balance_before, balance_after, description, reference_id, reference_type)
             VALUES ($1, $2, 'debit', $3, $4, $5, $6, $7, 'consultation')`,
            [wallet.id, this.userId, MINIMUM_CHARGE, wallet.balance, wallet.balance - MINIMUM_CHARGE,
             'Minimum consultation charge', this.consultationId]
          );

          this.totalCharged = MINIMUM_CHARGE;
          // Record the split on the consultation too (the per-minute path does the
          // same) — the dashboard's earnings and charts are summed from it.
          await this.db.query(
            `UPDATE consultations SET professional_earning = professional_earning + $1, platform_fee = platform_fee + $2 WHERE id = $3`,
            [professionalEarning, platformFee, this.consultationId]
          );
          console.log(`Minimum charge ₹${MINIMUM_CHARGE} applied for short consultation ${this.consultationId}`);
        }
      } catch (err) {
        console.error('Minimum charge error:', err);
      }
    }

    const endTime = new Date();
    await this.db.query(
      `UPDATE consultations SET
         status = 'completed',
         ended_at = $1,
         duration_seconds = $2,
         total_amount = $3
       WHERE id = $4`,
      [endTime, this.secondsElapsed, this.totalCharged, this.consultationId]
    );

    if (this.coupon?.id) {
      const { setRedemptionAmount } = require('../utils/coupons');
      await setRedemptionAmount(this.coupon.id, this.userId, this.totalDiscount);
    }
    if (this.prepaid?.scheduledSessionId) {
      try {
        const { onConsultationEnded } = require('../utils/scheduledSessions');
        await onConsultationEnded(this.prepaid.scheduledSessionId, this.secondsElapsed, this.io);
      } catch (err) {
        console.error('[BillingEngine] scheduled session settle error:', err.message);
      }
    }

    // Update professional stats
    await this.db.query(
      `UPDATE professionals SET
         total_consultations = total_consultations + 1,
         total_minutes = total_minutes + $1,
         queue_count = GREATEST(queue_count - 1, 0)
       WHERE id = $2`,
      [Math.floor(this.secondsElapsed / 60), this.professionalId]
    );

    console.log(`Billing stopped: ${this.consultationId}, charged ₹${this.totalCharged}, ${this.secondsElapsed}s`);
  }

  async _notifyBothParties(durationSeconds, totalCharged) {
    try {
      const durationMin = Math.ceil((durationSeconds || 0) / 60);
      const amount = parseFloat(totalCharged || 0).toFixed(2);
      const earned = this.prepaid
        ? 'booked session'
        : `₹${(this.professionalEarned || parseFloat(totalCharged || 0) * 0.8).toFixed(2)}`;

      // Notify user
      await this.sendPush(
        [this.userId],
        'Consultation Ended',
        this.free
          ? `Your free consultation has ended. Duration: ${durationMin} min.`
          : `Your consultation has ended. Duration: ${durationMin} min | ₹${amount} charged.`,
        { type: 'call_ended', consultation_id: this.consultationId }
      );

      // Notify professional
      const proUser = await this.db.query('SELECT user_id FROM professionals WHERE id = $1', [this.professionalId]);
      if (proUser.rows.length) {
        await this.sendPush(
          [proUser.rows[0].user_id],
          'Session Completed',
          `Session ended. Duration: ${durationMin} min | ${this.free ? 'Free session' : earned === 'booked session' ? 'Booked session' : `${earned} earned`}.`,
          { type: 'session_ended', consultation_id: this.consultationId }
        );
      }
    } catch (err) {
      console.error('[BillingEngine] Push notification error:', err.message);
    }
  }
}

module.exports = { BillingEngine };
