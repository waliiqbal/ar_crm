import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ROLES, STAFF_ROLES } from '../config/constants.js';
import { allow, campusScope } from '../middleware/auth.js';
import { Eod } from '../models/Eod.js';
import { getRules } from '../models/Setting.js';
import { User } from '../models/User.js';
import { loadFixes, loadScans, localParts } from '../services/attendance.js';
import { audit } from '../utils/audit.js';
import { badRequest, conflict, forbidden, notFound, parse } from '../utils/http.js';
import { eodReminderEmail, sendMail } from '../utils/mailer.js';
import { todayLocal } from '../utils/time.js';

const router = Router();
const { SUPER_ADMIN: SA, REGIONAL_MANAGER: RM } = ROLES;
const ymdRe = /^\d{4}-\d{2}-\d{2}$/;

const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekday = (ymd) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
const joinedOf = (u) => u.joinedOn || (u.createdAt ? localParts(u.createdAt).ymd : '0000-00-00');

/** A day a report is expected: a working day, not a holiday, on or after joining, not in the future. */
function expected(u, date, rules, today) {
  if (date > today || date < joinedOf(u)) return false;
  if ((rules.holidays || []).some((h) => h.date === date)) return false;
  return (rules.workingDays || []).includes(weekday(date));
}

const reviewView = (r) => ({ done: !!r?.done, note: r?.note || '', by: r?.byName || '', at: r?.at || null });

function eodView(e) {
  return { id: e._id.toString(), text: e.text, sentAt: e.sentAt, rmReview: e.role === RM ? null : reviewView(e.rmReview), saReview: reviewView(e.saReview) };
}

const who = (u) => ({ id: u._id.toString(), name: u.name, role: u.role, designation: u.designation, campus: u.campus });

/**
 * Rows for these staff and dates: a sent report, or a Missing row.
 * Missing reason: "absent" (no scan and no correction that day), "today" (day still running) or "not_sent".
 */
export async function buildRows(users, dates, rules) {
  const today = todayLocal();
  const ids = users.map((u) => u._id);
  const from = dates[dates.length - 1];
  const to = dates[0];
  const [eods, scans, fixes] = await Promise.all([Eod.find({ user: { $in: ids }, date: { $gte: from, $lte: to } }), loadScans(ids, from, to), loadFixes('staff', ids, from, to)]);
  const byKey = new Map(eods.map((e) => [`${e.user}|${e.date}`, e]));
  const rows = [];
  for (const date of dates) {
    for (const u of users) {
      const e = byKey.get(`${u._id}|${date}`);
      if (e) {
        rows.push({ key: `${u._id}|${date}`, date, staff: who(u), sent: true, report: eodView(e) });
        continue;
      }
      if (!expected(u, date, rules, today)) continue;
      const uid = u._id.toString();
      const present = !!scans.get(uid)?.get(date)?.length || !!fixes.get(uid)?.get(date)?.checkIn;
      rows.push({ key: `${uid}|${date}`, date, staff: who(u), sent: false, missing: present ? (date === today ? 'today' : 'not_sent') : 'absent' });
    }
  }
  return rows;
}

/** Staff whose reports this person reads: Super Admin everyone, Regional Manager their campus without other RMs. */
async function readableStaff(req) {
  const q = { role: { $in: STAFF_ROLES }, isActive: true };
  const scope = campusScope(req.user);
  if (scope) {
    q.campus = { $in: scope };
    q.role = { $in: STAFF_ROLES.filter((r) => r !== RM) };
  } else if (req.query.campus && req.query.campus !== 'ALL') q.campus = String(req.query.campus).toUpperCase();
  if (req.query.role && req.query.role !== 'all') {
    if (scope && req.query.role === RM) return [];
    q.role = String(req.query.role);
  }
  return User.find(q).sort({ campus: 1, role: 1, name: 1 });
}

const myBox = (user) => (user.role === RM ? 'rmReview' : 'saReview');
const reviewedByMe = (row, user) => row.sent && row.report[myBox(user)]?.done;

/** EOD reports list. date=YYYY-MM-DD (default today) or last7. status: all | sent | missing | not_reviewed. */
router.get('/', allow(SA, RM), async (req, res) => {
  const today = todayLocal();
  const d = String(req.query.date || today);
  const dates = d === 'last7' ? Array.from({ length: 7 }, (_, i) => addDays(today, -i)) : ymdRe.test(d) ? [d] : [today];
  const users = await readableStaff(req);
  const rules = await getRules();
  const base = await buildRows(users, dates, rules);
  const st = String(req.query.status || 'all');
  const rows = base.filter((r) => (st === 'sent' ? r.sent : st === 'missing' ? !r.sent : st === 'not_reviewed' ? r.sent && !reviewedByMe(r, req.user) : true));
  const sent = base.filter((r) => r.sent);
  res.json({
    dates,
    rows,
    cards: { sent: sent.length, missing: base.length - sent.length, reviewed: sent.filter((r) => reviewedByMe(r, req.user)).length, waiting: sent.filter((r) => !reviewedByMe(r, req.user)).length },
  });
});

