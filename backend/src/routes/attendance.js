import { Router } from 'express';
import { z } from 'zod';
import { ROLES, STAFF_ROLES } from '../config/constants.js';
import { allow, assertCampus, campusScope } from '../middleware/auth.js';
import { AttendanceFix } from '../models/AttendanceFix.js';
import { getRules } from '../models/Setting.js';
import { Student } from '../models/Student.js';
import { User } from '../models/User.js';
import { loadFixes, loadScans, monthBounds, runningEnrollments, staffMonth, studentMonth } from '../services/attendance.js';
import { audit } from '../utils/audit.js';
import { badRequest, notFound, parse } from '../utils/http.js';
import { thisMonthLocal, todayLocal } from '../utils/time.js';

const router = Router();
const { SUPER_ADMIN: SA, REGIONAL_MANAGER: RM, ADMIN, HR, INSTRUCTOR: IN, STUDENT } = ROLES;
const VIEW_STUDENTS = [SA, RM, IN, ADMIN];
const FIX_STUDENTS = [SA, IN];
const VIEW_STAFF = [SA, RM, HR];
const FIX_STAFF = [SA, HR];

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm, for example 09:00.');
const rx = (t) => new RegExp(String(t).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

/** month=YYYY-MM (default this month). date=YYYY-MM-DD switches to day view and sets the month. */
function period(req) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : null;
  const month = date ? date.slice(0, 7) : /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.month || '')) ? String(req.query.month) : thisMonthLocal();
  return { month, date };
}

function scopeCampus(req, q) {
  const scope = campusScope(req.user);
  if (scope) q.campus = { $in: scope };
  else if (req.query.campus && req.query.campus !== 'ALL') q.campus = String(req.query.campus).toUpperCase();
  return q;
}

const paginate = (list, req) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const per = Math.min(Number(req.query.per) || 20, 500);
  return { rows: list.slice((page - 1) * per, page * per), total: list.length, page, per };
};

const studentInfo = (s) => ({ id: s._id.toString(), name: s.name, rollNo: s.rollNo, campus: s.campus, machineId: s.machineId, photo: s.photo?.url || '' });
const staffInfo = (u) => ({ id: u._id.toString(), name: u.name, role: u.role, designation: u.designation, campus: u.campus, machineId: u.machineId, joinedOn: u.toPublic().joinedOn });

/* ================================================================ students === */

async function studentMonths(students, month, rules) {
  const { from, to } = monthBounds(month);
  const ids = students.map((s) => s.user);
  const [scans, fixes] = await Promise.all([loadScans(ids, from, to), loadFixes('student', ids, from, to)]);
  const today = todayLocal();
  return students.map((s) => ({ s, ...studentMonth({ student: s, ym: month, rules, scans: scans.get(s.user.toString()), fixes: fixes.get(s.user.toString()), today }) }));
}

/**
 * Student attendance list.
 * Month view: Present / Late / Absent / % per student. status=low → below 75%.
 * Day view (date=): in time, out time and status for that day. status=Present|Late|Absent.
 * Only students whose admission fee is paid and who have a course running that month.
 */
