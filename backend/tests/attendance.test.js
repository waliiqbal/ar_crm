import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { makeUser, request, ROLES, setup, teardown, User } from './helpers.js';

const { addMonths, parseMachineTime, thisMonthLocal, todayLocal } = await import('../src/utils/time.js');
const { staffMonth, studentMonth, monthDays } = await import('../src/services/attendance.js');
const { ingestScans } = await import('../src/services/scans.js');
const { Student } = await import('../src/models/Student.js');
const { AuditLog } = await import('../src/models/AuditLog.js');

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const RULES = { officeStart: '09:00', officeEnd: '17:00', graceMinutes: 15, paidLeavesPerMonth: 1, workingDays: [1, 2, 3, 4, 5, 6], holidays: [], studentGraceMinutes: 15 };
const m = (hhmm) => {
  const [h, mi] = hhmm.split(':').map(Number);
  return h * 60 + mi;
};

/* ---------------------------------------------------------- pure rules ---- */

test('hourly salary: the example from the decisions file (60,000, Nov 2026)', () => {
  // Nov 2026: 25 working days (Sundays off) × 8 h = 200 h, 300 per hour.
  const work = monthDays('2026-11').filter((d) => d.weekday !== 0).map((d) => d.date);
  const scans = new Map();
  work.forEach((date, i) => {
    if (i < 3) scans.set(date, [m('09:40'), m('17:00')]); // 3 × 40 min late = 2 h
    else if (i < 7) scans.set(date, [m('08:55'), m('16:00')]); // 4 × 1 h early = 4 h
    else if (i < 9) scans.set(date, []); // 2 absent: 1 paid leave, 1 short (8 h)
    else scans.set(date, [m('08:50'), m('17:30')]); // on time; staying late is not overtime
  });
  const { summary, days } = staffMonth({ user: { salaryPaisa: 6_000_000, joinedOn: '2026-01-01' }, ym: '2026-11', rules: RULES, scans, today: '2026-12-04' });
  assert.equal(summary.workingDays, 25);
  assert.equal(summary.neededMinutes, 200 * 60);
  assert.equal(summary.hourlyRatePaisa, 30_000);
  assert.equal(summary.lateDays, 3);
  assert.equal(summary.earlyDays, 4);
  assert.equal(summary.absentDays, 1);
  assert.equal(summary.paidLeaveDays, 1);
  assert.equal(summary.shortMinutes, 14 * 60);
  assert.equal(summary.deductionPaisa, 420_000);
  assert.equal(summary.payablePaisa, 5_580_000);
  assert.equal(days.find((d) => d.date === work[7]).status, 'Paid leave', 'the first absent day is the paid leave');
  assert.equal(days.find((d) => d.date === '2026-11-01').status, 'Off');
});

test('grace only for coming late, early leaving has none; missing check-out and holidays', () => {
  const rules = { ...RULES, holidays: [{ date: '2026-11-10', name: 'Iqbal Day' }] };
  const scans = new Map([
    ['2026-11-02', [m('09:15'), m('17:00')]], // inside grace
    ['2026-11-03', [m('09:16'), m('17:00')]], // 16 min late (all of it counts)
    ['2026-11-04', [m('09:00'), m('16:55')]], // 5 min early
    ['2026-11-05', [m('09:00')]], // no check-out
    ['2026-11-10', [m('09:00'), m('17:00')]], // holiday
  ]);
  const { days, summary } = staffMonth({ user: { salaryPaisa: 0, joinedOn: '2026-01-01' }, ym: '2026-11', rules, scans, today: '2026-11-06' });
  const d = (date) => days.find((x) => x.date === date);
  assert.equal(d('2026-11-02').status, 'On time');
  assert.equal(d('2026-11-03').status, 'Late');
  assert.equal(d('2026-11-03').shortMin, 16);
  assert.equal(d('2026-11-04').status, 'Left early');
  assert.equal(d('2026-11-04').shortMin, 5);
  assert.equal(d('2026-11-05').status, 'Missing check-out');
  assert.equal(d('2026-11-05').shortMin, 480);
  assert.equal(d('2026-11-06').status, 'Not in yet', 'today is not short while the day is running');
  assert.equal(d('2026-11-07').status, 'Upcoming');
  assert.equal(d('2026-11-10').status, 'Holiday');
  assert.equal(summary.workingDays, 24, 'the holiday is not a working day');
  assert.equal(summary.missingOutDays, 1);
});

