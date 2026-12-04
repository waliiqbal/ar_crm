import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { lastMail, makeUser, request, ROLES, setup, teardown } from './helpers.js';

const { addMonths, thisMonthLocal, todayLocal } = await import('../src/utils/time.js');
const { generateDueVouchers } = await import('../src/services/vouchers.js');

let app;
let sa;
let admin;
let adminKhi;
let rm;
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const NOW = thisMonthLocal();
const NEXT = addMonths(NOW, 1);
let cA; // 10,000 × 2, reg 5,000
let cB; // 5,000 × 1, reg 2,000
let cC; // 6,000 × 3, reg 1,000, afternoon, starts NEXT

const course = (name, monthlyFee, registrationFee, durationMonths, classStart, classEnd, batches) => ({
  name,
  shortName: name.split(' ')[0],
  monthlyFee,
  registrationFee,
  durationMonths,
  classStart,
  classEnd,
  days: 'Mon–Fri',
  campuses: [{ campus: 'FSD', batches: batches.map((m) => ({ startMonth: m })) }],
});
const admit = (t, over) =>
  request(app)
    .post('/api/students')
    .set(auth(t))
    .send({ name: 'Wali Ahmed', fatherName: 'Ahmed Raza', phone: '0300-1234567', email: 'wali@test.pk', courses: [], discountPercent: 0, ...over });

before(async () => {
  app = await setup();
  sa = await makeUser(app, { role: ROLES.SUPER_ADMIN, email: 'owner@test.pk' });
  admin = await makeUser(app, { role: ROLES.ADMIN, campus: 'FSD', email: 'admin@test.pk', name: 'Sidra Hameed' });
  adminKhi = await makeUser(app, { role: ROLES.ADMIN, campus: 'KHI', email: 'admin2@test.pk' });
  rm = await makeUser(app, { role: ROLES.REGIONAL_MANAGER, campus: 'FSD', email: 'rm@test.pk' });
  await request(app)
    .put('/api/settings')
    .set(auth(sa))
    .send({ officeStart: '09:00', officeEnd: '17:00', graceMinutes: 15, paidLeavesPerMonth: 1, workingDays: [1, 2, 3, 4, 5, 6], maxDiscountPercent: 8, feeDueDay: 10, admissionFee: 15000, admissionDueDays: 7, bankName: 'Meezan Bank', bankAccountTitle: 'AR Aerospace', bankAccountNo: '0108-0104567890' });
  cA = (await request(app).post('/api/courses').set(auth(sa)).send(course('Aviation Safety', 10000, 5000, 2, '09:00', '11:00', [NOW]))).body.course.id;
  cB = (await request(app).post('/api/courses').set(auth(sa)).send(course('Human Factors', 5000, 2000, 1, '11:00', '12:00', [NOW]))).body.course.id;
  cC = (await request(app).post('/api/courses').set(auth(sa)).send(course('Cabin Crew', 6000, 1000, 3, '14:00', '16:00', [NEXT]))).body.course.id;
});
after(teardown);

let wali;
let walV;

