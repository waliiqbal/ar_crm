import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../config/constants.js';
import { allow, assertCampus, campusScope } from '../middleware/auth.js';
import { getRules } from '../models/Setting.js';
import { Student } from '../models/Student.js';
import { Voucher } from '../models/Voucher.js';
import { generateDueVouchers, onAdmissionPaidChange, voucherPublic } from '../services/vouchers.js';
import { audit } from '../utils/audit.js';
import { badRequest, forbidden, notFound, parse } from '../utils/http.js';
import { thisMonthLocal, todayLocal } from '../utils/time.js';

const router = Router();
const VIEW = [ROLES.SUPER_ADMIN, ROLES.REGIONAL_MANAGER, ROLES.ADMIN];
const toR = (p) => Math.round((p || 0) / 100);

/**
 * Fees list. type=monthly (default) or admission. month=YYYY-MM.
 * status: all | paid | unpaid | overdue. q: name or roll no. course: course id (monthly only).
 * Cards are counted over the same filters, without status.
 */
router.get('/', allow(...VIEW), async (req, res) => {
  const type = req.query.type === 'admission' ? 'admission' : 'monthly';
  const q = { type, status: { $ne: 'cancelled' } };
  const scope = campusScope(req.user);
  if (scope) q.campus = { $in: scope };
  else if (req.query.campus && req.query.campus !== 'ALL') q.campus = String(req.query.campus).toUpperCase();
  const month = String(req.query.month || '');
  if (/^\d{4}-\d{2}$/.test(month)) q.month = month;
  else if (type === 'monthly') q.month = thisMonthLocal();
  const text = String(req.query.q || '').trim();
  if (text) {
    const rx = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$or = [{ studentName: rx }, { rollNo: rx }, { voucherNo: rx }];
  }
  if (req.query.course && req.query.course !== 'all') {
    const ids = await Student.find({ 'enrollments.course': String(req.query.course) }).distinct('_id');
    q.student = { $in: ids };
  }
  const base = await Voucher.find(q).sort({ status: -1, rollNo: 1, part: 1 });
  const today = todayLocal();
  const isOverdue = (v) => v.status === 'unpaid' && today > v.dueDate;
  const st = String(req.query.status || 'all');
  const list = base.filter((v) => (st === 'paid' ? v.status === 'paid' : st === 'unpaid' ? v.status === 'unpaid' : st === 'overdue' ? isOverdue(v) : true));
  const page = Math.max(1, Number(req.query.page) || 1);
  const per = Math.min(Number(req.query.per) || 20, 200);
  const paid = base.filter((v) => v.status === 'paid');
  const unpaid = base.filter((v) => v.status === 'unpaid');
  res.json({
    month: q.month || null,
    vouchers: list.slice((page - 1) * per, page * per).map((v) => voucherPublic(v, { withLines: false })),
    total: list.length,
    page,
    per,
    cards: {
      billed: toR(base.reduce((a, v) => a + v.totalPaisa, 0)),
      collected: toR(paid.reduce((a, v) => a + v.totalPaisa, 0)),
      toCollect: toR(unpaid.reduce((a, v) => a + v.totalPaisa, 0)),
      paidCount: paid.length,
      unpaidCount: unpaid.length,
      overdueCount: base.filter(isOverdue).length,
      cash: paid.filter((v) => v.payment.method === 'cash').length,
      bank: paid.filter((v) => v.payment.method === 'bank').length,
    },
  });
});

// Super Admin can run the monthly voucher job by hand (it also runs by itself every hour).
router.post('/generate', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const r = await generateDueVouchers();
  await audit(req, { action: 'voucher.generate', entity: 'Voucher', details: r });
  res.json(r);
});

