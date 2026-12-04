import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { lastMail, makeUser, request, ROLES, setup, teardown } from './helpers.js';

const { addMonths, thisMonthLocal } = await import('../src/utils/time.js');
const { monthPlan, findClash } = await import('../src/services/fees.js');

let app;
let sa;
let admin;
let adminKhi;
let instructor;
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const NOW = thisMonthLocal();
const NEXT = addMonths(NOW, 1);
const YY = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }).slice(2, 4);
let cA; // 10,000 × 2, reg 5,000, 09:00–11:00
let cB; // 5,000 × 1, reg 2,000, 11:00–12:00
let cC; // 5,000 × 5, reg 2,000, 10:00–12:00 (clashes with A)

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

before(async () => {
  app = await setup();
  sa = await makeUser(app, { role: ROLES.SUPER_ADMIN, email: 'owner@test.pk' });
  admin = await makeUser(app, { role: ROLES.ADMIN, campus: 'FSD', email: 'admin@test.pk', name: 'Sidra Hameed' });
  adminKhi = await makeUser(app, { role: ROLES.ADMIN, campus: 'KHI', email: 'admin2@test.pk' });
  instructor = await makeUser(app, { role: ROLES.INSTRUCTOR, campus: 'FSD', email: 'inst@test.pk' });
  cA = (await request(app).post('/api/courses').set(auth(sa)).send(course('Aviation Safety', 10000, 5000, 2, '09:00', '11:00', [NOW, addMonths(NOW, -3)]))).body.course.id;
  cB = (await request(app).post('/api/courses').set(auth(sa)).send(course('Human Factors', 5000, 2000, 1, '11:00', '12:00', [NOW]))).body.course.id;
  cC = (await request(app).post('/api/courses').set(auth(sa)).send(course('Aircraft Systems', 5000, 2000, 5, '10:00', '12:00', [NOW, NEXT]))).body.course.id;
  // A scan that arrives before the student exists (machine ID of the first roll no. this year)
  const dev = await request(app).post('/api/devices').set(auth(sa)).send({ campus: 'FSD', name: 'Gate', mode: 'api' });
  await request(app).post('/api/machine/scans').set('X-Device-Token', dev.body.device.token).send({ scans: [{ userId: `20${YY}001`, time: `${NOW}-02 09:00:00` }] });
});
after(teardown);

test('fee rules: monthly per course, registration in first month, discount on course fee only', () => {
  const e = [
    { courseName: 'A', startMonth: '2027-01', durationMonths: 2, monthlyFeePaisa: 1_000_000, registrationFeePaisa: 500_000 },
    { courseName: 'B', startMonth: '2027-01', durationMonths: 1, monthlyFeePaisa: 500_000, registrationFeePaisa: 200_000 },
    { courseName: 'C', startMonth: '2027-01', durationMonths: 5, monthlyFeePaisa: 500_000, registrationFeePaisa: 200_000 },
  ];
  const plan = monthPlan(e, 0);
  assert.deepEqual(plan.map((r) => r.total / 100), [29000, 15000, 5000, 5000, 5000]);
  const d = monthPlan(e, 10);
  assert.equal(d[0].total / 100, 20000 * 0.9 + 9000, '10% off course fees only');
  assert.equal(findClash([{ ...e[0], classStart: '09:00', classEnd: '11:00' }, { ...e[2], classStart: '10:30', classEnd: '12:00' }])[0], 'A');
  assert.equal(findClash([{ ...e[0], classStart: '09:00', classEnd: '11:00' }, { ...e[2], classStart: '11:00', classEnd: '12:00' }]), null);
});

test('batches list shows only this month or later', async () => {
  const r = await request(app).get('/api/students/batches').set(auth(admin));
  assert.equal(r.status, 200);
  const a = r.body.courses.find((c) => c.id === cA);
  assert.deepEqual(a.batches, [NOW]);
});

test('preview: two vouchers with courses, one without; discount over the limit waits for approval', async () => {
  const p = await request(app).post('/api/students/preview').set(auth(admin)).send({ courses: [{ courseId: cA, startMonth: NOW }, { courseId: cB, startMonth: NOW }], discountPercent: 5 });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.admissionFee, 15000);
  assert.equal(p.body.vouchers, 2);
  assert.equal(p.body.firstMonth.total, 15000 * 0.95 + 7000);
  const none = await request(app).post('/api/students/preview').set(auth(admin)).send({ courses: [] });
  assert.equal(none.body.vouchers, 1);
  assert.equal(none.body.firstMonth, null);
  const big = await request(app).post('/api/students/preview').set(auth(admin)).send({ courses: [{ courseId: cA, startMonth: NOW }], discountPercent: 20 });
  assert.equal(big.body.needsApproval, true);
  const clash = await request(app).post('/api/students/preview').set(auth(admin)).send({ courses: [{ courseId: cA, startMonth: NOW }, { courseId: cC, startMonth: NOW }] });
  assert.match(clash.body.clash, /overlapping/);
});

