const nodemailer = require('nodemailer');

// SMTP is configured via env. Without it (local dev) emails are printed to
// the console instead of sent, so onboarding flows still work end to end.
const transporter = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '465', 10),
      secure: (process.env.SMTP_SECURE || 'true') === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : nodemailer.createTransport({ jsonTransport: true });

const FROM = process.env.SMTP_FROM || '"CounselA" <support@arpitvarta.com>';

exports.sendProfessionalWelcome = async ({ to, name, email, password, loginUrl }) => {
  const info = await transporter.sendMail({
    from: FROM,
    to,
    subject: '🎉 Welcome to CounselA — Your Professional Account is Ready',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#0D0D0D;color:#fff;border-radius:12px;overflow:hidden;">
        <div style="background:#7C3AED;padding:28px 32px;">
          <h1 style="margin:0;font-size:22px;">Welcome to CounselA, ${name}!</h1>
          <p style="margin:8px 0 0;opacity:0.85;font-size:14px;">Your professional account has been activated.</p>
        </div>
        <div style="padding:32px;">
          <p style="color:#aaa;font-size:14px;">Your application has been reviewed and approved. Here are your login credentials:</p>
          <div style="background:#1A1A1A;border:1px solid #2A2A2A;border-radius:10px;padding:20px;margin:20px 0;">
            <p style="margin:0 0 10px;color:#aaa;font-size:13px;">Login Email</p>
            <p style="margin:0 0 18px;font-size:16px;font-weight:bold;">${email}</p>
            <p style="margin:0 0 10px;color:#aaa;font-size:13px;">Temporary Password</p>
            <p style="margin:0;font-size:20px;font-weight:bold;color:#7C3AED;letter-spacing:2px;">${password}</p>
          </div>
          <p style="color:#aaa;font-size:14px;">Sign in to the CounselA Pro app or the professional portal${loginUrl ? ` at <a style="color:#7C3AED" href="${loginUrl}">${loginUrl}</a>` : ''} and change your password on first login.</p>
          <p style="margin-top:28px;color:#666;font-size:12px;">If you have any questions, reply to this email.</p>
        </div>
      </div>
    `,
  });
  if (!process.env.SMTP_HOST) console.log(`[mailer] SMTP not configured — would have emailed ${to} (temp password: ${password})`);
  return info;
};

exports.sendHiringOtp = async ({ to, otp }) => {
  await transporter.sendMail({
    from: FROM,
    to,
    subject: `${otp} is your CounselA verification code`,
    text: `Your CounselA agent registration verification code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;background:#0D0D0D;color:#fff;border-radius:12px;overflow:hidden;">
        <div style="background:#7C3AED;padding:22px 28px;">
          <h1 style="margin:0;font-size:20px;">Verify your email</h1>
        </div>
        <div style="padding:28px;">
          <p style="color:#aaa;font-size:14px;margin:0 0 18px;">Use this code to continue your CounselA agent registration:</p>
          <p style="margin:0 0 18px;font-size:32px;font-weight:bold;letter-spacing:10px;color:#7C3AED;">${otp}</p>
          <p style="color:#666;font-size:12px;margin:0;">The code expires in 10 minutes. If you did not request it, ignore this email.</p>
        </div>
      </div>
    `,
  });
};

// "Write to Us" from the agent onboarding app — forwarded straight to support.
// Reply-To is the agent's own email, so support can just hit Reply.
exports.sendAgentMessageToSupport = async ({ name, phone, email, tokenNo, message }) => {
  await transporter.sendMail({
    from: FROM,
    to: 'support@arpitvarta.com',
    replyTo: email || undefined,
    subject: `Agent message: ${name || phone}${tokenNo ? ` (${tokenNo})` : ''}`,
    text: `${message}\n\n— ${name || 'Agent'}\nMobile: ${phone}${email ? `\nEmail: ${email}` : ''}${tokenNo ? `\nApplication: ${tokenNo}` : ''}`,
  });
};

/** "Forgot password" code (6 digits, valid 15 minutes). */
exports.sendPasswordResetCode = async ({ to, name, code }) => {
  await transporter.sendMail({
    from: FROM,
    to,
    subject: `${code} is your CounselA password reset code`,
    text: `Hi ${name || 'there'},\n\nYour CounselA password reset code is ${code}. It is valid for 15 minutes.\n\nIf you did not ask to reset your password, you can ignore this email; your password stays the same.\n\n— CounselA`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;background:#FFF8F0;border-radius:12px;overflow:hidden;border:1px solid #F1E2CC">
        <div style="background:#7C3AED;padding:22px 28px;color:#fff"><h1 style="margin:0;font-size:20px">Reset your password</h1></div>
        <div style="padding:28px;color:#3B2A1E">
          <p style="font-size:14px">Hi ${name || 'there'}, use this code in the CounselA app to set a new password:</p>
          <p style="font-size:32px;font-weight:bold;letter-spacing:8px;text-align:center;margin:24px 0;color:#C2410C">${code}</p>
          <p style="font-size:13px;color:#7A6656">The code is valid for 15 minutes. If you did not ask to reset your password, ignore this email; your password stays the same.</p>
        </div>
      </div>`,
  });
};
