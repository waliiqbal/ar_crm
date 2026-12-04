import { Router } from 'express';
import { ROLES, STAFF_ROLES } from '../config/constants.js';
import { campusScope } from '../middleware/auth.js';
import { Campus } from '../models/Campus.js';
import { Eod } from '../models/Eod.js';
import { LEAD_CLOSED, Lead } from '../models/Lead.js';
import { ProgressReport } from '../models/ProgressReport.js';
import { getRules } from '../models/Setting.js';
import { Student } from '../models/Student.js';
import { User } from '../models/User.js';
import { Voucher } from '../models/Voucher.js';
import { runningEnrollments, toMin } from '../services/attendance.js';
import { thisMonthLocal, todayLocal } from '../utils/time.js';
import { staffMonths, studentMonths } from './attendance.js';
import { buildRows } from './eod.js';
import { monthMoney } from './finance.js';

const router = Router();
const { SUPER_ADMIN: SA, REGIONAL_MANAGER: RM, ADMIN, HR, INSTRUCTOR: IN } = ROLES;
const toR = (p) => Math.round((p || 0) / 100);

async function campusesFor(req) {
  const scope = campusScope(req.user);
  if (scope) return scope;
  const c = String(req.query.campus || 'ALL').toUpperCase();
  if (c !== 'ALL') return [c];
  return (await Campus.find({ isActive: true }).sort({ name: 1 })).map((x) => x.code);
}

/** Today's class attendance: students with a course this month and a paid admission fee. */
async function studentsToday(campuses, rules) {
  const month = thisMonthLocal();
  const today = todayLocal();
  const students = (await Student.find({ campus: { $in: campuses }, status: 'active' })).filter((s) => runningEnrollments(s, month).length);
  const all = await studentMonths(students, month, rules);
  const out = { active: await Student.countDocuments({ campus: { $in: campuses }, status: 'active' }), present: 0, late: 0, absent: 0, notYet: 0, classDay: false, byCampus: {}, below75: 0, absentList: [] };
  for (const x of all) {
    const d = x.days.find((y) => y.date === today);
    const c = (out.byCampus[x.s.campus] ??= { present: 0, counted: 0 });
    if (x.summary.percent != null && x.summary.percent < 75) out.below75++;
    if (!d) continue;
    if (['Present', 'Late', 'Absent', 'Not in yet', 'Leave'].includes(d.status)) out.classDay = true;
    if (d.status === 'Present' || d.status === 'Late') {
      out[d.status === 'Present' ? 'present' : 'late']++;
      c.present++;
      c.counted++;
    } else if (d.status === 'Not in yet') {
      out.notYet++;
      c.counted++;
      out.absentList.push({ id: x.s._id.toString(), name: x.s.name, rollNo: x.s.rollNo });
    } else if (d.status === 'Absent') {
      out.absent++;
      c.counted++;
      out.absentList.push({ id: x.s._id.toString(), name: x.s.name, rollNo: x.s.rollNo });
    }
  }
  const counted = out.present + out.late + out.absent + out.notYet;
  out.counted = counted;
  out.percent = counted ? Math.round(((out.present + out.late) / counted) * 100) : null;
  for (const c of Object.values(out.byCampus)) c.percent = c.counted ? Math.round((c.present / c.counted) * 100) : null;
  out.absentList = out.absentList.slice(0, 10);
  return out;
}

async function feesThisMonth(campuses) {
  const month = thisMonthLocal();
  const [paid, unpaid] = await Promise.all([
    Voucher.find({ campus: { $in: campuses }, status: 'paid', 'payment.paidOn': { $gte: `${month}-01`, $lte: `${month}-31` } }).select('totalPaisa'),
    Voucher.find({ campus: { $in: campuses }, status: 'unpaid', $or: [{ type: 'monthly', month }, { type: 'admission' }] }).select('studentName rollNo totalPaisa type student dueDate').sort({ dueDate: 1 }),
  ]);
  return {
    collected: toR(paid.reduce((a, v) => a + v.totalPaisa, 0)),
    pending: toR(unpaid.reduce((a, v) => a + v.totalPaisa, 0)),
    unpaidCount: unpaid.length,
    unpaidList: unpaid.slice(0, 7).map((v) => ({ studentId: v.student.toString(), name: v.studentName, rollNo: v.rollNo, amount: toR(v.totalPaisa), type: v.type })),
  };
}

