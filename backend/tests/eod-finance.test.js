import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { lastMail, makeUser, request, ROLES, setup, teardown, User } from './helpers.js';

const { parseMachineTime, thisMonthLocal, todayLocal } = await import('../src/utils/time.js');
const { ingestScans } = await import('../src/services/scans.js');

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const TODAY = todayLocal();
const MONTH = thisMonthLocal();
let app;
let sa;
let rm;
let rm2;
let admin;
let adminKhi;
let hr;
let ins;
let ids = {};

before(async () => {
  app = await setup();
  sa = await makeUser(app, { role: ROLES.SUPER_ADMIN, email: 'owner@test.pk', name: 'Wali Iqbal' });
  rm = await makeUser(app, { role: ROLES.REGIONAL_MANAGER, campus: 'FSD', email: 'rm@test.pk', name: 'Nada Riaz', machineId: '9001' });
  admin = await makeUser(app, { role: ROLES.ADMIN, campus: 'FSD', email: 'admin@test.pk', name: 'Sidra Hameed', machineId: '9002' });
  hr = await makeUser(app, { role: ROLES.HR, campus: 'FSD', email: 'hr@test.pk', name: 'Usman Ghani', machineId: '9003' });
  ins = await makeUser(app, { role: ROLES.INSTRUCTOR, campus: 'FSD', email: 'ins@test.pk', name: 'Mubashar Ahmed', machineId: '9004' });
  adminKhi = await makeUser(app, { role: ROLES.ADMIN, campus: 'KHI', email: 'admin2@test.pk', name: 'Khi Admin', machineId: '9001' });
  rm2 = await makeUser(app, { role: ROLES.REGIONAL_MANAGER, campus: 'KHI', email: 'rm2@test.pk', name: 'Khi RM', machineId: '9002' });
  for (const e of ['rm', 'admin', 'hr', 'ins']) ids[e] = (await User.findOne({ email: `${e}@test.pk` }))._id.toString();
  // Every day is a working day, so the tests work on any weekday.
  await request(app)
    .put('/api/settings')
    .set(auth(sa))
    .send({ officeStart: '09:00', officeEnd: '17:00', graceMinutes: 15, paidLeavesPerMonth: 1, workingDays: [0, 1, 2, 3, 4, 5, 6], maxDiscountPercent: 8, feeDueDay: 10, admissionFee: 15000, admissionDueDays: 7 });
  // Admin and HR scanned in today; the instructor did not (absent).
  await ingestScans({ campus: 'FSD', source: 'import', rows: ['9002', '9003'].map((m) => ({ machineUserId: m, at: parseMachineTime(`${TODAY} 09:00:00`) })) });
});
after(teardown);

let insEod;
test('staff send today\'s EOD once; it is locked', async () => {
  assert.equal((await request(app).post('/api/eod').set(auth(admin)).send({ text: 'short' })).status, 400);
  const r = await request(app).post('/api/eod').set(auth(admin)).send({ text: 'Called 12 leads, 3 visits booked, collected 4 fees.' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await request(app).post('/api/eod').set(auth(admin)).send({ text: 'Trying to send again today.' })).status, 409);
  insEod = (await request(app).post('/api/eod').set(auth(ins)).send({ text: 'Taught M3 Electrical, weekly test checked.' })).body.report;
  await request(app).post('/api/eod').set(auth(rm)).send({ text: 'Reviewed staff reports and fees for the campus.' });
  assert.equal((await request(app).post('/api/eod').set(auth(sa)).send({ text: 'Super Admin does not send EOD.' })).status, 403);
  const mine = await request(app).get('/api/eod/mine').set(auth(admin));
  assert.ok(mine.body.sentToday);
  assert.equal(mine.body.rows[0].date, TODAY);
});

test('Regional Manager list: own campus, not RM reports; missing = absent or not sent', async () => {
  const r = await request(app).get('/api/eod').set(auth(rm));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const names = r.body.rows.map((x) => x.staff.name);
  assert.ok(!names.includes('Nada Riaz'), 'RM own report is for Super Admin');
  assert.ok(!names.includes('Khi Admin'));
  const hrRow = r.body.rows.find((x) => x.staff.name === 'Usman Ghani');
  assert.equal(hrRow.sent, false);
  assert.equal(hrRow.missing, 'today', 'present today, report not sent yet');
  assert.equal(r.body.cards.sent, 2);
  assert.equal(r.body.cards.missing, 1);
  assert.equal((await request(app).get('/api/eod').set(auth(hr))).status, 403);

  const sa1 = await request(app).get('/api/eod?campus=FSD').set(auth(sa));
  assert.ok(sa1.body.rows.some((x) => x.staff.name === 'Nada Riaz'));
  const week = await request(app).get('/api/eod?date=last7').set(auth(sa));
  assert.equal(week.body.dates.length, 7);
});

test('reviews: each reviewer has their own box; RM cannot review an RM report', async () => {
  const r1 = await request(app).post(`/api/eod/${insEod.id}/review`).set(auth(rm)).send({ note: 'Good work.' });
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.equal(r1.body.report.rmReview.done, true);
  assert.equal(r1.body.report.saReview.done, false);
  assert.equal((await request(app).post(`/api/eod/${insEod.id}/review`).set(auth(rm)).send({})).status, 409);
  assert.equal((await request(app).post(`/api/eod/${insEod.id}/review`).set(auth(rm2)).send({})).status, 403, 'other campus');
  const r2 = await request(app).post(`/api/eod/${insEod.id}/review`).set(auth(sa)).send({});
  assert.equal(r2.body.report.saReview.done, true);

  const list = await request(app).get('/api/eod?status=not_reviewed').set(auth(rm));
  assert.deepEqual(list.body.rows.map((x) => x.staff.name), ['Sidra Hameed']);

  const rmRow = (await request(app).get('/api/eod?campus=FSD').set(auth(sa))).body.rows.find((x) => x.staff.name === 'Nada Riaz');
  assert.equal(rmRow.report.rmReview, null, 'RM report has only the Super Admin box');
  assert.equal((await request(app).post(`/api/eod/${rmRow.report.id}/review`).set(auth(rm)).send({})).status, 403);
});

