import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../config/constants.js';
import { allow, assertCampus, campusScope } from '../middleware/auth.js';
import { Campus } from '../models/Campus.js';
import { EXPENSE_CATEGORIES, FinanceEntry, INCOME_CATEGORIES } from '../models/FinanceEntry.js';
import { SalarySlip } from '../models/SalarySlip.js';
import { Voucher } from '../models/Voucher.js';
import { audit } from '../utils/audit.js';
import { badRequest, forbidden, notFound, parse, toPaisa } from '../utils/http.js';
import { addMonths, thisMonthLocal, todayLocal } from '../utils/time.js';

const router = Router();
const { SUPER_ADMIN: SA, REGIONAL_MANAGER: RM, ADMIN } = ROLES;
const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;
const toR = (p) => Math.round((p || 0) / 100);

export const GROUPS = {
  income: [
    ['Fee income', ['Admission fees', 'Monthly fees']],
    ['Other income', INCOME_CATEGORIES],
  ],
  expense: [
    ['Staff', ['Salaries']],
    ['Premises', ['Rent', 'Electricity and gas', 'Internet and phone', 'Maintenance']],
    ['Operations', ['Stationery', 'Other expense']],
    ['Marketing', ['Marketing']],
  ],
};

/**
 * Money for one month by kind → category → campus (paisa).
 * Fee income = vouchers Paid in that month (by paid-on date). Salaries = salary slips of that month.
 * Everything else = entries typed on the Expenses / other income page.
 */
export async function monthMoney(campuses, month) {
  const out = { income: {}, expense: {} };
  const add = (kind, cat, campus, p) => {
    out[kind][cat] ??= {};
    out[kind][cat][campus] = (out[kind][cat][campus] || 0) + p;
  };
  const [vouchers, slips, entries] = await Promise.all([
    Voucher.find({ campus: { $in: campuses }, status: 'paid', 'payment.paidOn': { $gte: `${month}-01`, $lte: `${month}-31` } }).select('campus type totalPaisa'),
    SalarySlip.find({ campus: { $in: campuses }, month }).select('campus payablePaisa'),
    FinanceEntry.find({ campus: { $in: campuses }, month }).select('kind campus category amountPaisa'),
  ]);
  for (const v of vouchers) add('income', v.type === 'admission' ? 'Admission fees' : 'Monthly fees', v.campus, v.totalPaisa);
  for (const s of slips) add('expense', 'Salaries', s.campus, s.payablePaisa);
  for (const e of entries) add(e.kind, e.category, e.campus, e.amountPaisa);
  const total = (kind, campus) => Object.values(out[kind]).reduce((a, byC) => a + (campus ? byC[campus] || 0 : Object.values(byC).reduce((x, y) => x + y, 0)), 0);
  return { ...out, total, slipsMade: slips.length > 0 };
}

async function campusList(req) {
  const scope = campusScope(req.user);
  if (scope) return scope;
  const c = String(req.query.campus || 'ALL').toUpperCase();
  if (c !== 'ALL') return [c];
  return (await Campus.find({ isActive: true }).sort({ name: 1 })).map((x) => x.code);
}

/** Income or expense statement for a month: by category and campus, vs last month, and 6 months of totals. */
router.get('/statement', allow(SA), async (req, res) => {
  const kind = req.query.kind === 'expense' ? 'expense' : 'income';
  const month = monthRe.test(String(req.query.month || '')) ? String(req.query.month) : thisMonthLocal();
  const campuses = await campusList(req);
  const prevMonth = addMonths(month, -1);
  const [cur, prev] = await Promise.all([monthMoney(campuses, month), monthMoney(campuses, prevMonth)]);
  const trend = [];
  for (let i = 5; i >= 0; i--) {
    const m = addMonths(month, -i);
    const x = i === 0 ? cur : i === 1 ? prev : await monthMoney(campuses, m);
    trend.push({ month: m, income: toR(x.total('income')), expense: toR(x.total('expense')) });
  }
  const groups = GROUPS[kind].map(([name, cats]) => ({
    name,
    rows: cats.map((cat) => ({
      category: cat,
      byCampus: Object.fromEntries(campuses.map((c) => [c, toR(cur[kind][cat]?.[c])])),
      total: toR(Object.values(cur[kind][cat] || {}).reduce((a, b) => a + b, 0)),
      prev: toR(Object.values(prev[kind][cat] || {}).reduce((a, b) => a + b, 0)),
    })),
  }));
  res.json({
    kind,
    month,
    prevMonth,
    campuses,
    groups,
    totals: {
      byCampus: Object.fromEntries(campuses.map((c) => [c, { income: toR(cur.total('income', c)), expense: toR(cur.total('expense', c)) }])),
      income: toR(cur.total('income')),
      expense: toR(cur.total('expense')),
      prevIncome: toR(prev.total('income')),
      prevExpense: toR(prev.total('expense')),
    },
    slipsMade: cur.slipsMade,
    trend,
  });
});

