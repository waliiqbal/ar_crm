import { env } from '../config/env.js';
import { AttendanceFix } from '../models/AttendanceFix.js';
import { Scan } from '../models/Scan.js';
import { addMonths, dayRange } from '../utils/time.js';

/**
 * Attendance is never stored as "present/absent". It is worked out from the raw card scans
 * every time, plus any hand corrections (AttendanceFix). So a late-arriving scan file or a
 * correction changes the result straight away.
 */

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: env.timezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** A Date as local YYYY-MM-DD and minutes after midnight. */
export function localParts(d) {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

export const toMin = (hhmm) => {
  if (!hhmm) return null;
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};
export const toHHMM = (min) => (min == null ? null : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);

/** All days of a month: [{ date: 'YYYY-MM-DD', weekday: 0-6 }] (0 = Sunday). */
export function monthDays(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => {
    const d = i + 1;
    return { date: `${ym}-${String(d).padStart(2, '0')}`, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
  });
}

/** Off day (not a working day) or a public holiday from Settings. */
function offDay(day, rules) {
  const h = (rules.holidays || []).find((x) => x.date === day.date);
  if (h) return { status: 'Holiday', note: h.name || 'Holiday' };
  if (!(rules.workingDays || []).includes(day.weekday)) return { status: 'Off', note: '' };
  return null;
}

/** Scans of these users between two dates, as Map(userId → Map(date → [minutes, sorted])). */
export async function loadScans(userIds, fromYmd, toYmd) {
  const out = new Map();
  if (!userIds.length) return out;
  const scans = await Scan.find({ user: { $in: userIds }, at: { $gte: dayRange(fromYmd).start, $lt: dayRange(toYmd).end } })
    .select('user at')
    .sort({ at: 1 });
  for (const s of scans) {
    const { ymd, min } = localParts(s.at);
    const uid = s.user.toString();
    if (!out.has(uid)) out.set(uid, new Map());
    const m = out.get(uid);
    if (!m.has(ymd)) m.set(ymd, []);
    m.get(ymd).push(min);
  }
  return out;
}

/** Active corrections as Map(userId → Map(date → fix)). */
export async function loadFixes(kind, userIds, fromYmd, toYmd) {
  const out = new Map();
  if (!userIds.length) return out;
  const fixes = await AttendanceFix.find({ kind, user: { $in: userIds }, active: true, date: { $gte: fromYmd, $lte: toYmd } });
  for (const f of fixes) {
    const uid = f.user.toString();
    if (!out.has(uid)) out.set(uid, new Map());
    out.get(uid).set(f.date, f);
  }
  return out;
}

const fixInfo = (f) => (f ? { reason: f.reason, by: f.byName, at: f.updatedAt } : null);

/* ------------------------------------------------------------------ staff ---- */

const LATE_EARLY = ['Late', 'Left early', 'Late + early', 'Missing check-out'];

/**
 * One staff member's month, by the hourly rules (decisions file, section 7):
 * - Late: after the grace time, all late minutes are short. Within grace: nothing.
 * - Left early: minutes before office end are short, no grace.
 * - Absent: the whole day is short. The first absent days (up to the paid leave limit) are Paid leave.
 * - Only one scan (no check-out): the day counts as short until HR corrects it.
 * - Overtime is not counted. Days before joining count as short (not employed yet).
 * - Today is "in progress" until check-out, so it never shows as short while the person is at work.
 */
export function staffMonth({ user, ym, rules, scans = new Map(), fixes = new Map(), today }) {
  const start = toMin(rules.officeStart);
  const end = toMin(rules.officeEnd);
  const dayMin = end - start;
  const grace = rules.graceMinutes || 0;
  const joined = user.joinedOn || (user.createdAt ? localParts(user.createdAt).ymd : '0000-00-00');

  const days = monthDays(ym).map((day) => {
    const t = scans.get(day.date) || [];
    const fix = fixes.get(day.date);
    const rec = { date: day.date, weekday: day.weekday, checkIn: null, checkOut: null, lateMin: 0, earlyMin: 0, workedMin: 0, shortMin: 0, status: '', counted: false, working: false, fix: fixInfo(fix), scans: t.map(toHHMM) };
    const off = offDay(day, rules);
    if (off) {
      rec.status = off.status;
      rec.note = off.note;
      rec.checkIn = toHHMM(t[0] ?? null);
      rec.checkOut = toHHMM(t.length > 1 ? t[t.length - 1] : null);
      return rec;
    }
    rec.working = true;
    if (day.date < joined) {
      Object.assign(rec, { status: 'Not joined', shortMin: dayMin, counted: true });
      return rec;
    }
    if (day.date > today) {
      rec.status = 'Upcoming';
      return rec;
    }
    let inn = fix ? toMin(fix.checkIn) : (t[0] ?? null);
    let out = fix ? toMin(fix.checkOut) : t.length > 1 ? t[t.length - 1] : null;
    rec.checkIn = toHHMM(inn);
    rec.checkOut = toHHMM(out);
    if (day.date === today && (inn == null || out == null)) {
      rec.status = inn == null ? 'Not in yet' : 'At work';
      return rec;
    }
    rec.counted = true;
    if (inn == null) {
      Object.assign(rec, { status: 'Absent', shortMin: dayMin });
      return rec;
    }
    const late = inn > start + grace ? Math.min(inn - start, dayMin) : 0;
    if (out == null) {
      Object.assign(rec, { status: 'Missing check-out', lateMin: late, shortMin: dayMin });
      return rec;
    }
    const early = out < end ? Math.min(end - out, dayMin) : 0;
    const short = Math.min(dayMin, late + early);
    Object.assign(rec, {
      lateMin: late,
      earlyMin: early,
      shortMin: short,
      workedMin: dayMin - short,
      status: late && early ? 'Late + early' : late ? 'Late' : early ? 'Left early' : 'On time',
    });
    return rec;
  });

  // Paid leave: the first absent days of the month.
  let paidLeft = rules.paidLeavesPerMonth || 0;
  for (const d of days) {
    if (paidLeft > 0 && d.status === 'Absent') {
      Object.assign(d, { status: 'Paid leave', shortMin: 0 });
      paidLeft--;
    }
  }

  const count = (s) => days.filter((d) => d.status === s).length;
  const sum = (k, f = () => true) => days.filter(f).reduce((a, d) => a + d[k], 0);
  const workingDays = days.filter((d) => d.working).length;
  const neededMin = workingDays * dayMin;
  const lateEarlyMin = sum('shortMin', (d) => LATE_EARLY.includes(d.status));
  const absentMin = sum('shortMin', (d) => d.status === 'Absent' || d.status === 'Not joined');
  const shortMin = lateEarlyMin + absentMin;
  const salaryPaisa = user.salaryPaisa || 0;
  const ratePaisa = neededMin ? salaryPaisa / (neededMin / 60) : 0; // per hour
  const lateEarlyDeductionPaisa = Math.round((ratePaisa * lateEarlyMin) / 60);
  const absentDeductionPaisa = Math.round((ratePaisa * absentMin) / 60);
  const deductionPaisa = Math.min(salaryPaisa, lateEarlyDeductionPaisa + absentDeductionPaisa);

  return {
    days,
    summary: {
      month: ym,
      dayMinutes: dayMin,
      workingDays,
      neededMinutes: neededMin,
      workedMinutes: sum('workedMin'),
      onTimeDays: count('On time'),
      lateDays: count('Late') + count('Late + early'),
      earlyDays: count('Left early') + count('Late + early'),
      absentDays: count('Absent'),
      paidLeaveDays: count('Paid leave'),
      paidLeavesAllowed: rules.paidLeavesPerMonth || 0,
      missingOutDays: count('Missing check-out'),
      notJoinedDays: count('Not joined'),
      lateEarlyMinutes: lateEarlyMin,
      absentMinutes: absentMin,
      shortMinutes: shortMin,
      salaryPaisa,
      hourlyRatePaisa: Math.round(ratePaisa),
      lateEarlyDeductionPaisa,
      absentDeductionPaisa,
      deductionPaisa,
      payablePaisa: salaryPaisa - deductionPaisa,
    },
  };
}

/* --------------------------------------------------------------- students ---- */

/** Courses of a student that run in this month. */
export function runningEnrollments(student, ym) {
  return (student.enrollments || []).filter((e) => e.startMonth <= ym && ym <= addMonths(e.startMonth, e.durationMonths - 1));
}

const FIX_STATUS = { present: 'Present', late: 'Late', absent: 'Absent', leave: 'Leave' };

/**
 * One student's month. A day counts only when:
 * it is a working day (not Off / Holiday), a course of the student runs that month,
 * and the admission fee was paid on or before that day (a course is registered only then).
 * Late = first scan more than the student grace time after the earliest class start.
 * Out time = last scan of the day (if the student scans again when leaving).
 * Leave (set by the Instructor) does not count for or against the percentage.
 */
export function studentMonth({ student, ym, rules, scans = new Map(), fixes = new Map(), today }) {
  const running = runningEnrollments(student, ym);
  const classStart = running.length ? Math.min(...running.map((e) => toMin(e.classStart) ?? 540)) : null;
  const grace = rules.studentGraceMinutes ?? 15;
  const paidOn = student.admissionFee?.paidAt ? localParts(student.admissionFee.paidAt).ymd : null;
  const from = paidOn ? (paidOn > student.admissionDate ? paidOn : student.admissionDate) : null;

  const days = monthDays(ym).map((day) => {
    const t = scans.get(day.date) || [];
    const fix = fixes.get(day.date);
    const rec = { date: day.date, weekday: day.weekday, inTime: toHHMM(t[0] ?? null), outTime: toHHMM(t.length > 1 ? t[t.length - 1] : null), status: '', counted: false, fix: fixInfo(fix) };
    const off = offDay(day, rules);
    if (off) return Object.assign(rec, { status: off.status, note: off.note });
    if (!running.length) return Object.assign(rec, { status: 'No class' });
    if (!from || day.date < from) return Object.assign(rec, { status: 'Not started' });
    if (day.date > today) return Object.assign(rec, { status: 'Upcoming' });
    if (fix) return Object.assign(rec, { status: FIX_STATUS[fix.status], counted: fix.status !== 'leave' });
    if (!t.length) {
      if (day.date === today) return Object.assign(rec, { status: 'Not in yet' });
      return Object.assign(rec, { status: 'Absent', counted: true });
    }
    return Object.assign(rec, { status: t[0] > classStart + grace ? 'Late' : 'Present', counted: true });
  });

  const c = (s) => days.filter((d) => d.status === s).length;
  const P = c('Present');
  const L = c('Late');
  const A = c('Absent');
  const W = P + L + A;
  return {
    days,
    summary: {
      month: ym,
      present: P,
      late: L,
      absent: A,
      leave: c('Leave'),
      classDays: W,
      workingDays: days.filter((d) => d.status !== 'Off' && d.status !== 'Holiday').length,
      percent: W ? Math.round(((P + L) / W) * 100) : null,
      classStart: toHHMM(classStart),
      lateAfter: classStart == null ? null : toHHMM(classStart + grace),
      courses: running.map((e) => e.shortName || e.courseName),
    },
  };
}

/** First and last date of a month. */
export const monthBounds = (ym) => {
  const d = monthDays(ym);
  return { from: d[0].date, to: d[d.length - 1].date };
};
