import { createHash, createHmac, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { EmailActionToken } from '../models/index.js';

const smtpAuthConfigured = Boolean(env.SMTP_USER && env.SMTP_PASS);
const smtpAuthIsConsistent = Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASS);
const smtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_FROM && smtpAuthIsConsistent);
const resendApiKey = env.RESEND_API_KEY || env.RESEND_API;
const resendFrom = env.RESEND_FROM || env.SMTP_FROM;
const resendConfigured = Boolean(resendApiKey && resendFrom);
const emailProvider = env.EMAIL_PROVIDER === 'auto'
  ? (resendApiKey ? 'resend' : 'smtp')
  : env.EMAIL_PROVIDER;
const mailConfigured = emailProvider === 'resend' ? resendConfigured : smtpConfigured;
const transporter = emailProvider === 'smtp' && smtpConfigured ? nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_SECURE,
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
  ...(smtpAuthConfigured ? { auth: { user: env.SMTP_USER!, pass: env.SMTP_PASS! } } : {}),
}) : null;
let verificationCache: { expiresAt: number; result: Promise<void> } | null = null;

type EmailAction = 'verify-email' | 'password-reset';
type OutgoingEmail = { to: string; subject: string; text: string; html: string };

export async function sendRegistrationCode(email: string, username: string, code: string) {
  try {
    await sendEmail({
      to: email,
      subject: 'Your Showgraphy registration code',
      text: `Hello @${username},\n\nYour Showgraphy verification code is ${code}. It expires in 10 minutes and can only be used once.`,
      html: `<p>Hello @${escapeHtml(username)},</p><p>Your Showgraphy verification code is <strong>${escapeHtml(code)}</strong>.</p><p>It expires in 10 minutes and can only be used once.</p>`,
    });
  } catch (error) {
    logEmailDeliveryFailure('registration-code', error);
    throw error;
  }
}

export function registrationCodeHash(email: string, code: string) {
  return createHmac('sha256', env.CSRF_SECRET ?? '').update(`${email}:${code}`).digest('hex');
}

export async function verifyEmailDelivery() {
  if (emailProvider === 'resend') {
    if (!resendConfigured) throw new Error('Resend email delivery is not configured.');
    return;
  }
  if (!transporter) throw new Error('Email delivery is not configured.');
  if (!verificationCache || verificationCache.expiresAt <= Date.now()) {
    const result = transporter.verify().then(() => undefined).catch((error: unknown) => {
      logEmailDeliveryFailure('smtp-verification', error);
      throw new Error('Email delivery is temporarily unavailable.');
    });
    verificationCache = { expiresAt: Date.now() + 30_000, result };
  }
  return verificationCache.result;
}

export async function sendPasswordResetCode(user: { _id: unknown; username: string; email: string }, code: string) {
  const record = await EmailActionToken.create({
    userId: user._id,
    tokenHash: registrationCodeHash(user.email, code),
    action: 'password-reset',
    expiresAt: new Date(Date.now() + 10 * 60_000),
    attempts: 0,
  });
  try {
    await sendEmail({
      to: user.email,
      subject: 'Your Showgraphy password reset code',
      text: `Hello @${user.username},\n\nYour password reset code is ${code}. It expires in 10 minutes and can only be used once. If you did not request this, you can ignore this email.`,
      html: `<p>Hello @${escapeHtml(user.username)},</p><p>Your password reset code is <strong>${escapeHtml(code)}</strong>.</p><p>It expires in 10 minutes and can only be used once. If you did not request this, you can ignore this email.</p>`,
    });
  } catch (error) {
    await record.deleteOne();
    throw error;
  }
  await EmailActionToken.updateMany({ userId: user._id, action: 'password-reset', consumedAt: null, _id: { $ne: record._id } }, { $set: { consumedAt: new Date() } });
}

