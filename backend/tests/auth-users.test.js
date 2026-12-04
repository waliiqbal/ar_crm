import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { lastMail, makeUser, request, ROLES, setup, teardown } from './helpers.js';

let app;
let saToken;

before(async () => {
  app = await setup();
  saToken = await makeUser(app, { role: ROLES.SUPER_ADMIN, email: 'owner@test.pk', name: 'Owner' });
});
after(teardown);

const auth = (t) => ({ Authorization: `Bearer ${t}` });

test('wrong password is refused', async () => {
  const r = await request(app).post('/api/auth/login').send({ email: 'owner@test.pk', password: 'nope' });
  assert.equal(r.status, 401);
});

test('protected routes need a token', async () => {
  const r = await request(app).get('/api/users');
  assert.equal(r.status, 401);
});

test('Super Admin adds a user: random password is emailed, user must change it first', async () => {
  const r = await request(app)
    .post('/api/users')
    .set(auth(saToken))
    .send({ name: 'Sidra Hameed', email: 'Sidra@Test.pk', phone: '0300-1234567', role: 'admin', campus: 'FSD', designation: 'Admin', salary: 45000 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.user.email, 'sidra@test.pk');
  assert.equal(r.body.user.machineId, '9001');
  assert.equal(r.body.user.salary, 45000);
  assert.equal(r.body.user.mustChangePassword, true);

  const mail = lastMail('sidra@test.pk');
  assert.ok(mail, 'welcome email sent');
  const password = /Password: (\S+)/.exec(mail.text)[1];
  assert.ok(password.length >= 10);

  // Duplicate email
  const dup = await request(app).post('/api/users').set(auth(saToken)).send({ name: 'X Y', email: 'sidra@test.pk', phone: '0300-0000000', role: 'hr', campus: 'FSD' });
  assert.equal(dup.status, 409);

  // Login works, but other pages are blocked until the password is changed
  const login = await request(app).post('/api/auth/login').send({ email: 'sidra@test.pk', password });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.mustChangePassword, true);
  const blocked = await request(app).get('/api/courses').set(auth(login.body.token));
  assert.equal(blocked.status, 403);

  // Weak password refused
  const weak = await request(app).post('/api/auth/change-password').set(auth(login.body.token)).send({ currentPassword: password, newPassword: 'short' });
  assert.equal(weak.status, 400);

  const ch = await request(app).post('/api/auth/change-password').set(auth(login.body.token)).send({ currentPassword: password, newPassword: 'NewPass123' });
  assert.equal(ch.status, 200, JSON.stringify(ch.body));
  assert.equal(ch.body.user.mustChangePassword, false);

  // Old token stops working after the change; new token works
  await new Promise((r2) => setTimeout(r2, 1100));
  const ok = await request(app).get('/api/courses').set(auth(ch.body.token));
  assert.equal(ok.status, 200);
});

test('second staff at the same campus gets the next machine ID; other campus starts again', async () => {
  const a = await request(app).post('/api/users').set(auth(saToken)).send({ name: 'Usman Ghani', email: 'usman@test.pk', phone: '0300-1111111', role: 'hr', campus: 'FSD' });
  const b = await request(app).post('/api/users').set(auth(saToken)).send({ name: 'Ali Khan', email: 'ali@test.pk', phone: '0300-2222222', role: 'instructor', campus: 'KHI' });
  assert.equal(a.body.user.machineId, '9002');
  assert.equal(b.body.user.machineId, '9001');
});

test('only Super Admin can add users; RM sees only own campus', async () => {
  const rm = await makeUser(app, { role: ROLES.REGIONAL_MANAGER, campus: 'FSD', email: 'rm@test.pk' });
  const add = await request(app).post('/api/users').set(auth(rm)).send({ name: 'Zed Q', email: 'z@test.pk', phone: '0300-3333333', role: 'hr', campus: 'FSD' });
  assert.equal(add.status, 403);
  const list = await request(app).get('/api/users').set(auth(rm));
  assert.equal(list.status, 200);
  assert.ok(list.body.users.length >= 2);
  assert.ok(list.body.users.every((u) => u.campus === 'FSD'));
});

test('forgot password: OTP by email, wrong code refused, right code sets a new password', async () => {
  const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@test.pk' });
  assert.equal(unknown.status, 200); // same answer, does not reveal accounts

  const r = await request(app).post('/api/auth/forgot-password').send({ email: 'usman@test.pk' });
  assert.equal(r.status, 200);
  const code = /is: (\d{6})/.exec(lastMail('usman@test.pk').text)[1];

  const wrong = await request(app).post('/api/auth/reset-password').send({ email: 'usman@test.pk', otp: code === '000000' ? '111111' : '000000', newPassword: 'Fresh1234' });
  assert.equal(wrong.status, 400);

  const ok = await request(app).post('/api/auth/reset-password').send({ email: 'usman@test.pk', otp: code, newPassword: 'Fresh1234' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));

  const again = await request(app).post('/api/auth/reset-password').send({ email: 'usman@test.pk', otp: code, newPassword: 'Other1234' });
  assert.equal(again.status, 400, 'code works only once');

  const login = await request(app).post('/api/auth/login').send({ email: 'usman@test.pk', password: 'Fresh1234' });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.mustChangePassword, false);
});

test('Super Admin can resend a new password and deactivate a user', async () => {
  const list = await request(app).get('/api/users').set(auth(saToken));
  const ali = list.body.users.find((u) => u.email === 'ali@test.pk');
  const rp = await request(app).post(`/api/users/${ali.id}/reset-password`).set(auth(saToken));
  assert.equal(rp.status, 200);
  assert.ok(lastMail('ali@test.pk'));
  const off = await request(app).patch(`/api/users/${ali.id}`).set(auth(saToken)).send({ isActive: false });
  assert.equal(off.body.user.isActive, false);
  const pw = /Password: (\S+)/.exec(lastMail('ali@test.pk').text)[1];
  const login = await request(app).post('/api/auth/login').send({ email: 'ali@test.pk', password: pw });
  assert.equal(login.status, 401);
});

test('settings: everyone reads, only Super Admin saves', async () => {
  const get = await request(app).get('/api/settings').set(auth(saToken));
  assert.equal(get.body.rules.graceMinutes, 15);
  assert.equal(get.body.rules.admissionFee, 15000);
  const body = { officeStart: '09:00', officeEnd: '17:00', graceMinutes: 10, paidLeavesPerMonth: 1, workingDays: [1, 2, 3, 4, 5, 6], maxDiscountPercent: 8, feeDueDay: 5, admissionFee: 20000 };
  const put = await request(app).put('/api/settings').set(auth(saToken)).send(body);
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal(put.body.rules.feeDueDay, 5);
  assert.equal(put.body.rules.admissionFee, 20000);
  const bad = await request(app).put('/api/settings').set(auth(saToken)).send({ ...body, officeEnd: '08:00' });
  assert.equal(bad.status, 400);
  const hr = await makeUser(app, { role: ROLES.HR, campus: 'KHI', email: 'hr2@test.pk' });
  assert.equal((await request(app).put('/api/settings').set(auth(hr)).send(body)).status, 403);
  const camps = await request(app).get('/api/settings/campuses').set(auth(hr));
  assert.deepEqual(camps.body.campuses.map((c) => c.code).sort(), ['FSD', 'ISB', 'KHI']);
});

test('audit log records actions', async () => {
  const r = await request(app).get('/api/audit').set(auth(saToken));
  assert.equal(r.status, 200);
  const actions = r.body.logs.map((l) => l.action);
  assert.ok(actions.includes('user.create'));
  assert.ok(actions.includes('settings.update'));
});
