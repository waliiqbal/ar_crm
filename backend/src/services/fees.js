import { addMonths } from '../utils/time.js';

/**
 * The month-by-month course fee plan for a set of enrollments.
 * Rules (agreed with the client):
 *  - each course is charged its monthly fee only for its own months (start .. start + duration - 1);
 *  - the registration fee is added once, in that course's first month;
 *  - the discount % applies to course fees only, not to registration;
 *  - the admission fee is separate (its own voucher) and is not part of this plan.
 * All amounts are paisa (integers).
 */
export function monthPlan(enrollments, discountPercent = 0) {
  if (!enrollments.length) return [];
  const months = new Map();
  for (const e of enrollments) {
    for (let i = 0; i < e.durationMonths; i++) {
      const m = addMonths(e.startMonth, i);
      const row = months.get(m) || { month: m, courseFee: 0, registration: 0, courses: [] };
      row.courseFee += e.monthlyFeePaisa;
      if (i === 0) row.registration += e.registrationFeePaisa || 0;
      row.courses.push(e.shortName || e.courseName);
      months.set(m, row);
    }
  }
  return [...months.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((r) => {
      const discount = Math.round((r.courseFee * discountPercent) / 100);
      return { ...r, discount, total: r.courseFee - discount + r.registration };
    });
}

/** Groups equal consecutive months: "Jan 2027 – Apr 2027: 5,000 / month". */
export function planRanges(plan) {
  const out = [];
  for (const r of plan) {
    const last = out[out.length - 1];
    if (last && !r.registration && !last.hasReg && last.total === r.total && addMonths(last.to, 1) === r.month) last.to = r.month;
    else out.push({ from: r.month, to: r.month, total: r.total, hasReg: r.registration > 0 });
  }
  return out;
}

const toMin = (hhmm) => {
  const [h, m] = String(hhmm || '0:0').split(':').map(Number);
  return h * 60 + m;
};

/** Two courses clash if their months overlap and their class times overlap. Returns [a, b] names or null. */
export function findClash(enrollments) {
  for (let i = 0; i < enrollments.length; i++) {
    for (let j = i + 1; j < enrollments.length; j++) {
      const a = enrollments[i];
      const b = enrollments[j];
      const aEnd = addMonths(a.startMonth, a.durationMonths - 1);
      const bEnd = addMonths(b.startMonth, b.durationMonths - 1);
      const monthsOverlap = a.startMonth <= bEnd && b.startMonth <= aEnd;
      const timeOverlap = toMin(a.classStart) < toMin(b.classEnd) && toMin(b.classStart) < toMin(a.classEnd);
      if (monthsOverlap && timeOverlap) return [a.courseName, b.courseName];
    }
  }
  return null;
}

export const toRupees = (p) => Math.round((p || 0) / 100);

export function planForClient(plan) {
  return plan.map((r) => ({ month: r.month, courseFee: toRupees(r.courseFee), discount: toRupees(r.discount), registration: toRupees(r.registration), total: toRupees(r.total), courses: r.courses }));
}
