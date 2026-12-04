import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { makeUser, request, ROLES, setup, teardown } from './helpers.js';

let app;
let sa;
let admin;
let adminKhi;
let rm;
let hr;
const auth = (t) => ({ Authorization: `Bearer ${t}` });

before(async () => {
  app = await setup();
  sa = await makeUser(app, { role: ROLES.SUPER_ADMIN, email: 'owner@test.pk' });
  admin = await makeUser(app, { role: ROLES.ADMIN, campus: 'FSD', email: 'admin@test.pk', name: 'Sidra Hameed' });
  adminKhi = await makeUser(app, { role: ROLES.ADMIN, campus: 'KHI', email: 'admin2@test.pk' });
  rm = await makeUser(app, { role: ROLES.REGIONAL_MANAGER, campus: 'FSD', email: 'rm@test.pk' });
  hr = await makeUser(app, { role: ROLES.HR, campus: 'FSD', email: 'hr@test.pk' });
});
after(teardown);

let leadId;

test('Admin adds a lead for own campus; first history line is written', async () => {
  const r = await request(app).post('/api/leads').set(auth(admin)).send({ name: 'Zeeshan Haider', phone: '0300-1112223', source: 'Walk-in', status: 'New', nextCall: '2026-12-10', note: 'Asked about B1.1 fee', campus: 'KHI' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  leadId = r.body.lead.id;
  assert.equal(r.body.lead.campus, 'FSD', 'admin cannot pick another campus');
  assert.equal(r.body.lead.followUps.length, 1);
  assert.match(r.body.lead.followUps[0].text, /Lead added/);
  assert.match(r.body.lead.date, /^\d{4}-\d{2}-\d{2}$/);
});

test('validation and roles', async () => {
  assert.equal((await request(app).post('/api/leads').set(auth(admin)).send({ name: 'Z', phone: '1', source: 'Walk-in', status: 'New' })).status, 400);
  assert.equal((await request(app).post('/api/leads').set(auth(admin)).send({ name: 'Zed Q', phone: '0300-1112224', source: 'TV', status: 'New' })).status, 400);
  assert.equal((await request(app).post('/api/leads').set(auth(rm)).send({ name: 'Zed Q', phone: '0300-1112224', source: 'Walk-in', status: 'New' })).status, 403, 'RM only views');
  assert.equal((await request(app).get('/api/leads').set(auth(hr))).status, 403, 'HR has no leads');
});

test('follow-up updates status, next call and history; closed leads take no follow-ups', async () => {
  const f = await request(app).post(`/api/leads/${leadId}/follow-ups`).set(auth(admin)).send({ text: 'Father picked up. Will visit Saturday.', status: 'Visit booked', nextCall: '2026-12-12' });
  assert.equal(f.status, 201, JSON.stringify(f.body));
  assert.equal(f.body.lead.status, 'Visit booked');
  assert.equal(f.body.lead.nextCall, '2026-12-12');
  assert.equal(f.body.lead.followUps[0].text, 'Father picked up. Will visit Saturday.', 'newest first');
  const done = await request(app).post(`/api/leads/${leadId}/follow-ups`).set(auth(admin)).send({ text: 'Took admission', status: 'Admitted' });
  assert.equal(done.body.lead.nextCall, null);
  const more = await request(app).post(`/api/leads/${leadId}/follow-ups`).set(auth(admin)).send({ text: 'again', status: 'Contacted' });
  assert.equal(more.status, 400);
});

test('edit logs a status change; other campus cannot open it', async () => {
  const r = await request(app).put(`/api/leads/${leadId}`).set(auth(admin)).send({ name: 'Zeeshan Haider', phone: '0300-9999999', source: 'Walk-in', status: 'Interested', nextCall: '2026-12-15', note: 'Wants evening class' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.lead.phone, '0300-9999999');
  assert.match(r.body.lead.followUps[0].text, /Status changed from Admitted to Interested/);
  assert.equal((await request(app).get(`/api/leads/${leadId}`).set(auth(adminKhi))).status, 403);
  assert.equal((await request(app).get(`/api/leads/${leadId}`).set(auth(rm))).status, 200, 'RM of same campus can view');
});

test('list filters, cards and Super Admin campus filter', async () => {
  await request(app).post('/api/leads').set(auth(admin)).send({ name: 'Iqra Malik', phone: '0301-5550001', source: 'Facebook', status: 'Lost' });
  await request(app).post('/api/leads').set(auth(adminKhi)).send({ name: 'Danish Butt', phone: '0302-5550002', source: 'WhatsApp', status: 'New' });
  const fsd = await request(app).get('/api/leads').set(auth(admin));
  assert.equal(fsd.body.total, 2);
  assert.deepEqual(fsd.body.cards, { total: 2, pending: 1, admitted: 0, lost: 1 });
  const fb = await request(app).get('/api/leads?source=Facebook').set(auth(admin));
  assert.equal(fb.body.total, 1);
  const pend = await request(app).get('/api/leads?status=Pending').set(auth(admin));
  assert.equal(pend.body.leads[0].name, 'Zeeshan Haider');
  const q = await request(app).get('/api/leads?q=5550001').set(auth(admin));
  assert.equal(q.body.leads[0].name, 'Iqra Malik');
  const all = await request(app).get('/api/leads?campus=ALL').set(auth(sa));
  assert.equal(all.body.total, 3);
  const khi = await request(app).get('/api/leads?campus=KHI').set(auth(sa));
  assert.equal(khi.body.total, 1);
  const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }).slice(0, 7);
  assert.equal((await request(app).get(`/api/leads?month=${month}`).set(auth(admin))).body.total, 2);
  assert.equal((await request(app).get('/api/leads?month=2020-01').set(auth(admin))).body.total, 0);
});
