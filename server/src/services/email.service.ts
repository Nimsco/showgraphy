import { createHash, createHmac, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { EmailActionToken } from '../models/index.js';

const mailConfigured = Boolean(env.SMTP_HOST && env.SMTP_FROM && (!env.SMTP_USER || env.SMTP_PASS));
const transporter = mailConfigured ? nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_SECURE,
  ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } } : {}),
}) : null;
let verificationCache: { expiresAt: number; result: Promise<void> } | null = null;

type EmailAction = 'verify-email' | 'password-reset';

export async function sendRegistrationCode(email: string, username: string, code: string) {
  if (!transporter) throw new Error('Email delivery is not configured.');
  try {
    await transporter.sendMail({
      from: env.SMTP_FROM,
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
  if (!transporter) throw new Error('Email delivery is not configured.');
  const record = await EmailActionToken.create({
    userId: user._id,
    tokenHash: registrationCodeHash(user.email, code),
    action: 'password-reset',
    expiresAt: new Date(Date.now() + 10 * 60_000),
    attempts: 0,
  });
  try {
    await transporter.sendMail({
      from: env.SMTP_FROM,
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
  if (!transporter) throw new Error('Email delivery is not configured.');
  const rawToken = randomBytes(32).toString('base64url');
  const expiresIn = action === 'verify-email' ? 24 * 60 * 60_000 : 30 * 60_000;
  const record = await EmailActionToken.create({ userId: user._id, tokenHash: emailActionHash(rawToken), action, expiresAt: new Date(Date.now() + expiresIn) });
  const path = action === 'verify-email' ? '/verify-email' : '/reset-password';
  const link = new URL(path, env.FRONTEND_URL);
  link.searchParams.set('token', rawToken);
  const task = action === 'verify-email' ? 'verify your email address' : 'reset your password';
  try {
    await transporter.sendMail({
      from: env.SMTP_FROM,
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
export function isEmailDeliveryConfigured() { return Boolean(transporter); }

export function logEmailDeliveryFailure(action: string, error: unknown) {
  const detail = error && typeof error === 'object' ? error as { code?: unknown; responseCode?: unknown } : {};
  console.error('[email] delivery failed', {
    action,
    code: typeof detail.code === 'string' ? detail.code : 'unknown',
    responseCode: typeof detail.responseCode === 'number' ? detail.responseCode : undefined,
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}