/* ------------------------------------------------------------ entries ---- */

const entryView = (e) => ({ id: e._id.toString(), kind: e.kind, campus: e.campus, date: e.date, category: e.category, description: e.description, amount: toR(e.amountPaisa), method: e.method, by: e.byName, createdAt: e.createdAt });

router.get('/categories', (_req, res) => res.json({ expense: EXPENSE_CATEGORIES, income: INCOME_CATEGORIES }));

router.get('/entries', allow(SA, RM, ADMIN), async (req, res) => {
  const month = monthRe.test(String(req.query.month || '')) ? String(req.query.month) : thisMonthLocal();
  const q = { month, campus: { $in: await campusList(req) } };
  if (['income', 'expense'].includes(req.query.kind)) q.kind = req.query.kind;
  const list = await FinanceEntry.find(q).sort({ date: -1, createdAt: -1 });
  const sum = (k) => toR(list.filter((e) => e.kind === k).reduce((a, e) => a + e.amountPaisa, 0));
  res.json({ month, entries: list.map(entryView), totals: { expense: sum('expense'), income: sum('income') } });
});

const ALL_CATS = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];
const entrySchema = z.object({
  kind: z.enum(['income', 'expense']),
  campus: z.string().trim().toUpperCase().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date.'),
  category: z.string().refine((c) => ALL_CATS.includes(c), 'Choose a category.'),
  description: z.string().trim().max(300).optional().default(''),
  amount: z.coerce.number().positive('Enter the amount.').max(100_000_000),
  method: z.enum(['cash', 'bank']).optional().default('cash'),
});

// Admin, Regional Manager or Super Admin records a bill paid or other income received.
router.post('/entries', allow(SA, RM, ADMIN), async (req, res) => {
  const body = parse(entrySchema, req.body);
  const campus = req.user.role === SA ? body.campus : req.user.campus;
  if (!campus || !(await Campus.exists({ code: campus }))) throw badRequest('Choose a campus.');
  assertCampus(req.user, campus);
  if (body.date > todayLocal()) throw badRequest('The date cannot be in the future.');
  const okCat = body.kind === 'income' ? INCOME_CATEGORIES.includes(body.category) : !INCOME_CATEGORIES.includes(body.category);
  if (!okCat) throw badRequest('This category does not match income / expense.');
  const e = await FinanceEntry.create({ ...body, campus, month: body.date.slice(0, 7), amountPaisa: toPaisa(body.amount), by: req.user._id, byName: req.user.name });
  await audit(req, { action: `finance.${body.kind}_add`, entity: 'FinanceEntry', entityId: e._id, campus, details: { category: e.category, amount: body.amount, date: e.date } });
  res.status(201).json({ entry: entryView(e) });
});

// The person who entered it (same month) or Super Admin can delete.
router.delete('/entries/:id', allow(SA, RM, ADMIN), async (req, res) => {
  const e = await FinanceEntry.findById(req.params.id).catch(() => null);
  if (!e) throw notFound('Entry not found.');
  assertCampus(req.user, e.campus);
  if (req.user.role !== SA && (!e.by?.equals(req.user._id) || e.month !== thisMonthLocal())) throw forbidden('Only Super Admin can delete this entry.');
  await e.deleteOne();
  await audit(req, { action: `finance.${e.kind}_delete`, entity: 'FinanceEntry', entityId: e._id, campus: e.campus, details: { category: e.category, amount: toR(e.amountPaisa), date: e.date } });
  res.json({ ok: true });
});

export default router;
