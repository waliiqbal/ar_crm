import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env, isTest } from './config/env.js';
import { ROLES } from './config/constants.js';
import { allow, blockUntilPasswordChanged, campusScope, requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { AuditLog } from './models/AuditLog.js';
import attendanceRoutes from './routes/attendance.js';
import authRoutes from './routes/auth.js';
import courseRoutes from './routes/courses.js';
import deviceRoutes, { scansRouter } from './routes/devices.js';
import { iclockRouter, machineApiRouter } from './routes/machine.js';
import leadRoutes from './routes/leads.js';
import { planRouter, progressRouter } from './routes/progress.js';
import salaryRoutes from './routes/salaries.js';
import settingsRoutes from './routes/settings.js';
import studentRoutes from './routes/students.js';
import voucherRoutes from './routes/vouchers.js';
import userRoutes from './routes/users.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Attendance machines talk plain text and do not send browser headers, so they come before CORS.
  app.use('/iclock', iclockRouter);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
    })
  );
  app.use(express.json({ limit: '1mb' }));
  if (!isTest) app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.use('/api/auth', authRoutes);
  app.use('/api/machine', machineApiRouter);

  // Everything below needs a logged-in user who has changed the emailed password.
  const secure = [requireAuth, blockUntilPasswordChanged];
  app.use('/api/settings', ...secure, settingsRoutes);
  app.use('/api/users', ...secure, userRoutes);
  app.use('/api/courses', ...secure, courseRoutes);
  app.use('/api/devices', ...secure, deviceRoutes);
  app.use('/api/scans', ...secure, scansRouter);
  app.use('/api/leads', ...secure, leadRoutes);
  app.use('/api/students', ...secure, studentRoutes);
  app.use('/api/vouchers', ...secure, voucherRoutes);
  app.use('/api/attendance', ...secure, attendanceRoutes);
  app.use('/api/salaries', ...secure, salaryRoutes);
  app.use('/api/progress', ...secure, progressRouter);
  app.use('/api/plans', ...secure, planRouter);

  app.get('/api/audit', ...secure, allow(ROLES.SUPER_ADMIN, ROLES.REGIONAL_MANAGER), async (req, res) => {
    const scope = campusScope(req.user);
    const logs = await AuditLog.find(scope ? { campus: { $in: scope } } : {}).sort({ createdAt: -1 }).limit(Math.min(Number(req.query.limit) || 100, 500));
    res.json({ logs: logs.map((l) => ({ id: l._id.toString(), at: l.createdAt, actor: l.actorName, action: l.action, entity: l.entity, campus: l.campus, details: l.details })) });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