test('day detail with history, and a reminder email', async () => {
  const d = await request(app).get(`/api/eod/day/${ids.ins}/${TODAY}`).set(auth(rm));
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.equal(d.body.sent, true);
  assert.equal(d.body.reportsTo, 'Nada Riaz');
  assert.ok(d.body.history.length >= 1);
  assert.equal(d.body.canReview.rm, false, 'already reviewed');

  const m = await request(app).get(`/api/eod/day/${ids.hr}/${TODAY}`).set(auth(rm));
  assert.equal(m.body.sent, false);
  assert.equal(m.body.canRemind, true);
  const rem = await request(app).post('/api/eod/remind').set(auth(rm)).send({ user: ids.hr, date: TODAY });
  assert.equal(rem.status, 200);
  assert.match(lastMail('hr@test.pk').subject, /EOD/);
  assert.equal((await request(app).get(`/api/eod/day/${ids.ins}/${TODAY}`).set(auth(adminKhi))).status, 403);
  assert.equal((await request(app).get(`/api/eod/day/${ids.admin}/${TODAY}`).set(auth(admin))).status, 200, 'own report');
});

test('expenses and other income; income / expense statement for Super Admin', async () => {
  const add = (t, body) => request(app).post('/api/finance/entries').set(auth(t)).send(body);
  const rent = await add(admin, { kind: 'expense', date: TODAY, category: 'Rent', amount: 150000, method: 'bank', description: 'December rent' });
  assert.equal(rent.status, 201, JSON.stringify(rent.body));
  assert.equal(rent.body.entry.campus, 'FSD');
  assert.equal((await add(admin, { kind: 'income', date: TODAY, category: 'Rent', amount: 10 })).status, 400, 'category must match');
  assert.equal((await add(admin, { kind: 'expense', date: '2999-01-01', category: 'Rent', amount: 10 })).status, 400);
  await add(sa, { kind: 'income', campus: 'FSD', date: TODAY, category: 'Exam and retake fees', amount: 20000 });
  await add(adminKhi, { kind: 'expense', date: TODAY, category: 'Electricity and gas', amount: 30000 });

  // A paid admission fee is fee income.
  const s = await request(app).post('/api/students').set(auth(admin)).send({ name: 'Ali Raza', fatherName: 'Raza', phone: '0300-2222222', email: 'ali@test.pk', courses: [], discountPercent: 0 });
  const v = (await request(app).get(`/api/vouchers/student/${s.body.student.id}`).set(auth(admin))).body.vouchers[0];
  assert.equal((await request(app).post(`/api/vouchers/${v.id}/pay`).set(auth(admin)).send({ method: 'cash' })).status, 200);

  const inc = await request(app).get(`/api/finance/statement?kind=income&month=${MONTH}`).set(auth(sa));
  assert.equal(inc.status, 200, JSON.stringify(inc.body));
  assert.equal(inc.body.totals.income, 35000);
  assert.equal(inc.body.totals.expense, 180000);
  assert.equal(inc.body.totals.byCampus.FSD.expense, 150000);
  assert.equal(inc.body.groups[0].rows.find((r) => r.category === 'Admission fees').total, 15000);
  assert.equal(inc.body.trend.length, 6);
  const exp = await request(app).get(`/api/finance/statement?kind=expense&month=${MONTH}&campus=KHI`).set(auth(sa));
  assert.deepEqual(exp.body.campuses, ['KHI']);
  assert.equal(exp.body.totals.expense, 30000);
  assert.equal((await request(app).get('/api/finance/statement').set(auth(rm))).status, 403);

  const list = await request(app).get('/api/finance/entries').set(auth(rm));
  assert.equal(list.body.entries.length, 2, 'own campus only');
  assert.equal((await request(app).delete(`/api/finance/entries/${rent.body.entry.id}`).set(auth(rm))).status, 403, 'only who entered it or SA');
  assert.equal((await request(app).delete(`/api/finance/entries/${rent.body.entry.id}`).set(auth(admin))).status, 200);
});

test('dashboard for each role', async () => {
  const d1 = await request(app).get('/api/dashboard').set(auth(sa));
  assert.equal(d1.status, 200, JSON.stringify(d1.body));
  assert.equal(d1.body.compare.length, 3);
  assert.ok('profit' in d1.body);
  assert.equal(d1.body.eod.byCampus.FSD.sent, 3);
  const d2 = await request(app).get('/api/dashboard').set(auth(rm));
  assert.deepEqual(d2.body.campuses, ['FSD']);
  assert.ok(!('profit' in d2.body), 'no profit for RM');
  assert.equal(d2.body.myEodSent, true);
  const d3 = await request(app).get('/api/dashboard').set(auth(admin));
  assert.ok('leads' in d3.body && 'fees' in d3.body);
  assert.equal(d3.body.fees.collected, 15000);
  const d4 = await request(app).get('/api/dashboard').set(auth(hr));
  assert.equal(d4.body.staff.in, 2);
  assert.equal(d4.body.myEodSent, false);
  const d5 = await request(app).get('/api/dashboard').set(auth(ins));
  assert.ok('students' in d5.body);
});