test('days before joining are short; HR correction replaces the scans', () => {
  const fixes = new Map([['2026-11-20', { checkIn: '09:00', checkOut: '17:00', reason: 'Machine was down', byName: 'HR' }]]);
  const { days, summary } = staffMonth({ user: { salaryPaisa: 0, joinedOn: '2026-11-19' }, ym: '2026-11', rules: { ...RULES, paidLeavesPerMonth: 0 }, fixes, today: '2026-11-20' });
  assert.equal(days.find((x) => x.date === '2026-11-18').status, 'Not joined');
  assert.equal(days.find((x) => x.date === '2026-11-19').status, 'Absent');
  const fixed = days.find((x) => x.date === '2026-11-20');
  assert.equal(fixed.status, 'On time');
  assert.equal(fixed.fix.reason, 'Machine was down');
  assert.equal(summary.notJoinedDays, 15);
});

test('student month: present, late after class start + grace, absent, leave does not count', () => {
  const student = {
    admissionDate: '2026-10-20',
    admissionFee: { paidAt: parseMachineTime('2026-10-25 12:00:00') },
    enrollments: [
      { courseName: 'B1.1', shortName: 'B1.1', startMonth: '2026-10', durationMonths: 6, classStart: '10:00' },
      { courseName: 'HF', shortName: 'HF', startMonth: '2026-11', durationMonths: 1, classStart: '09:00' },
    ],
  };
  const scans = new Map([
    ['2026-11-02', [m('09:10'), m('13:00')]],
    ['2026-11-03', [m('09:20')]],
  ]);
  const fixes = new Map([['2026-11-05', { status: 'leave', reason: 'Medical', byName: 'Instructor' }]]);
  const { days, summary } = studentMonth({ student, ym: '2026-11', rules: RULES, scans, fixes, today: '2026-11-06' });
  const d = (date) => days.find((x) => x.date === date);
  assert.equal(summary.classStart, '09:00', 'earliest class of the month');
  assert.equal(d('2026-11-02').status, 'Present');
  assert.equal(d('2026-11-02').outTime, '13:00');
  assert.equal(d('2026-11-03').status, 'Late');
  assert.equal(d('2026-11-04').status, 'Absent');
  assert.equal(d('2026-11-05').status, 'Leave');
  assert.equal(summary.present, 1);
  assert.equal(summary.late, 1);
  assert.equal(summary.absent, 1);
  assert.equal(summary.percent, 67);

  const pending = studentMonth({ student: { ...student, admissionFee: { paidAt: null } }, ym: '2026-11', rules: RULES, scans, today: '2026-11-06' });
  assert.equal(pending.summary.classDays, 0, 'not counted until the admission fee is paid');
});

/* -------------------------------------------------------------- API ---- */

let app;
let sa;
let hr;
let hrKhi;
let rm;
let ins;
let admin;
let staffUser; // an instructor with a salary
let stu; // student record
let stuToken;
const NOW = thisMonthLocal();
const PREV = addMonths(NOW, -1);
const prevWork = monthDays(PREV).filter((d) => d.weekday !== 0).map((d) => d.date);