async function canRead(req, target) {
  if (target._id.equals(req.user._id)) return;
  if (req.user.role === SA) return;
  if (req.user.role === RM && target.campus === req.user.campus && target.role !== RM) return;
  throw forbidden();
}

/** One person's report for one day (sent or missing), with their last 6 working days. */
router.get('/day/:userId/:date', async (req, res) => {
  const { userId, date } = req.params;
  if (!mongoose.isValidObjectId(userId) || !ymdRe.test(date)) throw badRequest('Invalid report.');
  const u = await User.findById(userId);
  if (!u || !STAFF_ROLES.includes(u.role)) throw notFound('Staff member not found.');
  await canRead(req, u);
  const rules = await getRules();
  const today = todayLocal();
  const histDates = [];
  for (let d = date, i = 0; histDates.length < 6 && i < 40; i++, d = addDays(d, -1)) if (expected(u, d, rules, today) || d === date) histDates.push(d);
  const rows = await buildRows([u], histDates, rules);
  const row = rows.find((r) => r.date === date) || { key: `${userId}|${date}`, date, staff: who(u), sent: false, missing: 'not_expected' };
  const e = row.sent ? await Eod.findById(row.report.id) : null;
  const rm = u.role === RM ? null : await User.findOne({ role: RM, campus: u.campus, isActive: true }).select('name');
  res.json({
    ...row,
    reportsTo: u.role === RM ? 'Super Admin' : rm?.name || 'Regional Manager',
    history: rows.map((r) => ({ date: r.date, sent: r.sent, missing: r.missing || null })),
    canReview: {
      rm: !!e && req.user.role === RM && u.role !== RM && u.campus === req.user.campus && !e.rmReview?.done,
      sa: !!e && req.user.role === SA && !e.saReview?.done,
    },
    canRemind: !row.sent && row.missing !== 'absent' && [SA, RM].includes(req.user.role) && !u._id.equals(req.user._id),
  });
});

// Regional Manager or Super Admin marks the report reviewed (their own box only), with an optional note.
router.post('/:id/review', allow(SA, RM), async (req, res) => {
  const body = parse(z.object({ note: z.string().trim().max(1000).optional().default('') }), req.body || {});
  const e = await Eod.findById(req.params.id).catch(() => null);
  if (!e) throw notFound('Report not found.');
  const box = myBox(req.user);
  if (req.user.role === RM && (e.campus !== req.user.campus || e.role === RM)) throw forbidden();
  if (e[box]?.done) throw conflict('You have already reviewed this report.');
  e[box] = { done: true, note: body.note, by: req.user._id, byName: req.user.name, at: new Date() };
  await e.save();
  await audit(req, { action: 'eod.review', entity: 'Eod', entityId: e._id, campus: e.campus, details: { name: e.name, date: e.date, box } });
  res.json({ report: eodView(e) });
});

// Staff send today's report. Once sent it is locked.
router.post('/', allow(...STAFF_ROLES), async (req, res) => {
  const body = parse(z.object({ text: z.string().trim().min(10, 'Write a little more about the work done today.').max(4000) }), req.body);
  const date = todayLocal();
  if (await Eod.exists({ user: req.user._id, date })) throw conflict("You have already sent today's report. It is locked.");
  const e = await Eod.create({ user: req.user._id, campus: req.user.campus, role: req.user.role, name: req.user.name, date, text: body.text });
  res.status(201).json({ report: eodView(e), date });
});

// My reports: today's state and the last 14 days.
router.get('/mine', allow(...STAFF_ROLES), async (req, res) => {
  const today = todayLocal();
  const rules = await getRules();
  const dates = Array.from({ length: 14 }, (_, i) => addDays(today, -i));
  const rows = await buildRows([req.user], dates, rules);
  const todayRow = rows.find((r) => r.date === today);
  res.json({ today, sentToday: todayRow?.sent ? todayRow.report : null, reportsTo: req.user.role === RM ? 'Super Admin' : 'your Regional Manager', rows });
});

// Email a reminder to someone who has not sent the report.
router.post('/remind', allow(SA, RM), async (req, res) => {
  const body = parse(z.object({ user: z.string().refine(mongoose.isValidObjectId), date: z.string().regex(ymdRe) }), req.body);
  const u = await User.findById(body.user);
  if (!u || !STAFF_ROLES.includes(u.role)) throw notFound('Staff member not found.');
  await canRead(req, u);
  if (await Eod.exists({ user: u._id, date: body.date })) throw conflict('This report has already been sent.');
  await sendMail({ to: u.email, ...eodReminderEmail({ name: u.name, date: body.date }) });
  res.json({ message: `Reminder emailed to ${u.name}.` });
});

export default router;
