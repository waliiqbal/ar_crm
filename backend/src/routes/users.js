import { Router } from 'express';
import { z } from 'zod';
import { ROLES, ROLE_LABELS, STAFF_ROLES } from '../config/constants.js';
import { allow, campusScope } from '../middleware/auth.js';
import { Campus } from '../models/Campus.js';
import { nextSeq } from '../models/Counter.js';
import { User } from '../models/User.js';
import { audit } from '../utils/audit.js';
import { linkEarlierScans } from '../services/scans.js';
import { badRequest, conflict, forbidden, notFound, parse, toPaisa } from '../utils/http.js';
import { sendMail, welcomeEmail } from '../utils/mailer.js';
import { generatePassword, hashSecret } from '../utils/password.js';
import { todayLocal } from '../utils/time.js';

const router = Router();

const base = {
  name: z.string().trim().min(2, 'Enter the full name.').max(80),
  phone: z.string().trim().min(7, 'Enter a phone number.').max(20),
  designation: z.string().trim().max(60).optional().default(''),
  role: z.enum(STAFF_ROLES, { error: 'Choose a role.' }),
  campus: z.string().trim().toUpperCase(),
  salary: z.coerce.number().min(0).max(10_000_000).optional().default(0),
  joinedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Joining date must be YYYY-MM-DD.').optional(),
};

const createSchema = z.object({ ...base, email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email.')) });
const updateSchema = z.object({ ...base, isActive: z.boolean().optional() }).partial();

async function assertCampusExists(code) {
  if (!(await Campus.exists({ code, isActive: true }))) throw badRequest('Choose a valid campus.');
}

// Staff machine IDs are 9001, 9002, ... per campus (students use their roll no. number, which never starts with 9).
const nextStaffMachineId = async (campus) => String(await nextSeq(`staff-machine:${campus}`, 9000));

// List users. Super Admin: everyone. Regional Manager and HR: staff of their own campus.
router.get('/', allow(ROLES.SUPER_ADMIN, ROLES.REGIONAL_MANAGER, ROLES.HR), async (req, res) => {
  const q = { role: { $ne: ROLES.STUDENT } };
  const scope = campusScope(req.user);
  if (scope) q.campus = { $in: scope };
  else if (req.query.campus && req.query.campus !== 'ALL') q.campus = String(req.query.campus).toUpperCase();
  if (req.query.role && req.query.role !== 'all') q.role = String(req.query.role);
  const users = await User.find(q).sort({ role: 1, name: 1 });
  res.json({ users: users.map((u) => u.toPublic()) });
});

// Add user: makes a random password and emails it.
router.post('/', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const body = parse(createSchema, req.body);
  await assertCampusExists(body.campus);
  if (await User.exists({ email: body.email })) throw conflict('A user with this email already exists.');
  const password = generatePassword();
  const user = await User.create({
    name: body.name,
    email: body.email,
    phone: body.phone,
    role: body.role,
    campus: body.campus,
    designation: body.designation || ROLE_LABELS[body.role],
    salaryPaisa: toPaisa(body.salary),
    joinedOn: body.joinedOn || todayLocal(),
    machineId: await nextStaffMachineId(body.campus),
    passwordHash: await hashSecret(password),
    mustChangePassword: true,
  });
  await linkEarlierScans({ campus: user.campus, machineId: user.machineId, userId: user._id });
  let emailed = true;
  try {
    await sendMail({ to: user.email, ...welcomeEmail({ name: user.name, email: user.email, password, roleLabel: ROLE_LABELS[user.role], extraLine: `Attendance machine ID: ${user.machineId}` }) });
  } catch (e) {
    emailed = false;
    console.error('welcome email failed', e.message);
  }
  await audit(req, { action: 'user.create', entity: 'User', entityId: user._id, campus: user.campus, details: { email: user.email, role: user.role, emailed } });
  res.status(201).json({ user: user.toPublic(), emailed });
});

router.patch('/:id', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const parsed = parse(updateSchema, req.body);
  // Only the fields that were sent (partial() would otherwise fill in defaults).
  const body = Object.fromEntries(Object.entries(parsed).filter(([k]) => Object.hasOwn(req.body || {}, k)));
  const user = await User.findById(req.params.id);
  if (!user || user.role === ROLES.STUDENT) throw notFound('User not found.');
  if (user.role === ROLES.SUPER_ADMIN) throw forbidden('The Super Admin account cannot be changed here.');
  if (body.campus && body.campus !== user.campus) {
    await assertCampusExists(body.campus);
    user.campus = body.campus;
    user.machineId = await nextStaffMachineId(body.campus); // new campus, new machine
    await linkEarlierScans({ campus: user.campus, machineId: user.machineId, userId: user._id });
  }
  for (const k of ['name', 'phone', 'designation', 'role', 'isActive', 'joinedOn']) if (body[k] !== undefined) user[k] = body[k];
  if (body.salary !== undefined) user.salaryPaisa = toPaisa(body.salary);
  await user.save();
  await audit(req, { action: 'user.update', entity: 'User', entityId: user._id, campus: user.campus, details: body });
  res.json({ user: user.toPublic() });
});

// Make a new random password and email it (for someone who cannot use "Forgot password").
router.post('/:id/reset-password', allow(ROLES.SUPER_ADMIN), async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user || user.role === ROLES.SUPER_ADMIN) throw notFound('User not found.');
  const password = generatePassword();
  user.passwordHash = await hashSecret(password);
  user.mustChangePassword = true;
  user.passwordChangedAt = new Date();
  await user.save();
  await sendMail({ to: user.email, ...welcomeEmail({ name: user.name, email: user.email, password, roleLabel: ROLE_LABELS[user.role] }) });
  await audit(req, { action: 'user.reset_password', entity: 'User', entityId: user._id, campus: user.campus });
  res.json({ message: `A new password was emailed to ${user.email}.` });
});

export default router;