router.get('/students', allow(...VIEW_STUDENTS), async (req, res) => {
  const { month, date } = period(req);
  const q = scopeCampus(req, { status: { $ne: 'left' }, 'admissionFee.paidAt': { $ne: null } });
  if (req.query.q) q.$or = [{ name: rx(req.query.q) }, { rollNo: rx(req.query.q) }];
  if (req.query.course && req.query.course !== 'all') q['enrollments.course'] = String(req.query.course);
  const students = (await Student.find(q).sort({ rollNo: 1 })).filter((s) => runningEnrollments(s, month).length);
  const rules = await getRules();
  const all = await studentMonths(students, month, rules);
  const st = String(req.query.status || 'all');

  if (date) {
    const base = all.map((x) => ({ student: studentInfo(x.s), courses: x.summary.courses, day: x.days.find((d) => d.date === date) }));
    const c = (k) => base.filter((x) => x.day.status === k).length;
    const list = st === 'all' ? base : base.filter((x) => x.day.status === st);
    const counted = base.filter((x) => x.day.counted).length;
    return res.json({
      mode: 'day',
      month,
      date,
      ...paginate(list, req),
      cards: { students: base.length, present: c('Present'), late: c('Late'), absent: c('Absent'), leave: c('Leave'), percent: counted ? Math.round(((c('Present') + c('Late')) / counted) * 100) : null, dayStatus: base[0]?.day.status || null },
    });
  }
  const base = all.map((x) => ({ student: studentInfo(x.s), ...x.summary }));
  const list = st === 'low' ? base.filter((x) => x.percent != null && x.percent < 75) : base;
  const withPc = base.filter((x) => x.percent != null);
  res.json({
    mode: 'month',
    month,
    ...paginate(list, req),
    cards: {
      students: base.length,
      workingDays: base[0]?.workingDays ?? null,
      average: withPc.length ? Math.round(withPc.reduce((a, x) => a + x.percent, 0) / withPc.length) : null,
      below75: withPc.filter((x) => x.percent < 75).length,
    },
  });
});

async function loadStudent(req, id) {
  const s = await Student.findById(id).catch(() => null);
  if (!s) throw notFound('Student not found.');
  assertCampus(req.user, s.campus);
  return s;
}

async function studentDetail(s, month) {
  const rules = await getRules();
  const [x] = await studentMonths([s], month, rules);
  return { student: { ...studentInfo(s), status: s.status, courses: runningEnrollments(s, month).map((e) => ({ name: e.courseName, shortName: e.shortName, classStart: e.classStart, classEnd: e.classEnd, startMonth: e.startMonth })) }, month, days: x.days, summary: x.summary, today: todayLocal() };
}

router.get('/students/:id', allow(...VIEW_STUDENTS), async (req, res) => {
  const s = await loadStudent(req, req.params.id);
  res.json({ ...(await studentDetail(s, period(req).month)), canFix: FIX_STUDENTS.includes(req.user.role) });
});

const studentFixSchema = z.object({
  status: z.enum(['present', 'late', 'absent', 'leave'], { error: 'Choose Present, Late, Absent or Leave.' }),
  reason: z.string().trim().min(3, 'Write the reason for the correction.').max(300),
});

function checkFixDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw badRequest('Use a date like 2026-12-04.');
  if (date > todayLocal()) throw badRequest('A day in the future cannot be corrected.');
}

async function saveFix({ req, kind, user, campus, date, set }) {
  let fix = await AttendanceFix.findOne({ kind, user, date });
  const entry = { at: new Date(), by: req.user._id, byName: req.user.name, action: 'set', ...set };
  if (!fix) fix = new AttendanceFix({ kind, user, campus, date, ...set, by: req.user._id, byName: req.user.name, history: [entry] });
  else {
    Object.assign(fix, { active: true, campus, ...set, by: req.user._id, byName: req.user.name });
    fix.history.push(entry);
  }
  await fix.save();
  return fix;
}

async function removeFix({ req, kind, user, date, reason }) {
  const fix = await AttendanceFix.findOne({ kind, user, date, active: true });
  if (!fix) throw notFound('There is no correction on this day.');
  fix.active = false;
  fix.history.push({ at: new Date(), by: req.user._id, byName: req.user.name, action: 'remove', reason });
  await fix.save();
  return fix;
}

// Instructor corrects a student's day (machine missed the scan, card forgotten, approved leave).
router.put('/students/:id/days/:date', allow(...FIX_STUDENTS), async (req, res) => {
  const body = parse(studentFixSchema, req.body);
  checkFixDate(req.params.date);
  const s = await loadStudent(req, req.params.id);
  await saveFix({ req, kind: 'student', user: s.user, campus: s.campus, date: req.params.date, set: { status: body.status, reason: body.reason } });
  await audit(req, { action: 'attendance.student_fix', entity: 'Student', entityId: s._id, campus: s.campus, details: { rollNo: s.rollNo, date: req.params.date, status: body.status, reason: body.reason } });
  res.json(await studentDetail(s, req.params.date.slice(0, 7)));
});

