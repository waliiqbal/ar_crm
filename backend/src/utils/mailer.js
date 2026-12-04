import nodemailer from 'nodemailer';
import { env, isTest } from '../config/env.js';

let transport = null;
// In tests and MAIL_MODE=log, emails are kept here instead of being sent.
export const outbox = [];

function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.email.host,
      port: env.email.port,
      secure: env.email.port === 465,
      auth: { user: env.email.user, pass: env.email.pass },
    });
  }
  return transport;
}

export async function sendMail({ to, subject, text, html }) {
  if (isTest || env.mailMode === 'log') {
    outbox.push({ to, subject, text, html, at: new Date() });
    if (!isTest) console.log(`\n[mail:log] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return { logged: true };
  }
  return getTransport().sendMail({ from: `AR Aerospace CRM <${env.email.from}>`, to, subject, text, html });
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;background:#f3f5f8;font-family:Arial,sans-serif;color:#18212e">
<div style="max-width:520px;margin:24px auto;background:#fff;border:1px solid #dde1e7;border-radius:8px;overflow:hidden">
<div style="background:#0f1b2d;color:#fff;padding:16px 22px;font-weight:bold;font-size:16px">AR Aerospace CRM</div>
<div style="padding:22px"><h2 style="margin:0 0 12px;font-size:18px">${esc(title)}</h2>${bodyHtml}</div>
<div style="padding:12px 22px;background:#f7f8fa;color:#6b7686;font-size:12px">This is an automatic email. Do not share your password or code with anyone.</div>
</div></body></html>`;
}

export function welcomeEmail({ name, email, password, roleLabel, extraLine }) {
  const loginUrl = `${env.appUrl}/login`;
  const text = `Hello ${name},

Your AR Aerospace CRM account is ready (${roleLabel}).

Login page: ${loginUrl}
Email: ${email}
Password: ${password}
${extraLine ? `${extraLine}\n` : ''}
Please change your password after you log in.`;
  const html = layout('Your account is ready', `<p>Hello ${esc(name)},</p><p>Your AR Aerospace CRM account is ready (${esc(roleLabel)}).</p>
<table style="border-collapse:collapse;margin:12px 0;font-size:14px">
<tr><td style="padding:4px 12px 4px 0;color:#6b7686">Email</td><td><b>${esc(email)}</b></td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#6b7686">Password</td><td><b style="font-family:monospace;font-size:16px">${esc(password)}</b></td></tr>
${extraLine ? `<tr><td colspan="2" style="padding-top:6px">${esc(extraLine)}</td></tr>` : ''}</table>
<p><a href="${loginUrl}" style="display:inline-block;background:#1d5fbf;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px">Open the login page</a></p>
<p style="color:#6b7686;font-size:13px">Please change your password after you log in.</p>`);
  return { subject: 'Your AR Aerospace CRM login', text, html };
}

export function otpEmail({ name, code, minutes }) {
  const text = `Hello ${name},

Your code to reset your AR Aerospace CRM password is: ${code}

It works once and expires in ${minutes} minutes. If you did not ask for this, ignore this email.`;
  const html = layout('Password reset code', `<p>Hello ${esc(name)},</p><p>Use this code to reset your password:</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:bold;font-family:monospace;margin:14px 0">${esc(code)}</p>
<p style="color:#6b7686;font-size:13px">It works once and expires in ${minutes} minutes. If you did not ask for this, ignore this email.</p>`);
  return { subject: 'Your password reset code', text, html };
}

export function eodReminderEmail({ name, date }) {
  const url = `${env.appUrl}/my-eod`;
  const text = `Hello ${name},\n\nYour end of day report for ${date} has not been sent yet. Please send it here: ${url}`;
  const html = layout('EOD report reminder', `<p>Hello ${esc(name)},</p><p>Your end of day report for <b>${esc(date)}</b> has not been sent yet.</p><p><a href="${url}" style="display:inline-block;background:#1d5fbf;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px">Send my EOD report</a></p>`);
  return { subject: 'Reminder: send your EOD report', text, html };
}
