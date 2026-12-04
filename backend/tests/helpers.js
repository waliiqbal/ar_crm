// Test setup: uses a local MongoDB (or compatible) database, never the real one.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/ar_crm_test';
process.env.JWT_SECRET = 'test-secret-not-for-production';
process.env.APP_URL = 'http://localhost:5173';

const { default: mongoose } = await import('mongoose');
const { connectDb } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { DEFAULT_CAMPUSES, ROLES } = await import('../src/config/constants.js');
const { Campus } = await import('../src/models/Campus.js');
const { User } = await import('../src/models/User.js');
const { hashSecret } = await import('../src/utils/password.js');
const { outbox } = await import('../src/utils/mailer.js');
const { default: request } = await import('supertest');

export { outbox, request, User, ROLES };

export async function setup() {
  await connectDb(process.env.MONGODB_URI);
  await mongoose.connection.db.dropDatabase();
  for (const c of DEFAULT_CAMPUSES) await Campus.create(c);
  const app = createApp();
  outbox.length = 0;
  return app;
}

export async function teardown() {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
}

/** Creates a user directly and returns a logged-in token (password already changed). */
export async function makeUser(app, { role, campus = null, email, password = 'Passw0rd!', machineId = null, name = 'Test User' }) {
  await User.create({ name, email, role, campus, machineId, passwordHash: await hashSecret(password), mustChangePassword: false });
  const r = await request(app).post('/api/auth/login').send({ email, password });
  return r.body.token;
}

export const lastMail = (to) => [...outbox].reverse().find((m) => m.to === to);