export async function sendAccountActionEmail(user: { _id: unknown; username: string; email: string }, action: EmailAction) {
  const rawToken = randomBytes(32).toString('base64url');
  const expiresIn = action === 'verify-email' ? 24 * 60 * 60_000 : 30 * 60_000;
  const record = await EmailActionToken.create({ userId: user._id, tokenHash: emailActionHash(rawToken), action, expiresAt: new Date(Date.now() + expiresIn) });
  const path = action === 'verify-email' ? '/verify-email' : '/reset-password';
  const link = new URL(path, env.FRONTEND_URL);
  link.searchParams.set('token', rawToken);
  const task = action === 'verify-email' ? 'verify your email address' : 'reset your password';
  try {
    await sendEmail({
      to: user.email,
      subject: action === 'verify-email' ? 'Verify your Showgraphy email' : 'Reset your Showgraphy password',
      text: `Hello @${user.username},\n\nUse this link to ${task}: ${link.toString()}\n\nThe link expires in ${action === 'verify-email' ? '24 hours' : '30 minutes'}. If you did not request this, you can ignore this email.`,
      html: `<p>Hello @${escapeHtml(user.username)},</p><p><a href="${escapeHtml(link.toString())}">Continue to ${task}</a></p><p>This link expires in ${action === 'verify-email' ? '24 hours' : '30 minutes'}. If you did not request this, you can ignore this email.</p>`,
    });
  } catch (error) {
    await record.deleteOne();
    throw error;
  }
  await EmailActionToken.updateMany({ userId: user._id, action, consumedAt: null, _id: { $ne: record._id } }, { $set: { consumedAt: new Date() } });
  return true;
}

export function emailActionHash(token: string) { return createHash('sha256').update(token).digest('hex'); }
export function isEmailDeliveryConfigured() { return mailConfigured; }

async function sendEmail(message: OutgoingEmail) {
  if (emailProvider === 'resend') {
    if (!resendApiKey || !resendFrom) throw Object.assign(new Error('Resend email delivery is not configured.'), { code: 'RESEND_FROM_MISSING' });
    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${resendApiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: resendFrom, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (cause) {
      throw Object.assign(new Error('Resend email delivery request failed.'), { code: emailErrorCode(cause) });
    }
    if (!response.ok) {
      const providerResponse = await response.json().catch(() => null) as { name?: unknown; code?: unknown } | null;
      throw Object.assign(new Error('Resend rejected the email request.'), {
        code: `RESEND_HTTP_${response.status}`,
        responseCode: response.status,
        providerCode: safeProviderCode(providerResponse?.name ?? providerResponse?.code),
      });
    }
    return;
  }
  if (!transporter || !env.SMTP_FROM) throw new Error('Email delivery is not configured.');
  await transporter.sendMail({ from: env.SMTP_FROM, ...message });
}

export function logEmailDeliveryFailure(action: string, error: unknown) {
  const detail = error && typeof error === 'object' ? error as { code?: unknown; responseCode?: unknown; providerCode?: unknown; cause?: unknown; name?: unknown } : {};
  const cause = detail.cause && typeof detail.cause === 'object' ? detail.cause as { code?: unknown } : {};
  console.error('[email] delivery failed', {
    action,
    code: typeof detail.code === 'string' ? detail.code : typeof cause.code === 'string' ? cause.code : detail.name === 'TimeoutError' ? 'ETIMEDOUT' : 'unknown',
    responseCode: typeof detail.responseCode === 'number' ? detail.responseCode : undefined,
    providerCode: typeof detail.providerCode === 'string' ? detail.providerCode : undefined,
  });
}

function safeProviderCode(value: unknown) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : undefined;
}

function emailErrorCode(error: unknown) {
  if (!error || typeof error !== 'object') return 'RESEND_REQUEST_FAILED';
  const detail = error as { name?: unknown; cause?: unknown };
  const cause = detail.cause && typeof detail.cause === 'object' ? detail.cause as { code?: unknown } : {};
  if (typeof cause.code === 'string') return cause.code;
  return detail.name === 'TimeoutError' ? 'ETIMEDOUT' : 'RESEND_REQUEST_FAILED';
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}