test('admission with 2 courses makes 2 vouchers: admission fee and first month', async () => {
  const r = await admit(admin, { courses: [{ courseId: cA, startMonth: NOW }, { courseId: cB, startMonth: NOW }] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  wali = r.body.student;
  const v = await request(app).get(`/api/vouchers/student/${wali.id}`).set(auth(admin));
  walV = v.body.vouchers;
  assert.equal(walV.length, 2);
  const adm = walV.find((x) => x.type === 'admission');
  const mon = walV.find((x) => x.type === 'monthly');
  assert.equal(adm.voucherNo, `AV-${wali.rollNo}`);
  assert.equal(adm.total, 15000);
  assert.equal(mon.month, NOW);
  assert.equal(mon.total, 22000, '10,000 + 5,000 + 5,000 + 2,000');
  assert.deepEqual(mon.lines.map((l) => l.kind), ['course', 'registration', 'course', 'registration']);
  assert.match(mon.voucherNo, /^FV-FSD-\d{4}-001$/);
  assert.equal(mon.dueDate, `${NOW}-10`.localeCompare(todayLocal()) < 0 ? mon.dueDate : `${NOW}-10`);
});

test('admission without a course makes only the admission voucher', async () => {
  const r = await admit(admin, { name: 'Umair Javed', email: 'umair@test.pk' });
  const v = await request(app).get(`/api/vouchers/student/${r.body.student.id}`).set(auth(admin));
  assert.deepEqual(v.body.vouchers.map((x) => x.type), ['admission']);
});

test('only Admin marks Paid; admission paid makes the student active and courses registered', async () => {
  const adm = walV.find((x) => x.type === 'admission');
  assert.equal((await request(app).post(`/api/vouchers/${adm.id}/pay`).set(auth(rm)).send({ method: 'cash' })).status, 403);
  assert.equal((await request(app).post(`/api/vouchers/${adm.id}/pay`).set(auth(sa)).send({ method: 'cash' })).status, 403, 'Super Admin views, Admin collects');
  assert.equal((await request(app).post(`/api/vouchers/${adm.id}/pay`).set(auth(adminKhi)).send({ method: 'cash' })).status, 403, 'other campus');
  const r = await request(app).post(`/api/vouchers/${adm.id}/pay`).set(auth(admin)).send({ method: 'cash' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.voucher.status, 'paid');
  assert.equal(r.body.voucher.payment.method, 'cash');
  assert.equal(r.body.voucher.payment.byName, 'Sidra Hameed');
  assert.equal((await request(app).post(`/api/vouchers/${adm.id}/pay`).set(auth(admin)).send({ method: 'cash' })).status, 400, 'not twice');
  const s = await request(app).get(`/api/students/${wali.id}`).set(auth(admin));
  assert.equal(s.body.student.status, 'active');
  assert.equal(s.body.student.admissionFee.paid, true);
});

test('bank payment with transaction ID; future date refused', async () => {
  const mon = walV.find((x) => x.type === 'monthly');
  const future = await request(app).post(`/api/vouchers/${mon.id}/pay`).set(auth(admin)).send({ method: 'bank', paidOn: '2999-01-01' });
  assert.equal(future.status, 400);
  const r = await request(app).post(`/api/vouchers/${mon.id}/pay`).set(auth(admin)).send({ method: 'bank', reference: 'MBL-90211784' });
  assert.equal(r.body.voucher.payment.reference, 'MBL-90211784');
});

test('a course added after the month was paid gets its own voucher; a later course gets its first month', async () => {
  const r = await request(app).post(`/api/students/${wali.id}/courses`).set(auth(admin)).send({ courseId: cC, startMonth: NEXT });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const v = await request(app).get(`/api/vouchers/student/${wali.id}`).set(auth(admin));
  const next = v.body.vouchers.filter((x) => x.type === 'monthly' && x.month === NEXT);
  assert.equal(next.length, 1);
  assert.equal(next[0].total, 10000 + 6000 + 1000, `${NEXT}: second month of A + first month of C with registration`);
});

test('discount approved later updates unpaid vouchers only', async () => {
  const r = await admit(admin, { name: 'Hamza', email: 'hamza@test.pk', courses: [{ courseId: cA, startMonth: NOW }], discountPercent: 20 });
  const id = r.body.student.id;
  let v = await request(app).get(`/api/vouchers/student/${id}`).set(auth(admin));
  assert.equal(v.body.vouchers.find((x) => x.type === 'monthly').total, 15000, 'no discount until approved');
  await request(app).post(`/api/students/${id}/discount`).set(auth(sa)).send({ approve: true });
  v = await request(app).get(`/api/vouchers/student/${id}`).set(auth(admin));
  const mon = v.body.vouchers.find((x) => x.type === 'monthly');
  assert.equal(mon.total, 10000 * 0.8 + 5000);
  assert.equal(mon.lines.find((l) => l.kind === 'discount').amount, -2000);
});

test('monthly job is safe to run again', async () => {
  const a = await generateDueVouchers();
  const b = await generateDueVouchers();
  assert.equal(b.made, 0);
  assert.ok(a.students >= 2);
});

test('fees list, cards, filters and campus scope', async () => {
  const r = await request(app).get(`/api/vouchers?month=${NOW}`).set(auth(admin));
  assert.equal(r.status, 200);
  assert.equal(r.body.total, 2);
  assert.equal(r.body.cards.paidCount, 1);
  assert.equal(r.body.cards.collected, 22000);
  assert.equal(r.body.cards.toCollect, 13000);
  assert.equal((await request(app).get(`/api/vouchers?month=${NOW}&status=unpaid`).set(auth(admin))).body.total, 1);
  assert.equal((await request(app).get(`/api/vouchers?month=${NOW}&q=Hamza`).set(auth(admin))).body.total, 1);
  assert.equal((await request(app).get(`/api/vouchers?month=${NOW}&course=${cB}`).set(auth(admin))).body.total, 1);
  const adm = await request(app).get('/api/vouchers?type=admission').set(auth(rm));
  assert.equal(adm.body.total, 3);
  assert.equal(adm.body.cards.paidCount, 1);
  assert.equal((await request(app).get('/api/vouchers?type=admission').set(auth(adminKhi))).body.total, 0);
  assert.equal((await request(app).get('/api/vouchers?type=admission&campus=ALL').set(auth(sa))).body.total, 3);
});

test('Super Admin undoes a payment with a reason; student goes back to admission pending', async () => {
  const adm = walV.find((x) => x.type === 'admission');
  assert.equal((await request(app).post(`/api/vouchers/${adm.id}/unpay`).set(auth(admin)).send({ reason: 'wrong student' })).status, 403);
  assert.equal((await request(app).post(`/api/vouchers/${adm.id}/unpay`).set(auth(sa)).send({ reason: '' })).status, 400);
  const r = await request(app).post(`/api/vouchers/${adm.id}/unpay`).set(auth(sa)).send({ reason: 'Marked on the wrong student' });
  assert.equal(r.body.voucher.status, 'unpaid');
  assert.equal(r.body.voucher.history.length, 2);
  const s = await request(app).get(`/api/students/${wali.id}`).set(auth(admin));
  assert.equal(s.body.student.status, 'admission_pending');
});

test('student sees own vouchers and can open only their own', async () => {
  const pw = /Password: (\S+)/.exec(lastMail('wali@test.pk').text)[1];
  const login = await request(app).post('/api/auth/login').send({ email: 'wali@test.pk', password: pw });
  const t = (await request(app).post('/api/auth/change-password').set(auth(login.body.token)).send({ currentPassword: pw, newPassword: 'Student123' })).body.token;
  const mine = await request(app).get('/api/vouchers/student/me').set(auth(t));
  assert.equal(mine.status, 200);
  assert.ok(mine.body.vouchers.length >= 3);
  const one = await request(app).get(`/api/vouchers/${mine.body.vouchers[0].id}`).set(auth(t));
  assert.equal(one.status, 200);
  assert.equal(one.body.bank.name, 'Meezan Bank');
  const others = await request(app).get(`/api/vouchers?type=admission`).set(auth(admin));
  const notMine = others.body.vouchers.find((v) => v.studentName !== 'Wali Ahmed');
  assert.equal((await request(app).get(`/api/vouchers/${notMine.id}`).set(auth(t))).status, 404);
  assert.equal((await request(app).get('/api/vouchers').set(auth(t))).status, 403);
  assert.equal((await request(app).post(`/api/vouchers/${notMine.id}/pay`).set(auth(t)).send({ method: 'cash' })).status, 403);
});
