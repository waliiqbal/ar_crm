import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { makeUser, request, ROLES, setup, teardown } from './helpers.js';

let app;
let sa;
let admin;
let hrKhi;

before(async () => {
  app = await setup();
  sa = await makeUser(app, { role: ROLES.SUPER_ADMIN, email: 'owner@test.pk' });
  admin = await makeUser(app, { role: ROLES.ADMIN, campus: 'FSD', email: 'admin@test.pk' });
  hrKhi = await makeUser(app, { role: ROLES.HR, campus: 'KHI', email: 'hr@test.pk' });
  // Staff with machine IDs, to check that scans find their owner
  await makeUser(app, { role: ROLES.INSTRUCTOR, campus: 'FSD', email: 'inst@test.pk', machineId: '9001', name: 'Mubashar Ahmed' });
});
after(teardown);

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const course = {
  name: 'B1.1 Aircraft Maintenance (Mechanical)',
  shortName: 'B1.1',
  monthlyFee: 25000,
  registrationFee: 5000,
  durationMonths: 24,
  classStart: '09:00',
  classEnd: '13:00',
  days: 'Mon–Sat',
  campuses: [
    { campus: 'FSD', batches: [{ startMonth: '2026-08' }, { startMonth: '2027-02' }] },
    { campus: 'KHI', batches: [{ startMonth: '2026-12' }] },
  ],
};

let courseId;

test('Super Admin adds a course with campus batches; fees are stored exactly', async () => {
  const r = await request(app).post('/api/courses').set(auth(sa)).send(course);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  courseId = r.body.course.id;
  assert.equal(r.body.course.monthlyFee, 25000);
  assert.equal(r.body.course.registrationFee, 5000);
  assert.deepEqual(r.body.course.campuses.find((c) => c.campus === 'FSD').batches.map((b) => b.startMonth), ['2026-08', '2027-02']);
});

test('course validation', async () => {
  const bad = await request(app).post('/api/courses').set(auth(sa)).send({ ...course, classEnd: '08:00' });
  assert.equal(bad.status, 400);
  const bad2 = await request(app).post('/api/courses').set(auth(sa)).send({ ...course, campuses: [{ campus: 'LHR', batches: [] }] });
  assert.equal(bad2.status, 400);
  const bad3 = await request(app).post('/api/courses').set(auth(sa)).send({ ...course, campuses: [{ campus: 'FSD', batches: [{ startMonth: '2026-13' }] }] });
  assert.equal(bad3.status, 400);
});