// Vouchers of one student (staff) or of the logged-in student.
router.get('/student/:studentId', async (req, res) => {
  let student;
  if (req.params.studentId === 'me') {
    if (req.user.role !== ROLES.STUDENT) throw forbidden();
    student = await Student.findOne({ user: req.user._id });
  } else {
    if (!VIEW.includes(req.user.role)) throw forbidden();
    student = await Student.findById(req.params.studentId);
    if (student) assertCampus(req.user, student.campus);
  }
  if (!student) throw notFound('Student not found.');
  const list = await Voucher.find({ student: student._id, status: { $ne: 'cancelled' } }).sort({ type: 1, month: -1, part: -1 });
  res.json({ vouchers: list.map((v) => voucherPublic(v)) });
});

async function loadVoucher(req) {
  const v = await Voucher.findById(req.params.id);
  if (!v) throw notFound('Voucher not found.');
  if (req.user.role === ROLES.STUDENT) {
    const s = await Student.findOne({ user: req.user._id }).select('_id');
    if (!s || !s._id.equals(v.student)) throw notFound('Voucher not found.');
  } else {
    if (!VIEW.includes(req.user.role)) throw forbidden();
    assertCampus(req.user, v.campus);
  }
  return v;
}

// One voucher with everything needed to print it.
router.get('/:id', async (req, res) => {
  const v = await loadVoucher(req);
  const [rules, s] = await Promise.all([getRules(), Student.findById(v.student)]);
  res.json({
    voucher: voucherPublic(v),
    student: s ? { name: s.name, rollNo: s.rollNo, fatherName: s.fatherName, courses: s.enrollments.map((e) => e.shortName || e.courseName) } : null,
    bank: { name: rules.bankName, title: rules.bankAccountTitle, accountNo: rules.bankAccountNo },
  });
});

// Admin marks a voucher Paid: cash at the campus, or bank after checking the bank statement.
router.post('/:id/pay', allow(ROLES.ADMIN), async (req, res) => {
  const body = parse(
    z.object({
      method: z.enum(['cash', 'bank'], { error: 'Choose Cash or Bank.' }),
      reference: z.string().trim().max(60).optional().default(''),
      paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
    req.body
  );
  const v = await loadVoucher(req);
  if (v.status === 'paid') throw badRequest('This voucher is already Paid.');
  if (v.status === 'cancelled') throw badRequest('This voucher was cancelled.');
  const today = todayLocal();
  const paidOn = body.paidOn || today;
  if (paidOn > today) throw badRequest('The payment date cannot be in the future.');
  v.status = 'paid';
  v.payment = { paidOn, method: body.method, reference: body.method === 'bank' ? body.reference : '', by: req.user._id, byName: req.user.name, at: new Date() };
  v.history.push({ at: new Date(), byName: req.user.name, action: 'paid', note: `${body.method === 'cash' ? 'Cash at campus' : 'Bank'}${body.reference ? ` · ${body.reference}` : ''}` });
  await v.save();
  if (v.type === 'admission') await onAdmissionPaidChange(v);
  await audit(req, { action: 'voucher.pay', entity: 'Voucher', entityId: v._id, campus: v.campus, details: { voucherNo: v.voucherNo, student: v.studentName, amount: toR(v.totalPaisa), method: body.method } });
  res.json({ voucher: voucherPublic(v) });
});

// A Paid voucher can only be changed by Super Admin, with a reason.
router.post('/:id/unpay', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const body = parse(z.object({ reason: z.string().trim().min(3, 'Write why the payment is being undone.').max(300) }), req.body);
  const v = await loadVoucher(req);
  if (v.status !== 'paid') throw badRequest('This voucher is not Paid.');
  v.history.push({ at: new Date(), byName: req.user.name, action: 'undone', note: `Was paid ${v.payment.paidOn} (${v.payment.method}). Reason: ${body.reason}` });
  v.status = 'unpaid';
  v.payment = { paidOn: null, method: null, reference: '', by: null, byName: '', at: null };
  await v.save();
  if (v.type === 'admission') await onAdmissionPaidChange(v);
  await audit(req, { action: 'voucher.unpay', entity: 'Voucher', entityId: v._id, campus: v.campus, details: { voucherNo: v.voucherNo, student: v.studentName, reason: body.reason } });
  res.json({ voucher: voucherPublic(v) });
});

export default router;