const form = (over = {}) => ({
  name: 'Wali Ahmed',
  fatherName: 'Ahmed Raza',
  phone: '0300-1234567',
  email: 'wali.ahmed@test.pk',
  dob: '2004-05-02',
  gender: 'Male',
  cnic: '33100-1234567-1',
  address: 'House 12, Peoples Colony',
  city: 'Faisalabad',
  guardian: { name: 'Ahmed Raza', relation: 'Father', occupation: 'Business', phone: '0300-7654321' },
  education: { matric: { board: 'BISE Faisalabad', year: '2020', marks: '980/1100' }, inter: { board: 'BISE Faisalabad', year: '2022', marks: '901/1100' } },
  courses: [{ courseId: cA, startMonth: NOW }, { courseId: cB, startMonth: NOW }],
  discountPercent: 0,
  ...over,
});

let studentId;
let password;

test('admission: roll no., machine ID, portal login email, earlier scans linked', async () => {
  const r = await request(app).post('/api/students').set(auth(admin)).send(form());
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const s = r.body.student;
  studentId = s.id;
  assert.equal(s.rollNo, `FSD-${YY}-001`);
  assert.equal(s.machineId, `20${YY}001`);
  assert.equal(s.status, 'admission_pending');
  assert.equal(s.admissionFee.amount, 15000);
  assert.equal(s.courses.length, 2);
  assert.equal(s.feePlan[0].total, 22000, 'first month: 10,000 + 5,000 + 5,000 + 2,000');
  assert.equal(r.body.emailed, true);
  const mail = lastMail('wali.ahmed@test.pk');
  assert.match(mail.text, new RegExp(`Roll no.: FSD-${YY}-001`));
  password = /Password: (\S+)/.exec(mail.text)[1];
  const scans = await request(app).get('/api/scans').set(auth(sa));
  assert.equal(scans.body.scans.find((x) => x.machineUserId === `20${YY}001`).user.name, 'Wali Ahmed');
});

test('admission rules: duplicate email, clash, started batch, other campus course', async () => {
  assert.equal((await request(app).post('/api/students').set(auth(admin)).send(form())).status, 409);
  const clash = await request(app).post('/api/students').set(auth(admin)).send(form({ email: 'x1@test.pk', courses: [{ courseId: cA, startMonth: NOW }, { courseId: cC, startMonth: NOW }] }));
  assert.equal(clash.status, 400);
  const old = await request(app).post('/api/students').set(auth(admin)).send(form({ email: 'x2@test.pk', courses: [{ courseId: cA, startMonth: addMonths(NOW, -3) }] }));
  assert.equal(old.status, 400);
  const khi = await request(app).post('/api/students').set(auth(adminKhi)).send(form({ email: 'x3@test.pk' }));
  assert.equal(khi.status, 400, 'course does not run at Karachi');
  const bad = await request(app).post('/api/students').set(auth(admin)).send(form({ email: 'x4@test.pk', cnic: '123' }));
  assert.equal(bad.status, 400);
});

test('admission without a course; next roll no.; discount above the limit waits for Super Admin', async () => {
  const r = await request(app).post('/api/students').set(auth(admin)).send(form({ name: 'Umair Javed', email: 'umair@test.pk', courses: [], discountPercent: 15 }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.student.rollNo, `FSD-${YY}-002`);
  assert.equal(r.body.student.courses.length, 0);
  assert.deepEqual(r.body.student.discount, { requested: 15, approved: 0, status: 'pending' });
  const list = await request(app).get('/api/students?discount=pending').set(auth(sa));
  assert.equal(list.body.students.length, 1);
  assert.equal(list.body.pendingDiscounts, 1);
  assert.equal((await request(app).post(`/api/students/${r.body.student.id}/discount`).set(auth(admin)).send({ approve: true })).status, 403);
  const ok = await request(app).post(`/api/students/${r.body.student.id}/discount`).set(auth(sa)).send({ approve: true, percent: 12 });
  assert.deepEqual(ok.body.student.discount, { requested: 15, approved: 12, status: 'approved' });
});

test('student logs in, must change password, then sees own record only', async () => {
  const login = await request(app).post('/api/auth/login').send({ email: 'wali.ahmed@test.pk', password });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, 'student');
  const ch = await request(app).post('/api/auth/change-password').set(auth(login.body.token)).send({ currentPassword: password, newPassword: 'Student123' });
  const t = ch.body.token;
  const me = await request(app).get('/api/students/me').set(auth(t));
  assert.equal(me.status, 200);
  assert.equal(me.body.student.rollNo, `FSD-${YY}-001`);
  assert.equal((await request(app).get('/api/students').set(auth(t))).status, 403);
  assert.equal((await request(app).get('/api/leads').set(auth(t))).status, 403);
});

