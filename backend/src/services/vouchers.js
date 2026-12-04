import { getRules } from '../models/Setting.js';
import { Student } from '../models/Student.js';
import { Voucher } from '../models/Voucher.js';
import { addMonths, thisMonthLocal, todayLocal } from '../utils/time.js';
import { toRupees } from './fees.js';

const pad = (n, w) => String(n).padStart(w, '0');

export function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const discountOf = (s) => (s.discount.status === 'approved' ? s.discount.approved : 0);

/** Lines of the monthly voucher for one month: each running course, registration in its first month, discount. */
export function monthLines(student, month) {
  const lines = [];
  let courseTotal = 0;
  for (const e of student.enrollments) {
    const i = (() => {
      for (let k = 0; k < e.durationMonths; k++) if (addMonths(e.startMonth, k) === month) return k;
      return -1;
    })();
    if (i < 0) continue;
    lines.push({ kind: 'course', label: e.courseName, sub: `Course fee · month ${i + 1} of ${e.durationMonths}`, amountPaisa: e.monthlyFeePaisa });
    courseTotal += e.monthlyFeePaisa;
    if (i === 0 && e.registrationFeePaisa) lines.push({ kind: 'registration', label: `Registration fee: ${e.shortName || e.courseName}`, sub: 'One time, added to the first month', amountPaisa: e.registrationFeePaisa });
  }
  const pct = discountOf(student);
  if (pct && courseTotal) lines.push({ kind: 'discount', label: `Discount ${pct}%`, sub: 'On course fees', amountPaisa: -Math.round((courseTotal * pct) / 100) });
  return lines;
}

const sum = (lines) => lines.reduce((a, l) => a + l.amountPaisa, 0);
const rollSeq = (rollNo) => rollNo.split('-').pop();
const monthlyNo = (s, month, part) => `FV-${s.campus}-${month.slice(2, 4)}${month.slice(5)}-${rollSeq(s.rollNo)}${part > 1 ? `-${part}` : ''}`;

/** The admission fee voucher (made once, at admission). */
export async function ensureAdmissionVoucher(student) {
  const existing = await Voucher.findOne({ student: student._id, type: 'admission' });
  if (existing) return existing;
  const rules = await getRules();
  const issuedOn = student.admissionDate;
  try {
    return await Voucher.create({
      type: 'admission',
      student: student._id,
      campus: student.campus,
      rollNo: student.rollNo,
      studentName: student.name,
      month: issuedOn.slice(0, 7),
      voucherNo: `AV-${student.rollNo}`,
      lines: [{ kind: 'admission', label: 'Admission fee', sub: 'One time per student', amountPaisa: student.admissionFee.amountPaisa }],
      totalPaisa: student.admissionFee.amountPaisa,
      issuedOn,
      dueDate: addDays(issuedOn, rules.admissionDueDays || 7),
    });
  } catch (e) {
    if (e.code === 11000) return Voucher.findOne({ student: student._id, type: 'admission' });
    throw e;
  }
}

/**
 * Makes sure the monthly voucher for this month matches the student's courses.
 *  - no voucher yet: create it;
 *  - an unpaid voucher: update its lines (course added, discount approved);
 *  - paid voucher(s) and the month now costs more: create an extra part for the difference.
 * Returns the voucher touched, or null if nothing is due that month.
 */