const removeSchema = z.object({ reason: z.string().trim().min(3, 'Write why the correction is removed.').max(300) });

router.delete('/students/:id/days/:date', allow(...FIX_STUDENTS), async (req, res) => {
  const body = parse(removeSchema, req.body || {});
  const s = await loadStudent(req, req.params.id);
  await removeFix({ req, kind: 'student', user: s.user, date: req.params.date, reason: body.reason });
  await audit(req, { action: 'attendance.student_fix_remove', entity: 'Student', entityId: s._id, campus: s.campus, details: { rollNo: s.rollNo, date: req.params.date, reason: body.reason } });
  res.json(await studentDetail(s, req.params.date.slice(0, 7)));
});

/* =================================================================== staff === */

async function staffMonths(users, month, rules) {
  const { from, to } = monthBounds(month);
  const ids = users.map((u) => u._id);
  const [scans, fixes] = await Promise.all([loadScans(ids, from, to), loadFixes('staff', ids, from, to)]);
  const today = todayLocal();
  return users.map((u) => ({ u, ...staffMonth({ user: u, ym: month, rules, scans: scans.get(u._id.toString()), fixes: fixes.get(u._id.toString()), today }) }));
}

/** Staff in scope: Regional Manager, Admin, HR and Instructors who are active. */
export async function staffInScope(req, { role, q: text } = {}) {
  const q = scopeCampus(req, { role: { $in: STAFF_ROLES }, isActive: true });
  if (role && role !== 'all') q.role = role;
  if (text) q.name = rx(text);
  return User.find(q).sort({ campus: 1, role: 1, name: 1 });
}

export { staffMonths, studentMonths };

/** Month view: On time / Late / Left early / Absent / Paid leave / Short hours. Day view: check in, check out, short, status. */
router.get('/staff', allow(...VIEW_STAFF), async (req, res) => {
  const { month, date } = period(req);
  const users = await staffInScope(req, { role: req.query.role, q: req.query.q });
  const rules = await getRules();
  const all = await staffMonths(users, month, rules);
  const st = String(req.query.status || 'all');
  if (date) {
    const base = all.map((x) => ({ staff: staffInfo(x.u), day: x.days.find((d) => d.date === date) }));
    const c = (...k) => base.filter((x) => k.includes(x.day.status)).length;
    const list = st === 'all' ? base : st === 'Left early' ? base.filter((x) => ['Left early', 'Late + early'].includes(x.day.status)) : base.filter((x) => x.day.status === st);
    return res.json({
      mode: 'day',
      month,
      date,
      ...paginate(list, req),
      cards: { staff: base.length, onTime: c('On time'), late: c('Late', 'Late + early'), early: c('Left early', 'Late + early'), absent: c('Absent'), paidLeave: c('Paid leave'), missingOut: c('Missing check-out'), dayStatus: base[0]?.day.status || null },
    });
  }
  const base = all.map((x) => ({ staff: staffInfo(x.u), ...x.summary }));
  const list = st === 'short' ? base.filter((x) => x.shortMinutes > 0) : st === 'absent' ? base.filter((x) => x.absentDays > 0) : st === 'missing' ? base.filter((x) => x.missingOutDays > 0) : base;
  const sum = (k) => base.reduce((a, x) => a + x[k], 0);
  res.json({
    mode: 'month',
    month,
    ...paginate(list.map(({ salaryPaisa, hourlyRatePaisa, lateEarlyDeductionPaisa, absentDeductionPaisa, deductionPaisa, payablePaisa, ...rest }) => rest), req),
    cards: { staff: base.length, lateDays: sum('lateDays'), earlyDays: sum('earlyDays'), absentDays: sum('absentDays'), missingOutDays: sum('missingOutDays'), shortMinutes: sum('shortMinutes'), paidLeavesAllowed: rules.paidLeavesPerMonth },
  });
});

async function loadStaff(req, id) {
  const u = await User.findById(id).catch(() => null);
  if (!u || !STAFF_ROLES.includes(u.role)) throw notFound('Staff member not found.');
  assertCampus(req.user, u.campus);
  return u;
}

