import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { isTest } from '../config/env.js';
import { OTP_MAX_ATTEMPTS, OTP_TTL_MINUTES } from '../config/constants.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { Otp } from '../models/Otp.js';
import { User } from '../models/User.js';
import { audit } from '../utils/audit.js';
import { badRequest, parse, unauthorized } from '../utils/http.js';
import { otpEmail, sendMail } from '../utils/mailer.js';
import { checkSecret, generateOtp, hashSecret, passwordProblem } from '../utils/password.js';

const router = Router();

// Slow down password guessing and email spam.
const limiter = (max) =>
  rateLimit({ windowMs: 15 * 60 * 1000, limit: isTest ? 10000 : max, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many tries. Please wait a few minutes.' } });

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email.'));

router.post('/login', limiter(30), async (req, res) => {
  const body = parse(z.object({ email, password: z.string().min(1, 'Enter your password.') }), req.body);
  const user = await User.findOne({ email: body.email }).select('+passwordHash');
  const ok = user && user.isActive && (await checkSecret(body.password, user.passwordHash));
  if (!ok) throw unauthorized('Email or password is wrong.');
  user.lastLoginAt = new Date();
  await user.save();
  res.json({ token: signToken(user), user: user.toPublic() });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user.toPublic() });
});

router.post('/change-password', limiter(30), requireAuth, async (req, res) => {
  const body = parse(z.object({ currentPassword: z.string().min(1, 'Enter your current password.'), newPassword: z.string() }), req.body);
  const problem = passwordProblem(body.newPassword);
  if (problem) throw badRequest(problem);
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await checkSecret(body.currentPassword, user.passwordHash))) throw badRequest('Current password is wrong.');
  if (body.currentPassword === body.newPassword) throw badRequest('New password must be different from the current one.');
  user.passwordHash = await hashSecret(body.newPassword);
  user.mustChangePassword = false;
  user.passwordChangedAt = new Date();
  await user.save();
  await audit(req, { action: 'auth.change_password', entity: 'User', entityId: user._id, campus: user.campus });
  // New token, because older ones stop working after a password change.
  res.json({ token: signToken(user), user: user.toPublic() });
});

// Step 1 of "Forgot password": email a 6-digit code. Same answer whether the email exists or not.
router.post('/forgot-password', limiter(10), async (req, res) => {
  const body = parse(z.object({ email }), req.body);
  const user = await User.findOne({ email: body.email, isActive: true });
  if (user) {
    await Otp.deleteMany({ email: body.email, usedAt: null });
    const code = generateOtp();
    await Otp.create({ email: body.email, codeHash: await hashSecret(code), expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000) });
    await sendMail({ to: user.email, ...otpEmail({ name: user.name, code, minutes: OTP_TTL_MINUTES }) });
  }
  res.json({ message: `If this email has an account, a code has been sent. It expires in ${OTP_TTL_MINUTES} minutes.` });
});

// Step 2: check the code and set a new password.
router.post('/reset-password', limiter(20), async (req, res) => {
  const body = parse(z.object({ email, otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.'), newPassword: z.string() }), req.body);
  const problem = passwordProblem(body.newPassword);
  if (problem) throw badRequest(problem);
  const otp = await Otp.findOne({ email: body.email, usedAt: null }).sort({ createdAt: -1 });
  const wrong = badRequest('The code is wrong or has expired. Ask for a new code.');
  if (!otp || otp.expiresAt < new Date() || otp.attempts >= OTP_MAX_ATTEMPTS) throw wrong;
  if (!(await checkSecret(body.otp, otp.codeHash))) {
    otp.attempts += 1;
    await otp.save();
    throw wrong;
  }
  const user = await User.findOne({ email: body.email, isActive: true }).select('+passwordHash');
  if (!user) throw wrong;
  otp.usedAt = new Date();
  await otp.save();
  user.passwordHash = await hashSecret(body.newPassword);
  user.mustChangePassword = false;
  user.passwordChangedAt = new Date();
  await user.save();
  await audit({ user }, { action: 'auth.reset_password', entity: 'User', entityId: user._id, campus: user.campus });
  res.json({ message: 'Password changed. You can log in now.' });
});

export default router;