before(async () => {
  app = await setup();
  sa = await makeUser(app, { role: ROLES.SUPER_ADMIN, email: 'owner@test.pk' });
  hr = await makeUser(app, { role: ROLES.HR, campus: 'FSD', email: 'hr@test.pk', name: 'Usman Ghani' });
  hrKhi = await makeUser(app, { role: ROLES.HR, campus: 'KHI', email: 'hr2@test.pk' });
  rm = await makeUser(app, { role: ROLES.REGIONAL_MANAGER, campus: 'FSD', email: 'rm@test.pk' });
  admin = await makeUser(app, { role: ROLES.ADMIN, campus: 'FSD', email: 'admin@test.pk' });
  await request(app)
    .put('/api/settings')
    .set(auth(sa))
    .send({ ...RULES, maxDiscountPercent: 8, feeDueDay: 10, admissionFee: 15000, admissionDueDays: 7 });

  // Instructor with 60,000 salary, joined long ago.
  const u = await request(app).post('/api/users').set(auth(sa)).send({ name: 'Mubashar Ahmed', phone: '0300-1111111', email: 'ins@test.pk', role: 'instructor', campus: 'FSD', salary: 60000, joinedOn: '2025-01-01' });
  assert.equal(u.status, 201, JSON.stringify(u.body));
  staffUser = u.body.user;
  await User.updateOne({ email: 'ins@test.pk' }, { mustChangePassword: false, passwordHash: (await User.findOne({ email: 'hr@test.pk' }).select('+passwordHash')).passwordHash });
  ins = (await request(app).post('/api/auth/login').send({ email: 'ins@test.pk', password: 'Passw0rd!' })).body.token;

  // A course batch that started last month, and a student whose admission fee was paid then.
  const c = await request(app)
    .post('/api/courses')
    .set(auth(sa))
    .send({ name: 'B1.1 Mechanical', shortName: 'B1.1', monthlyFee: 10000, registrationFee: 0, durationMonths: 6, classStart: '10:00', classEnd: '13:00', days: 'Mon–Sat', campuses: [{ campus: 'FSD', batches: [{ startMonth: NOW }] }] });
  const courseId = c.body.course.id;
  const s = await request(app).post('/api/students').set(auth(admin)).send({ name: 'Ali Raza', fatherName: 'Raza', phone: '0300-2222222', email: 'ali@test.pk', guardian: { phone: '0300-3333333' }, courses: [{ courseId, startMonth: NOW }], discountPercent: 0 });
  assert.equal(s.status, 201, JSON.stringify(s.body));
  await Student.updateOne(
    { _id: s.body.student.id },
    { status: 'active', admissionDate: `${PREV}-01`, 'admissionFee.paidAt': parseMachineTime(`${PREV}-01 10:00:00`), 'enrollments.0.startMonth': PREV }
  );
  stu = await Student.findById(s.body.student.id);
  await User.updateOne({ _id: stu.user }, { mustChangePassword: false, passwordHash: (await User.findOne({ email: 'hr@test.pk' }).select('+passwordHash')).passwordHash });
  stuToken = (await request(app).post('/api/auth/login').send({ email: 'ali@test.pk', password: 'Passw0rd!' })).body.token;

  // Scans for last month: instructor on time every day except one late day and one absent; student present except 2 days.
  const rows = [];
  prevWork.forEach((date, i) => {
    if (i !== 1) rows.push({ machineUserId: staffUser.machineId, at: parseMachineTime(`${date} ${i === 0 ? '10:00' : '08:58'}:00`) });
    if (i !== 1) rows.push({ machineUserId: staffUser.machineId, at: parseMachineTime(`${date} 17:02:00`) });
    if (i > 1) rows.push({ machineUserId: stu.machineId, at: parseMachineTime(`${date} 09:50:00`) });
  });
  await ingestScans({ campus: 'FSD', source: 'import', rows });
});
after(teardown);

test('staff attendance: list, detail with salary only for HR / Super Admin, campus scope', async () => {
  const list = await request(app).get(`/api/attendance/staff?month=${PREV}`).set(auth(hr));
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const row = list.body.rows.find((r) => r.staff.id === staffUser.id);
  assert.equal(row.lateDays, 1);
  assert.equal(row.paidLeaveDays, 1, 'the absent day is the paid leave');
  assert.equal(row.shortMinutes, 60, '1 hour late');
  assert.ok(!('payable' in row), 'no money in the attendance list');

  const short = await request(app).get(`/api/attendance/staff?month=${PREV}&status=short`).set(auth(hr));
  assert.ok(short.body.rows.every((r) => r.shortMinutes > 0));

  const day = await request(app).get(`/api/attendance/staff?date=${prevWork[0]}`).set(auth(hr));
  assert.equal(day.body.mode, 'day');
  assert.equal(day.body.rows.find((r) => r.staff.id === staffUser.id).day.status, 'Late');

  const det = await request(app).get(`/api/attendance/staff/${staffUser.id}?month=${PREV}`).set(auth(hr));
  assert.equal(det.body.summary.salary, 60000);
  assert.equal(det.body.canFix, true);
  const detRm = await request(app).get(`/api/attendance/staff/${staffUser.id}?month=${PREV}`).set(auth(rm));
  assert.equal(detRm.status, 200);
  assert.ok(!('salary' in detRm.body.summary), 'Regional Manager does not see salary');
  assert.equal(detRm.body.canFix, false);

  assert.equal((await request(app).get(`/api/attendance/staff/${staffUser.id}`).set(auth(hrKhi))).status, 403);
  assert.equal((await request(app).get('/api/attendance/staff').set(auth(ins))).status, 403);
});