const toR = (p) => Math.round((p || 0) / 100);
export function moneyView(summary) {
  const { salaryPaisa, hourlyRatePaisa, lateEarlyDeductionPaisa, absentDeductionPaisa, deductionPaisa, payablePaisa, ...rest } = summary;
  return { ...rest, salary: toR(salaryPaisa), hourlyRate: toR(hourlyRatePaisa), lateEarlyDeduction: toR(lateEarlyDeductionPaisa), absentDeduction: toR(absentDeductionPaisa), deduction: toR(deductionPaisa), payable: toR(payablePaisa) };
}

async function staffDetail(u, month, withMoney) {
  const rules = await getRules();
  const [x] = await staffMonths([u], month, rules);
  const summary = withMoney ? moneyView(x.summary) : (({ salaryPaisa, hourlyRatePaisa, lateEarlyDeductionPaisa, absentDeductionPaisa, deductionPaisa, payablePaisa, ...r }) => r)(x.summary);
  return { staff: staffInfo(u), month, days: x.days, summary, rules: { officeStart: rules.officeStart, officeEnd: rules.officeEnd, graceMinutes: rules.graceMinutes, paidLeavesPerMonth: rules.paidLeavesPerMonth }, today: todayLocal() };
}

// Salary figures only for HR and Super Admin.
router.get('/staff/:id', allow(...VIEW_STAFF), async (req, res) => {
  const u = await loadStaff(req, req.params.id);
  res.json({ ...(await staffDetail(u, period(req).month, [SA, HR].includes(req.user.role))), canFix: FIX_STAFF.includes(req.user.role) });
});

const staffFixSchema = z.object({
  checkIn: hhmm.nullable().optional().default(null),
  checkOut: hhmm.nullable().optional().default(null),
  reason: z.string().trim().min(3, 'Write the reason for the correction.').max(300),
});

// HR corrects a staff day: forgot to punch, machine down. Empty check in = absent.
router.put('/staff/:id/days/:date', allow(...FIX_STAFF), async (req, res) => {
  const body = parse(staffFixSchema, req.body);
  checkFixDate(req.params.date);
  if (!body.checkIn && body.checkOut) throw badRequest('Enter the check in time too.');
  if (body.checkIn && body.checkOut && body.checkOut <= body.checkIn) throw badRequest('Check out must be after check in.');
  const u = await loadStaff(req, req.params.id);
  await saveFix({ req, kind: 'staff', user: u._id, campus: u.campus, date: req.params.date, set: { checkIn: body.checkIn, checkOut: body.checkOut, reason: body.reason } });
  await audit(req, { action: 'attendance.staff_fix', entity: 'User', entityId: u._id, campus: u.campus, details: { name: u.name, date: req.params.date, checkIn: body.checkIn, checkOut: body.checkOut, reason: body.reason } });
  res.json(await staffDetail(u, req.params.date.slice(0, 7), true));
});

router.delete('/staff/:id/days/:date', allow(...FIX_STAFF), async (req, res) => {
  const body = parse(removeSchema, req.body || {});
  const u = await loadStaff(req, req.params.id);
  await removeFix({ req, kind: 'staff', user: u._id, date: req.params.date, reason: body.reason });
  await audit(req, { action: 'attendance.staff_fix_remove', entity: 'User', entityId: u._id, campus: u.campus, details: { name: u.name, date: req.params.date, reason: body.reason } });
  res.json(await staffDetail(u, req.params.date.slice(0, 7), true));
});

/* ====================================================================== me === */

// Own attendance: students see class attendance, staff see check in / out and short hours (no salary here).
router.get('/me', async (req, res) => {
  const { month } = period(req);
  if (req.user.role === STUDENT) {
    const s = await Student.findOne({ user: req.user._id });
    if (!s) throw notFound('Student record not found.');
    return res.json({ kind: 'student', ...(await studentDetail(s, month)) });
  }
  if (!STAFF_ROLES.includes(req.user.role)) throw notFound('No attendance for this account.');
  res.json({ kind: 'staff', ...(await staffDetail(req.user, month, false)) });
});

export default router;