test('Admin edits only own campus batches; other campus stays', async () => {
  const r = await request(app)
    .put(`/api/courses/${courseId}`)
    .set(auth(admin))
    .send({ ...course, monthlyFee: 26000, campuses: [{ campus: 'FSD', batches: [{ startMonth: '2026-08' }] }, { campus: 'KHI', batches: [] }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.course.monthlyFee, 26000);
  assert.deepEqual(r.body.course.campuses.find((c) => c.campus === 'FSD').batches.map((b) => b.startMonth), ['2026-08']);
  assert.deepEqual(r.body.course.campuses.find((c) => c.campus === 'KHI').batches.map((b) => b.startMonth), ['2026-12']);
});

test('HR sees courses but cannot add them', async () => {
  const list = await request(app).get('/api/courses').set(auth(hrKhi));
  assert.equal(list.status, 200);
  assert.equal(list.body.courses.length, 1);
  assert.equal((await request(app).post('/api/courses').set(auth(hrKhi)).send(course)).status, 403);
});

let adms;
let api;

test('Super Admin registers machines; ADMS needs a serial number', async () => {
  const noSn = await request(app).post('/api/devices').set(auth(sa)).send({ campus: 'FSD', name: 'Main gate', mode: 'adms' });
  assert.equal(noSn.status, 400);
  const a = await request(app).post('/api/devices').set(auth(sa)).send({ campus: 'FSD', name: 'Main gate', mode: 'adms', serialNumber: 'CQZ7232460999' });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  adms = a.body.device;
  const b = await request(app).post('/api/devices').set(auth(sa)).send({ campus: 'FSD', name: 'Staff room', mode: 'api' });
  api = b.body.device;
  assert.ok(api.token && api.token.length > 20);
  const list = await request(app).get('/api/devices').set(auth(admin));
  assert.equal(list.body.devices.length, 2);
  assert.ok(!('token' in list.body.devices[0]), 'token not shown in the list');
  assert.equal((await request(app).get('/api/devices').set(auth(hrKhi))).body.devices.length, 0, 'other campus sees nothing');
});

test('ZKTeco ADMS: handshake and ATTLOG push are stored once, owner found by machine ID', async () => {
  const hs = await request(app).get(`/iclock/cdata?SN=${adms.serialNumber}&options=all`);
  assert.equal(hs.status, 200);
  assert.match(hs.text, /GET OPTION FROM: CQZ7232460999/);
  const unknown = await request(app).get('/iclock/cdata?SN=NOPE');
  assert.equal(unknown.status, 404);

  const body = '9001\t2026-12-04 09:02:11\t0\t1\t0\t0\n2026087\t2026-12-04 09:20:45\t0\t1\t0\t0\n';
  const push = await request(app).post(`/iclock/cdata?SN=${adms.serialNumber}&table=ATTLOG&Stamp=1`).set('Content-Type', 'text/plain').send(body);
  assert.equal(push.status, 200);
  assert.equal(push.text, 'OK: 2');
  // Same data again is not stored twice
  await request(app).post(`/iclock/cdata?SN=${adms.serialNumber}&table=ATTLOG`).set('Content-Type', 'text/plain').send(body);

  const scans = await request(app).get('/api/scans?date=2026-12-04').set(auth(admin));
  assert.equal(scans.status, 200);
  assert.equal(scans.body.scans.length, 2);
  const s9001 = scans.body.scans.find((s) => s.machineUserId === '9001');
  assert.equal(s9001.user.name, 'Mubashar Ahmed');
  assert.equal(new Date(s9001.at).toISOString(), '2026-12-04T04:02:11.000Z', 'Pakistan time stored correctly');
  assert.equal(scans.body.scans.find((s) => s.machineUserId === '2026087').user, null, 'unknown ID kept for later');
});

test('API push with device token', async () => {
  const no = await request(app).post('/api/machine/scans').send({ scans: [{ userId: '9001', time: '2026-12-04 17:05:00' }] });
  assert.equal(no.status, 401);
  const r = await request(app).post('/api/machine/scans').set('X-Device-Token', api.token).send({ scans: [{ userId: 9001, time: '2026-12-04 17:05:00' }, { userId: '9001', time: 'bad' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.result.saved, 1);
  assert.equal(r.body.result.skipped, 1);
});

test('import a machine export file (CSV with header, day-first dates, 12-hour time)', async () => {
  const csv = 'No.,Name,Date/Time,Status\n9001,Mubashar,05/12/2026 09:01:00 AM,C/In\n9001,Mubashar,05/12/2026 05:10:00 PM,C/Out\n';
  const r = await request(app).post(`/api/devices/${api.id}/import`).set(auth(admin)).attach('file', Buffer.from(csv), 'export.csv');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.result.saved, 2);
  const day = await request(app).get('/api/scans?date=2026-12-05').set(auth(admin));
  const times = day.body.scans.map((s) => new Date(s.at).toISOString()).sort();
  assert.deepEqual(times, ['2026-12-05T04:01:00.000Z', '2026-12-05T12:10:00.000Z']);
  // HR of another campus cannot import here
  const other = await request(app).post(`/api/devices/${api.id}/import`).set(auth(hrKhi)).attach('file', Buffer.from(csv), 'export.csv');
  assert.equal(other.status, 403);
});

test('unknown IDs filter', async () => {
  const r = await request(app).get('/api/scans?unknown=true').set(auth(sa));
  assert.ok(r.body.scans.length >= 1);
  assert.ok(r.body.scans.every((s) => s.user === null));
});
