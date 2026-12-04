import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../config/constants.js';
import { allow } from '../middleware/auth.js';
import { Campus } from '../models/Campus.js';
import { getRules } from '../models/Setting.js';
import { audit } from '../utils/audit.js';
import { badRequest, parse, toPaisa } from '../utils/http.js';

const router = Router();
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm, for example 09:00.');

router.get('/', async (_req, res) => {
  const rules = await getRules();
  res.json({ rules: rules.toPublic() });
});

router.put('/', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const body = parse(
    z.object({
      officeStart: hhmm,
      officeEnd: hhmm,
      graceMinutes: z.coerce.number().int().min(0).max(120),
      paidLeavesPerMonth: z.coerce.number().int().min(0).max(10),
      workingDays: z.array(z.coerce.number().int().min(0).max(6)).min(1, 'Choose at least one working day.'),
      maxDiscountPercent: z.coerce.number().min(0).max(100),
      feeDueDay: z.coerce.number().int().min(1).max(28),
      admissionFee: z.coerce.number().min(0).max(10_000_000),
      admissionDueDays: z.coerce.number().int().min(1).max(60).optional().default(7),
      bankName: z.string().trim().max(60).optional().default(''),
      bankAccountTitle: z.string().trim().max(80).optional().default(''),
      bankAccountNo: z.string().trim().max(40).optional().default(''),
    }),
    req.body
  );
  if (body.officeEnd <= body.officeStart) throw badRequest('Office end time must be after the start time.');
  const rules = await getRules();
  const { admissionFee, ...rest } = body;
  Object.assign(rules, rest, { admissionFeePaisa: toPaisa(admissionFee), workingDays: [...new Set(body.workingDays)].sort(), updatedBy: req.user._id });
  await rules.save();
  await audit(req, { action: 'settings.update', entity: 'Setting', entityId: rules._id, details: body });
  res.json({ rules: rules.toPublic() });
});

router.get('/campuses', async (_req, res) => {
  const campuses = await Campus.find({ isActive: true }).sort({ name: 1 });
  res.json({ campuses: campuses.map((c) => ({ code: c.code, name: c.name })) });
});

export default router;