export async function syncMonthVoucher(student, month) {
  const lines = monthLines(student, month);
  if (!lines.length) return null;
  const rules = await getRules();
  const all = await Voucher.find({ student: student._id, type: 'monthly', month, status: { $ne: 'cancelled' } }).sort({ part: 1 });
  const unpaid = all.find((v) => v.status === 'unpaid');
  const paidTotal = sum(all.filter((v) => v.status === 'paid').flatMap((v) => v.lines));
  const today = todayLocal();
  const issuedOn = month < today.slice(0, 7) ? `${month}-01` : today; // past months (catch-up) are dated the 1st
  const dueDate = `${month}-${pad(rules.feeDueDay, 2)}`;

  if (!all.length) {
    try {
      return await Voucher.create({ type: 'monthly', student: student._id, campus: student.campus, rollNo: student.rollNo, studentName: student.name, month, part: 1, voucherNo: monthlyNo(student, month, 1), lines, totalPaisa: sum(lines), issuedOn, dueDate: dueDate < issuedOn ? addDays(issuedOn, 7) : dueDate });
    } catch (e) {
      if (e.code === 11000) return Voucher.findOne({ student: student._id, type: 'monthly', month, part: 1 });
      throw e;
    }
  }
  if (!paidTotal) {
    // Only unpaid voucher(s): bring the first one up to date.
    if (unpaid && sum(unpaid.lines) !== sum(lines)) {
      unpaid.lines = lines;
      unpaid.totalPaisa = sum(lines);
      await unpaid.save();
    }
    return unpaid;
  }
  // Something was already paid this month: bill only what is new.
  const extra = sum(lines) - paidTotal - (unpaid ? unpaid.totalPaisa : 0);
  if (extra <= 0) return unpaid || null;
  const paidLabels = new Set(all.filter((v) => v.status === 'paid').flatMap((v) => v.lines.map((l) => l.label)));
  const newLines = lines.filter((l) => !paidLabels.has(l.label));
  const extraLines = sum(newLines) === extra ? newLines : [{ kind: 'course', label: 'Additional course fee', sub: `For ${month}`, amountPaisa: extra }];
  if (unpaid) {
    unpaid.lines = [...unpaid.lines, ...extraLines];
    unpaid.totalPaisa = sum(unpaid.lines);
    await unpaid.save();
    return unpaid;
  }
  const part = all[all.length - 1].part + 1;
  return Voucher.create({ type: 'monthly', student: student._id, campus: student.campus, rollNo: student.rollNo, studentName: student.name, month, part, voucherNo: monthlyNo(student, month, part), lines: extraLines, totalPaisa: extra, issuedOn: today, dueDate: dueDate < today ? addDays(today, 7) : dueDate });
}

/** First months of the student's courses up to (and including) this month, plus the very first plan month even if later. */
function dueMonths(student, upTo) {
  const months = new Set();
  for (const e of student.enrollments) {
    for (let k = 0; k < e.durationMonths; k++) {
      const m = addMonths(e.startMonth, k);
      if (m <= upTo) months.add(m);
    }
    months.add(e.startMonth); // a course's first month is billed as soon as the student joins it
  }
  return [...months].sort();
}

/** Everything a student should have by now (used after admission, course added, discount decision). */
export async function syncStudentVouchers(student) {
  await ensureAdmissionVoucher(student);
  const now = thisMonthLocal();
  for (const m of dueMonths(student, now)) await syncMonthVoucher(student, m);
}

/** Monthly run: every student's voucher for this month (and any month missed before). Safe to run many times. */
export async function generateDueVouchers(month = thisMonthLocal()) {
  const students = await Student.find({ status: { $ne: 'left' }, 'enrollments.0': { $exists: true } });
  let made = 0;
  for (const s of students) {
    const before = await Voucher.countDocuments({ student: s._id, type: 'monthly' });
    for (const m of dueMonths(s, month)) await syncMonthVoucher(s, m);
    made += (await Voucher.countDocuments({ student: s._id, type: 'monthly' })) - before;
  }
  return { students: students.length, made };
}

export function voucherPublic(v, { withLines = true } = {}) {
  const today = todayLocal();
  const out = {
    id: v._id.toString(),
    type: v.type,
    studentId: v.student.toString(),
    campus: v.campus,
    rollNo: v.rollNo,
    studentName: v.studentName,
    month: v.month,
    part: v.part,
    voucherNo: v.voucherNo,
    total: toRupees(v.totalPaisa),
    issuedOn: v.issuedOn,
    dueDate: v.dueDate,
    status: v.status,
    overdue: v.status === 'unpaid' && today > v.dueDate,
    payment: v.status === 'paid' ? { paidOn: v.payment.paidOn, method: v.payment.method, reference: v.payment.reference, byName: v.payment.byName } : null,
  };
  if (withLines) {
    out.lines = v.lines.map((l) => ({ label: l.label, sub: l.sub, amount: toRupees(l.amountPaisa), kind: l.kind }));
    out.history = v.history.map((h) => ({ at: h.at, byName: h.byName, action: h.action, note: h.note }));
  }
  return out;
}

/** Keeps the student record in step with the admission voucher. */
export async function onAdmissionPaidChange(voucher) {
  const s = await Student.findById(voucher.student);
  if (!s) return;
  if (voucher.status === 'paid') {
    s.admissionFee.paidAt = voucher.payment.at;
    s.admissionFee.method = voucher.payment.method;
    if (s.status === 'admission_pending') s.status = 'active';
  } else {
    s.admissionFee.paidAt = null;
    s.admissionFee.method = '';
    if (s.status === 'active') s.status = 'admission_pending';
  }
  await s.save();
}
