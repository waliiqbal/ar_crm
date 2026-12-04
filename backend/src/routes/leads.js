import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../config/constants.js';
import { allow, assertCampus, campusScope } from '../middleware/auth.js';
import { Campus } from '../models/Campus.js';
import { LEAD_CLOSED, LEAD_SOURCES, LEAD_STATUSES, Lead } from '../models/Lead.js';
import { audit } from '../utils/audit.js';
import { badRequest, notFound, parse } from '../utils/http.js';
import { todayLocal } from '../utils/time.js';

const router = Router();
const VIEW = [ROLES.SUPER_ADMIN, ROLES.REGIONAL_MANAGER, ROLES.ADMIN];
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-05.');

const leadFields = {
  name: z.string().trim().min(2, 'Enter the name.').max(80),
  phone: z.string().trim().min(7, 'Enter a phone number.').max(20),
  source: z.enum(LEAD_SOURCES, { error: 'Choose a source.' }),
  status: z.enum(LEAD_STATUSES, { error: 'Choose a status.' }),
  nextCall: ymd.optional().nullable(),
  note: z.string().trim().max(500).optional().default(''),
};

async function load(req) {
  const lead = await Lead.findById(req.params.id);
  if (!lead) throw notFound('Lead not found.');
  assertCampus(req.user, lead.campus);
  return lead;
}

const actor = (req) => ({ by: req.user._id, byName: req.user.name });

router.get('/meta', allow(...VIEW), (_req, res) => {
  res.json({ sources: LEAD_SOURCES, statuses: LEAD_STATUSES });
});

/**
 * List with filters: campus (Super Admin), month (YYYY-MM), date (YYYY-MM-DD), status, source, q (name / phone),
 * due=today for today's (and overdue) follow-ups. Cards are counted over the same filters, without status.
 */
router.get('/', allow(...VIEW), async (req, res) => {
  const q = {};
  const scope = campusScope(req.user);
  if (scope) q.campus = { $in: scope };
  else if (req.query.campus && req.query.campus !== 'ALL') q.campus = String(req.query.campus).toUpperCase();
  if (req.query.date) q.date = String(req.query.date);
  else if (req.query.month && req.query.month !== 'all') q.date = { $regex: `^${String(req.query.month).replace(/[^\d-]/g, '')}` };
  if (req.query.source && req.query.source !== 'All') q.source = String(req.query.source);
  if (req.query.due === 'today') {
    q.nextCall = { $lte: todayLocal() };
    q.status = { $nin: LEAD_CLOSED };
  }
  const text = String(req.query.q || '').trim();
  if (text) {
    const rx = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$or = [{ name: rx }, { phone: rx }];
  }
  const base = await Lead.find(q).sort({ date: -1, createdAt: -1 });
  const st = String(req.query.status || 'All');
  const list = st === 'All' ? base : st === 'Pending' ? base.filter((l) => !LEAD_CLOSED.includes(l.status)) : base.filter((l) => l.status === st);
  const page = Math.max(1, Number(req.query.page) || 1);
  const per = Math.min(Number(req.query.per) || 20, 100);
  res.json({
    leads: list.slice((page - 1) * per, page * per).map((l) => l.toPublic()),
    total: list.length,
    page,
    per,
    cards: {
      total: base.length,
      pending: base.filter((l) => !LEAD_CLOSED.includes(l.status)).length,
      admitted: base.filter((l) => l.status === 'Admitted').length,
      lost: base.filter((l) => l.status === 'Lost').length,
    },
  });
});

router.get('/:id', allow(...VIEW), async (req, res) => {
  const lead = await load(req);
  res.json({ lead: lead.toPublic({ withHistory: true }) });
});

// Admin adds leads for their campus. Super Admin may add for any campus.
router.post('/', allow(ROLES.ADMIN, ROLES.SUPER_ADMIN), async (req, res) => {
  const body = parse(z.object({ ...leadFields, campus: z.string().trim().toUpperCase().optional() }), req.body);
  const campus = req.user.role === ROLES.ADMIN ? req.user.campus : body.campus;
  if (!campus || !(await Campus.exists({ code: campus }))) throw badRequest('Choose a campus.');
  const closed = LEAD_CLOSED.includes(body.status);
  const lead = await Lead.create({
    campus,
    name: body.name,
    phone: body.phone,
    source: body.source,
    status: body.status,
    nextCall: closed ? null : body.nextCall || null,
    note: body.note,
    date: todayLocal(),
    createdBy: req.user._id,
    followUps: [{ ...actor(req), status: body.status, text: `Lead added. Source: ${body.source}.${body.note ? ` ${body.note}` : ''}` }],
  });
  await audit(req, { action: 'lead.create', entity: 'Lead', entityId: lead._id, campus, details: { name: lead.name } });
  res.status(201).json({ lead: lead.toPublic({ withHistory: true }) });
});

// Edit details. A status change is written to the history on its own.
router.put('/:id', allow(ROLES.ADMIN, ROLES.SUPER_ADMIN), async (req, res) => {
  const body = parse(z.object(leadFields), req.body);
  const lead = await load(req);
  const old = lead.status;
  Object.assign(lead, { name: body.name, phone: body.phone, source: body.source, status: body.status, note: body.note });
  lead.nextCall = LEAD_CLOSED.includes(body.status) ? null : body.nextCall || null;
  if (old !== body.status) lead.followUps.push({ ...actor(req), status: body.status, text: `Status changed from ${old} to ${body.status}.` });
  await lead.save();
  await audit(req, { action: 'lead.update', entity: 'Lead', entityId: lead._id, campus: lead.campus, details: { name: lead.name, status: lead.status } });
  res.json({ lead: lead.toPublic({ withHistory: true }) });
});

// Save what happened on a call, the new status and the next call date.
router.post('/:id/follow-ups', allow(ROLES.ADMIN, ROLES.SUPER_ADMIN), async (req, res) => {
  const body = parse(z.object({ text: z.string().trim().min(2, 'Write what happened on the call.').max(1000), status: z.enum(LEAD_STATUSES), nextCall: ymd.optional().nullable() }), req.body);
  const lead = await load(req);
  if (LEAD_CLOSED.includes(lead.status)) throw badRequest(`This lead is ${lead.status}. Change its status with Edit to add follow-ups.`);
  lead.followUps.push({ ...actor(req), status: body.status, text: body.text });
  lead.status = body.status;
  lead.nextCall = LEAD_CLOSED.includes(body.status) ? null : body.nextCall || null;
  await lead.save();
  await audit(req, { action: 'lead.follow_up', entity: 'Lead', entityId: lead._id, campus: lead.campus, details: { name: lead.name, status: lead.status } });
  res.status(201).json({ lead: lead.toPublic({ withHistory: true }) });
});

export default router;
