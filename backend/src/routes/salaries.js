import { Router } from 'express';
import { z } from 'zod';
import { ROLES, STAFF_ROLES } from '../config/constants.js';
import { allow, assertCampus } from '../middleware/auth.js';
import { SalarySlip } from '../models/SalarySlip.js';
import { getRules } from '../models/Setting.js';
import { audit } from '../utils/audit.js';
import { badRequest, forbidden, notFound, parse } from '../utils/http.js';
import { thisMonthLocal } from '../utils/time.js';
import { moneyView, staffInScope, staffMonths } from './attendance.js';

const router = Router();
const { SUPER_ADMIN: SA, HR } = ROLES;
const toR = (p) => Math.round((p || 0) / 100);
const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;

function slipPublic(s) {
  const o = s.toObject();
  const out = { id: s._id.toString(), user: s.user.toString() };
  for (const [k, v] of Object.entries(o)) {
    if (['_id', '__v', 'user', 'madeBy', 'createdAt', 'updatedAt'].includes(k)) continue;
    if (k.endsWith('Paisa')) out[k.replace(/Paisa$/, '')] = toR(v);
    else out[k] = v;
  }
  return out;
}

/**
 * Salaries for a month: hours needed, worked, paid leave, short hours, deduction, payable.
 * month must not be in the future. Also says whether slips were made.
 */
router.get('/', allow(SA, HR), async (req, res) => {
  const month = monthRe.test(String(req.query.month || '')) ? String(req.query.month) : thisMonthLocal();
  if (month > thisMonthLocal()) throw badRequest('This month has not started yet.');
  const users = await staffInScope(req, { role: req.query.role, q: req.query.q });
  const rules = await getRules();
  const all = await staffMonths(users, month, rules);
  const slips = await SalarySlip.find({ month, user: { $in: users.map((u) => u._id) } });
  const slipBy = new Map(slips.map((s) => [s.user.toString(), s]));
  const rows = all.map((x) => {
    const slip = slipBy.get(x.u._id.toString());
    return {
      staff: { id: x.u._id.toString(), name: x.u.name, role: x.u.role, designation: x.u.designation, campus: x.u.campus, machineId: x.u.machineId },
      ...moneyView(x.summary),
      slip: slip ? { id: slip._id.toString(), slipNo: slip.slipNo, payable: toR(slip.payablePaisa), madeAt: slip.madeAt, changed: slip.payablePaisa !== x.summary.payablePaisa } : null,
    };
  });
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  res.json({
    month,
    monthOver: month < thisMonthLocal(),
    rows,
    totals: { staff: rows.length, salary: sum('salary'), deduction: sum('deduction'), payable: sum('payable'), shortMinutes: sum('shortMinutes'), missingOutDays: sum('missingOutDays') },
    slipsMade: rows.length > 0 && rows.every((r) => r.slip),
  });
});

/**
 * Make salary slips for a finished month (all staff in scope, or one campus for Super Admin).
 * Making them again replaces the old slips with fresh figures (after HR corrections), same slip numbers.
 */
router.post('/slips', allow(SA, HR), async (req, res) => {
  const body = parse(z.object({ month: z.string().regex(monthRe, 'Use YYYY-MM.'), campus: z.string().trim().toUpperCase().optional() }), req.body);
  if (body.month >= thisMonthLocal()) throw badRequest('Salary slips can be made after the month ends.');
  const fakeReq = { user: req.user, query: { campus: body.campus || 'ALL' } };
  const users = await staffInScope(fakeReq);
  if (!users.length) throw badRequest('No staff found for these filters.');
  const rules = await getRules();
  const all = await staffMonths(users, body.month, rules);
  const yymm = body.month.slice(2, 4) + body.month.slice(5);
  let made = 0;
  let replaced = 0;
  for (const x of all) {
    const s = x.summary;
    const doc = {
      slipNo: `SS-${x.u.campus}-${yymm}-${x.u.machineId || x.u._id.toString().slice(-4)}`,
      user: x.u._id,
      campus: x.u.campus,
      month: body.month,
      name: x.u.name,
      designation: x.u.designation,
      role: x.u.role,
      machineId: x.u.machineId,
      officeStart: rules.officeStart,
      officeEnd: rules.officeEnd,
      salaryPaisa: s.salaryPaisa,
      hourlyRatePaisa: s.hourlyRatePaisa,
      workingDays: s.workingDays,
      neededMinutes: s.neededMinutes,
      workedMinutes: s.workedMinutes,
      lateDays: s.lateDays,
      earlyDays: s.earlyDays,
      absentDays: s.absentDays,
      paidLeaveDays: s.paidLeaveDays,
      paidLeavesAllowed: s.paidLeavesAllowed,
      missingOutDays: s.missingOutDays,
      notJoinedDays: s.notJoinedDays,
      lateEarlyMinutes: s.lateEarlyMinutes,
      absentMinutes: s.absentMinutes,
      shortMinutes: s.shortMinutes,
      lateEarlyDeductionPaisa: s.lateEarlyDeductionPaisa,
      absentDeductionPaisa: s.absentDeductionPaisa,
      deductionPaisa: s.deductionPaisa,
      payablePaisa: s.payablePaisa,
      madeBy: req.user._id,
      madeByName: req.user.name,
      madeAt: new Date(),
    };
    const old = await SalarySlip.findOneAndReplace({ user: x.u._id, month: body.month }, doc, { upsert: true });
    if (old) replaced++;
    else made++;
  }
  await audit(req, { action: 'salary.slips_made', entity: 'SalarySlip', campus: body.campus || req.user.campus || null, details: { month: body.month, made, replaced } });
  res.status(201).json({ made, replaced, missingOutDays: all.reduce((a, x) => a + x.summary.missingOutDays, 0) });
});

// A staff member's own slips.
router.get('/my-slips', async (req, res) => {
  if (!STAFF_ROLES.includes(req.user.role)) throw forbidden();
  const slips = await SalarySlip.find({ user: req.user._id }).sort({ month: -1 });
  res.json({ slips: slips.map(slipPublic) });
});

router.get('/slips/:id', async (req, res) => {
  const slip = await SalarySlip.findById(req.params.id).catch(() => null);
  if (!slip) throw notFound('Salary slip not found.');
  const own = slip.user.equals(req.user._id);
  if (!own) {
    if (![SA, HR].includes(req.user.role)) throw forbidden();
    assertCampus(req.user, slip.campus);
  }
  res.json({ slip: slipPublic(slip) });
});

export default router;
