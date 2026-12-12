import nodemailer, { type Transporter } from 'nodemailer';
import { withEmailFooter, postalAddress } from './compliance.js';

/**
 * Real email delivery via Gmail SMTP. Falls back to `null` (never throws)
 * when SMTP_USER/SMTP_PASS aren't configured, so local/demo mode keeps
 * working exactly as before — callers check `isEmailConfigured()` and fall
 * back to their existing dev-mode behavior (e.g. returning the code in the
 * API response) when this is false, rather than silently pretending to send.
 */
let transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;
  // EMAIL_MOCK forces the same "not configured" fallback tests already exercise, so
  // automated and manual test runs never make a real SMTP connection with real
  // credentials to real-looking-but-fake recipient addresses.
  if (process.env.EMAIL_MOCK === 'true') {
    transporter = null;
    return transporter;
  }
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) {
    transporter = null;
    return transporter;
  }
  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass }
  });
  return transporter;
}

export function isEmailConfigured(): boolean {
  return getTransporter() !== null;
}

export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  const t = getTransporter();
  if (!t) return false;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  // Every outgoing email carries the business address and a working unsubscribe link (CAN-SPAM).
  await t.sendMail({ from: `"Visa With Ease" <${from}>`, to, subject, html: withEmailFooter(to, html) });
  return true;
}

/** Escapes text typed by a person (e.g. an admin's note) before it goes into email HTML. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function codeEmailHtml(heading: string, code: string, context: string): string {
  return `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="color:#0B1F4B">${heading}</h2>
      <p style="color:#334155">${context}</p>
      <div style="font-size:32px;font-weight:900;letter-spacing:8px;background:#F1F5F9;padding:16px;border-radius:12px;text-align:center;color:#0B1F4B">${code}</div>
      <p style="color:#94A3B8;font-size:12px;margin-top:24px">This code expires in 10 minutes. If you didn't request this, you can safely ignore this email.</p>
    </div>
  `;
}

export async function sendVerificationEmail(to: string, code: string): Promise<boolean> {
  return sendEmail(to, 'Verify your Visa With Ease account', codeEmailHtml(
    'Verify your email', code, 'Enter this code to verify your Visa With Ease account.'
  ));
}

export async function send2faCodeEmail(to: string, code: string): Promise<boolean> {
  return sendEmail(to, 'Your Visa With Ease sign-in code', codeEmailHtml(
    'Your sign-in code', code, 'Enter this code to complete two-factor sign-in.'
  ));
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<boolean> {
  return sendEmail(to, 'Reset your Visa With Ease password', `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="color:#0B1F4B">Reset your password</h2>
      <p style="color:#334155">We received a request to reset your password. Click the button below to choose a new one.</p>
      <a href="${resetUrl}" style="display:inline-block;background:#1A56DB;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin:16px 0">Reset password</a>
      <p style="color:#94A3B8;font-size:12px;margin-top:24px">This link expires in 30 minutes. If you didn't request this, you can safely ignore this email.</p>
    </div>
  `);
}

export async function sendEligibilitySubmittedEmail(to: string, destination: string, categoryLabel: string, statusUrl: string): Promise<boolean> {
  return sendEmail(to, `We've received your ${destination} eligibility check`, `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="color:#0B1F4B">Your free eligibility check is in</h2>
      <p style="color:#334155">We've received your details and documents for a ${destination} ${categoryLabel.toLowerCase()} visa. Our team will review them and let you know whether you're eligible to go ahead — no payment is needed for this check.</p>
      <a href="${statusUrl}" style="display:inline-block;background:#1A56DB;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin:16px 0">Check your status</a>
      <p style="color:#94A3B8;font-size:12px;margin-top:24px">Bookmark this link — you can reopen it any time to see your result.</p>
    </div>
  `);
}

export async function sendEligibilityResultEmail(to: string, destination: string, categoryLabel: string, eligible: boolean, notes: string | undefined, statusUrl: string): Promise<boolean> {
  const heading = eligible ? "You're eligible to go ahead" : 'Update on your eligibility check';
  const color = eligible ? '#065F46' : '#991B1B';
  const bg = eligible ? '#D1FAE5' : '#FEF2F2';
  const headline = eligible
    ? `Based on what you submitted, you can go ahead and apply for your ${destination} ${categoryLabel.toLowerCase()} visa.`
    : `Based on what you submitted, we don't think you're eligible to apply for this ${destination} ${categoryLabel.toLowerCase()} visa right now.`;
  return sendEmail(to, `Your ${destination} eligibility result`, `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="color:#0B1F4B">${heading}</h2>
      <div style="background:${bg};color:${color};border-radius:10px;padding:14px 16px;font-weight:700;margin:12px 0">${headline}</div>
      ${notes ? `<p style="color:#334155">${escapeHtml(notes).replace(/\n/g, '<br>')}</p>` : ''}
      <a href="${statusUrl}" style="display:inline-block;background:#1A56DB;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin:16px 0">View details</a>
    </div>
  `);
}

/** Tells our own team a new free eligibility check is waiting. Goes to TEAM_NOTIFY_EMAIL, or the
 *  sending mailbox itself when that is not set. */
export async function sendNewEligibilityCheckTeamEmail(check: { id: string; destination: string; categoryLabel: string; nationality: string; applicantName: string; applicantEmail: string; phone?: string; documentCount: number }): Promise<boolean> {
  const to = process.env.TEAM_NOTIFY_EMAIL || process.env.SMTP_USER;
  if (!to) return false;
  const adminUrl = `${(process.env.VISA_FRONTEND_URL || process.env.FRONTEND_URL || 'http://localhost:5174').replace(/\/+$/, '')}/admin/visa`;
  const row = (k: string, v: string) => `<tr><td style="color:#64748B;padding:4px 12px 4px 0">${k}</td><td style="color:#0F172A;font-weight:600">${escapeHtml(v)}</td></tr>`;
  return sendEmail(to, `New eligibility check: ${check.destination} (${check.applicantName})`, `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px">
      <h2 style="color:#0B1F4B">New free eligibility check</h2>
      <table style="font-size:14px;border-collapse:collapse">
        ${row('Visa', `${check.destination} — ${check.categoryLabel}`)}
        ${row('Applicant', check.applicantName)}
        ${row('Nationality', check.nationality)}
        ${row('Email', check.applicantEmail)}
        ${check.phone ? row('Phone / WhatsApp', check.phone) : ''}
        ${row('Files uploaded', String(check.documentCount))}
        ${row('Reference', check.id)}
      </table>
      <a href="${adminUrl}" style="display:inline-block;background:#1A56DB;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin:20px 0">Review it in the admin</a>
    </div>
  `);
}