async function leadsThisMonth(campuses) {
  const month = thisMonthLocal();
  const today = todayLocal();
  const [list, due] = await Promise.all([
    Lead.find({ campus: { $in: campuses }, date: { $gte: `${month}-01`, $lte: `${month}-31` } }).select('status'),
    Lead.find({ campus: { $in: campuses }, nextCall: { $ne: null, $lte: today }, status: { $nin: LEAD_CLOSED } }).sort({ nextCall: 1 }).limit(10),
  ]);
  return {
    total: list.length,
    admitted: list.filter((l) => l.status === 'Admitted').length,
    dueToday: await Lead.countDocuments({ campus: { $in: campuses }, nextCall: { $ne: null, $lte: today }, status: { $nin: LEAD_CLOSED } }),
    dueList: due.map((l) => ({ id: l._id.toString(), name: l.name, phone: l.phone, status: l.status, nextCall: l.nextCall })),
  };
}

async function eodToday(campuses, rules, { withRm }) {
  const roles = withRm ? STAFF_ROLES : STAFF_ROLES.filter((r) => r !== RM);
  const users = await User.find({ campus: { $in: campuses }, role: { $in: roles }, isActive: true }).sort({ role: 1, name: 1 });
  const rows = await buildRows(users, [todayLocal()], rules);
  const byCampus = {};
  for (const r of rows) {
    const c = (byCampus[r.staff.campus] ??= { sent: 0, expected: 0 });
    c.expected++;
    if (r.sent) c.sent++;
  }
  return { rows: rows.map((r) => ({ userId: r.staff.id, date: r.date, name: r.staff.name, role: r.staff.role, campus: r.staff.campus, sent: r.sent, missing: r.missing || null })), byCampus };
}

router.get('/', async (req, res) => {
  const role = req.user.role;
  if (role === ROLES.STUDENT) return res.json({ role });
  const rules = await getRules();
  const campuses = await campusesFor(req);
  const today = todayLocal();
  const out = { role, today, month: thisMonthLocal(), campuses };
  if (STAFF_ROLES.includes(role)) out.myEodSent = !!(await Eod.exists({ user: req.user._id, date: today }));

  if (role === SA || role === RM) {
    const [st, fees, leads, eod] = await Promise.all([studentsToday(campuses, rules), feesThisMonth(campuses), leadsThisMonth(campuses), eodToday(campuses, rules, { withRm: role === SA })]);
    Object.assign(out, { students: st, fees, leads, eod });
    if (role === SA) {
      const money = await monthMoney(campuses, thisMonthLocal());
      out.profit = { income: toR(money.total('income')), expense: toR(money.total('expense')), slipsMade: money.slipsMade };
      out.compare = await Promise.all(
        campuses.map(async (c) => ({
          campus: c,
          students: await Student.countDocuments({ campus: c, status: 'active' }),
          presentToday: st.byCampus[c]?.percent ?? null,
          income: toR(money.total('income', c)),
          expense: toR(money.total('expense', c)),
        }))
      );
      out.pendingDiscounts = await Student.countDocuments({ campus: { $in: campuses }, 'discount.status': 'pending' });
    }
  } else if (role === ADMIN) {
    const [fees, leads] = await Promise.all([feesThisMonth(campuses), leadsThisMonth(campuses)]);
    Object.assign(out, { fees, leads });
  } else if (role === HR) {
    const users = await User.find({ campus: { $in: campuses }, role: { $in: STAFF_ROLES }, isActive: true }).sort({ role: 1, name: 1 });
    const all = await staffMonths(users, thisMonthLocal(), rules);
    const list = all.map((x) => ({ id: x.u._id.toString(), name: x.u.name, role: x.u.role, day: x.days.find((d) => d.date === today), missingOut: x.summary.missingOutDays }));
    const c = (f) => list.filter(f).length;
    out.staff = {
      total: list.length,
      in: c((x) => x.day?.checkIn),
      late: c((x) => x.day?.checkIn && toMin(x.day.checkIn) > toMin(rules.officeStart) + rules.graceMinutes),
      notIn: c((x) => x.day && !x.day.checkIn && x.day.working),
      missingOut: list.reduce((a, x) => a + x.missingOut, 0),
      list: list.map((x) => ({ id: x.id, name: x.name, role: x.role, checkIn: x.day?.checkIn || null, checkOut: x.day?.checkOut || null, status: x.day?.status || '' })),
    };
  } else if (role === IN) {
    out.students = await studentsToday(campuses, rules);
    out.reportsThisMonth = await ProgressReport.countDocuments({ by: req.user._id, month: thisMonthLocal() });
  }
  res.json(out);
});

export default router;