test('HR correction: reason needed, logged, and can be removed', async () => {
  const url = `/api/attendance/staff/${staffUser.id}/days/${prevWork[0]}`;
  assert.equal((await request(app).put(url).set(auth(hr)).send({ checkIn: '09:00', checkOut: '17:00' })).status, 400);
  assert.equal((await request(app).put(url).set(auth(rm)).send({ checkIn: '09:00', checkOut: '17:00', reason: 'x' })).status, 403);
  assert.equal((await request(app).put(url).set(auth(hr)).send({ checkIn: '17:00', checkOut: '09:00', reason: 'Wrong' })).status, 400);
  const r = await request(app).put(url).set(auth(hr)).send({ checkIn: '09:00', checkOut: '17:00', reason: 'Was in a meeting at the head office' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = r.body.days.find((x) => x.date === prevWork[0]);
  assert.equal(d.status, 'On time');
  assert.equal(d.fix.reason, 'Was in a meeting at the head office');
  assert.equal(r.body.summary.shortMinutes, 0);
  assert.ok(await AuditLog.exists({ action: 'attendance.staff_fix' }));

  const rm1 = await request(app).delete(url).set(auth(hr)).send({ reason: 'Entered by mistake' });
  assert.equal(rm1.body.days.find((x) => x.date === prevWork[0]).status, 'Late');
  // put it back for the salary test
  await request(app).put(url).set(auth(hr)).send({ checkIn: '09:00', checkOut: '17:00', reason: 'Was in a meeting at the head office' });
  assert.equal((await request(app).put(`/api/attendance/staff/${staffUser.id}/days/2999-01-01`).set(auth(hr)).send({ checkIn: '09:00', checkOut: '17:00', reason: 'Future' })).status, 400);
});

test('salaries, salary slips and own slips', async () => {
  const s = await request(app).get(`/api/salaries?month=${PREV}`).set(auth(hr));
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const row = s.body.rows.find((r) => r.staff.id === staffUser.id);
  assert.equal(row.salary, 60000);
  assert.equal(row.deduction, 0, 'late day corrected, absent day is paid leave');
  assert.equal(row.payable, 60000);
  assert.equal(row.slip, null);
  // RM and Admin cannot see salaries
  assert.equal((await request(app).get('/api/salaries').set(auth(rm))).status, 403);

  assert.equal((await request(app).post('/api/salaries/slips').set(auth(hr)).send({ month: NOW })).status, 400, 'month not over');
  const mk = await request(app).post('/api/salaries/slips').set(auth(hr)).send({ month: PREV });
  assert.equal(mk.status, 201, JSON.stringify(mk.body));
  assert.ok(mk.body.made >= 3);
  const again = await request(app).post('/api/salaries/slips').set(auth(hr)).send({ month: PREV });
  assert.equal(again.body.made, 0);
  assert.ok(again.body.replaced >= 3, 'making again replaces');

  const s2 = await request(app).get(`/api/salaries?month=${PREV}`).set(auth(hr));
  assert.equal(s2.body.slipsMade, true);
  const slipId = s2.body.rows.find((r) => r.staff.id === staffUser.id).slip.id;
  const slip = await request(app).get(`/api/salaries/slips/${slipId}`).set(auth(hr));
  assert.match(slip.body.slip.slipNo, /^SS-FSD-\d{4}-9\d{3}$/);
  assert.equal(slip.body.slip.payable, 60000);
  assert.equal((await request(app).get(`/api/salaries/slips/${slipId}`).set(auth(hrKhi))).status, 403);
  assert.equal((await request(app).get(`/api/salaries/slips/${slipId}`).set(auth(ins))).status, 200, 'own slip');
  const mine = await request(app).get('/api/salaries/my-slips').set(auth(ins));
  assert.equal(mine.body.slips.length, 1);
  assert.equal((await request(app).get('/api/salaries/my-slips').set(auth(stuToken))).status, 403);
});

test('student attendance: list, low filter, day view, instructor correction, my attendance', async () => {
  const list = await request(app).get(`/api/attendance/students?month=${PREV}`).set(auth(ins));
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const row = list.body.rows[0];
  assert.equal(row.student.rollNo, stu.rollNo);
  assert.equal(row.absent, 2);
  assert.equal(row.present, prevWork.length - 2);
  assert.equal(list.body.cards.students, 1);

  const day = await request(app).get(`/api/attendance/students?date=${prevWork[0]}`).set(auth(rm));
  assert.equal(day.body.rows[0].day.status, 'Absent');

  const url = `/api/attendance/students/${stu._id}/days/${prevWork[0]}`;
  assert.equal((await request(app).put(url).set(auth(rm)).send({ status: 'present', reason: 'Card forgotten' })).status, 403, 'RM only views');
  assert.equal((await request(app).put(url).set(auth(ins)).send({ status: 'present' })).status, 400, 'reason needed');
  const fix = await request(app).put(url).set(auth(ins)).send({ status: 'present', reason: 'Card forgotten, was in class' });
  assert.equal(fix.status, 200, JSON.stringify(fix.body));
  assert.equal(fix.body.summary.absent, 1);
  assert.ok(await AuditLog.exists({ action: 'attendance.student_fix' }));

  const me = await request(app).get(`/api/attendance/me?month=${PREV}`).set(auth(stuToken));
  assert.equal(me.body.kind, 'student');
  assert.equal(me.body.summary.absent, 1);
  const meStaff = await request(app).get(`/api/attendance/me?month=${PREV}`).set(auth(ins));
  assert.equal(meStaff.body.kind, 'staff');
  assert.ok(!('payable' in meStaff.body.summary));
  assert.equal((await request(app).get(`/api/attendance/students/${stu._id}`).set(auth(hrKhi))).status, 403);
});

test('progress report: instructor saves, student sees it with attendance', async () => {
  const b = await request(app).get(`/api/progress/batches?month=${PREV}`).set(auth(ins));
  assert.equal(b.body.batches.length, 0, 'the batch was created for this month');
  const bNow = await request(app).get(`/api/progress/batches?month=${NOW}`).set(auth(ins));
  const batch = bNow.body.batches[0];
  assert.ok(batch);

  const course = batch.course;
  const sheet = await request(app).get(`/api/progress?course=${course}&startMonth=${PREV}&month=${PREV}`).set(auth(ins));
  assert.equal(sheet.status, 200, JSON.stringify(sheet.body));
  assert.equal(sheet.body.rows.length, 1);
  assert.equal(sheet.body.canEdit, true);
  assert.equal(typeof sheet.body.rows[0].attendance, 'number');

  const bad = await request(app).put('/api/progress').set(auth(ins)).send({ course, startMonth: PREV, month: PREV, rows: [{ student: stu._id.toString(), examMarks: 120 }] });
  assert.equal(bad.status, 400);
  const save = await request(app)
    .put('/api/progress')
    .set(auth(ins))
    .send({ course, startMonth: PREV, month: PREV, rows: [{ student: stu._id.toString(), weeklyTests: 76, examName: 'M3 Electrical', examMarks: 61, remark: 'Practise M3' }] });
  assert.equal(save.body.saved, 1);
  assert.equal((await request(app).put('/api/progress').set(auth(rm)).send({ course, startMonth: PREV, month: PREV, rows: [] })).status, 403);

  const mine = await request(app).get('/api/progress/me').set(auth(stuToken));
  assert.equal(mine.body.reports.length, 1);
  assert.equal(mine.body.reports[0].examMarks, 61);
  assert.equal(mine.body.reports[0].remark, 'Practise M3');
  assert.equal(typeof mine.body.reports[0].attendance, 'number');
});

test('course plan: instructor adds topics, Regional Manager views', async () => {
  const bNow = await request(app).get(`/api/progress/batches?month=${NOW}`).set(auth(ins));
  const { course } = bNow.body.batches[0];
  const add = await request(app).post('/api/plans').set(auth(ins)).send({ course, startMonth: NOW, week: 'Week 1', startsOn: todayLocal(), topic: 'M1 Mathematics: arithmetic' });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  const wrong = await request(app).post('/api/plans').set(auth(ins)).send({ course, startMonth: '2020-01', week: 'Week 1', topic: 'X topic' });
  assert.equal(wrong.status, 400);
  const done = await request(app).patch(`/api/plans/${add.body.plan.id}`).set(auth(ins)).send({ status: 'done' });
  assert.equal(done.body.plan.status, 'done');
  const view = await request(app).get('/api/plans').set(auth(rm));
  assert.equal(view.body.plans.length, 1);
  assert.equal(view.body.instructors[0].name, 'Mubashar Ahmed');
  assert.equal((await request(app).patch(`/api/plans/${add.body.plan.id}`).set(auth(rm)).send({ status: 'planned' })).status, 403);
});

test('holidays and student grace are saved in Settings; holidays are kept when not sent', async () => {
  const r = await request(app)
    .put('/api/settings')
    .set(auth(sa))
    .send({ ...RULES, studentGraceMinutes: 10, holidays: [{ date: '2026-12-25', name: 'Quaid Day' }], maxDiscountPercent: 8, feeDueDay: 10, admissionFee: 15000 });
  assert.equal(r.body.rules.studentGraceMinutes, 10);
  assert.equal(r.body.rules.holidays.length, 1);
  const { holidays, ...noHol } = RULES;
  const r2 = await request(app).put('/api/settings').set(auth(sa)).send({ ...noHol, studentGraceMinutes: 10, maxDiscountPercent: 8, feeDueDay: 10, admissionFee: 15000 });
  assert.equal(r2.body.rules.holidays.length, 1);
});