test('list: search, campus scope, instructor can view', async () => {
  const r = await request(app).get(`/api/students?q=FSD-${YY}-001`).set(auth(instructor));
  assert.equal(r.status, 200);
  assert.equal(r.body.students[0].name, 'Wali Ahmed');
  assert.equal((await request(app).get('/api/students').set(auth(adminKhi))).body.total, 0);
  assert.equal((await request(app).get(`/api/students/${studentId}`).set(auth(adminKhi))).status, 403);
  assert.equal((await request(app).get(`/api/students?course=${cB}`).set(auth(admin))).body.total, 1);
});

test('add a course later; clash and duplicates refused', async () => {
  assert.equal((await request(app).post(`/api/students/${studentId}/courses`).set(auth(admin)).send({ courseId: cA, startMonth: NOW })).status, 400);
  assert.equal((await request(app).post(`/api/students/${studentId}/courses`).set(auth(admin)).send({ courseId: cC, startMonth: NOW })).status, 400, 'clashes with A');
  assert.equal((await request(app).post(`/api/students/${studentId}/courses`).set(auth(admin)).send({ courseId: cC, startMonth: NEXT })).status, 400, 'still overlaps A in its 2nd month');
  const cD = (await request(app).post('/api/courses').set(auth(sa)).send(course('Cabin Crew', 8000, 3000, 3, '14:00', '16:00', [NEXT]))).body.course.id;
  const ok = await request(app).post(`/api/students/${studentId}/courses`).set(auth(admin)).send({ courseId: cD, startMonth: NEXT });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.student.courses.length, 3);
});

test('edit: Admin changes contact details, not identity fields', async () => {
  const r = await request(app).patch(`/api/students/${studentId}`).set(auth(admin)).send({ address: 'New address', guardian: { name: 'Ahmed Raza', relation: 'Father', occupation: 'Business', phone: '0301-0000000' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.student.address, 'New address');
  assert.equal((await request(app).patch(`/api/students/${studentId}`).set(auth(admin)).send({ cnic: '33100-7654321-1' })).status, 403);
  assert.equal((await request(app).patch(`/api/students/${studentId}`).set(auth(sa)).send({ cnic: '33100-7654321-1' })).status, 200);
});

test('photo and documents upload', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const p = await request(app).post(`/api/students/${studentId}/files`).set(auth(admin)).field('kind', 'photo').attach('file', png, { filename: 'me.png', contentType: 'image/png' });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  assert.match(p.body.student.photoUrl, /^https:/);
  const d = await request(app).post(`/api/students/${studentId}/files`).set(auth(admin)).field('kind', 'document').field('label', 'CNIC copy').attach('file', Buffer.from('%PDF-1.4'), { filename: 'cnic.pdf', contentType: 'application/pdf' });
  assert.equal(d.status, 201);
  assert.equal(d.body.student.documents[0].label, 'CNIC copy');
  const bad = await request(app).post(`/api/students/${studentId}/files`).set(auth(admin)).field('kind', 'document').attach('file', Buffer.from('x'), { filename: 'a.exe', contentType: 'application/octet-stream' });
  assert.equal(bad.status, 400);
  const del = await request(app).delete(`/api/students/${studentId}/files/${d.body.student.documents[0].id}`).set(auth(admin));
  assert.equal(del.body.student.documents.length, 0);
});

test('resend portal login', async () => {
  const r = await request(app).post(`/api/students/${studentId}/resend-login`).set(auth(admin));
  assert.equal(r.status, 200);
  assert.ok(/Password: (\S+)/.exec(lastMail('wali.ahmed@test.pk').text)[1] !== password);
});
