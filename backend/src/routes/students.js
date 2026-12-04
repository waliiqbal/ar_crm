import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ROLES } from '../config/constants.js';
import { allow, assertCampus, campusScope } from '../middleware/auth.js';
import { Campus } from '../models/Campus.js';
import { nextSeq } from '../models/Counter.js';
import { Course } from '../models/Course.js';
import { getRules } from '../models/Setting.js';
import { Student } from '../models/Student.js';
import { User } from '../models/User.js';
import { findClash, monthPlan, planForClient, planRanges, toRupees } from '../services/fees.js';
import { linkEarlierScans } from '../services/scans.js';
import { syncStudentVouchers } from '../services/vouchers.js';
import { audit } from '../utils/audit.js';
import { HttpError, badRequest, conflict, forbidden, notFound, parse } from '../utils/http.js';
import { sendMail, welcomeEmail } from '../utils/mailer.js';
import { generatePassword, hashSecret } from '../utils/password.js';
import { deleteFile, uploadFile } from '../utils/storage.js';
import { thisMonthLocal, todayLocal } from '../utils/time.js';

const router = Router();
const SA = ROLES.SUPER_ADMIN;
const AD = ROLES.ADMIN;
const VIEW = [SA, ROLES.REGIONAL_MANAGER, AD, ROLES.HR, ROLES.INSTRUCTOR];
const EDIT = [SA, AD];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

const txt = (max = 120) => z.string().trim().max(max).optional().default('');
const ymd = z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2005-03-21.')]).optional().default('');
const school = z.object({ board: txt(80), year: txt(10), marks: txt(20) }).optional().default({});
const courseChoice = z.object({ courseId: z.string().min(1), startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a batch.') });

const profileFields = {
  name: z.string().trim().min(2, 'Enter the student name.').max(80),
  fatherName: z.string().trim().min(2, "Enter the father's name.").max(80),
  phone: z.string().trim().min(7, 'Enter a phone number.').max(20),
  dob: ymd,
  gender: z.enum(['', 'Male', 'Female']).optional().default(''),
  cnic: z.string().trim().max(20).regex(/^$|^\d{5}-?\d{7}-?\d$/, 'CNIC / B-Form should look like 35202-1234567-1.').optional().default(''),
  passportNo: txt(20),
  passportExpiry: ymd,
  nationality: txt(40),
  address: txt(250),
  city: txt(60),
  guardian: z.object({ name: txt(80), relation: txt(30), occupation: txt(60), phone: txt(20) }).optional().default({}),
  emergencyPhone: txt(20),
  education: z.object({ matric: school, inter: school }).optional().default({}),
};

/** Turns course choices into enrollments for a campus. Each batch must be at this campus and not started before this month. */
async function buildEnrollments(campus, choices, userId) {
  const now = thisMonthLocal();
  const out = [];
  const seen = new Set();
  for (const ch of choices) {
    if (seen.has(ch.courseId)) throw badRequest('The same course is chosen twice.');
    seen.add(ch.courseId);
    const c = await Course.findById(ch.courseId).catch(() => null);
    if (!c || !c.isActive) throw badRequest('One of the chosen courses is not offered.');
    const run = c.campuses.find((r) => r.campus === campus);
    if (!run || !run.batches.some((b) => b.startMonth === ch.startMonth)) throw badRequest(`${c.name} has no batch starting ${ch.startMonth} at this campus.`);
    if (ch.startMonth < now) throw badRequest(`The ${ch.startMonth} batch of ${c.name} has already started. Choose a later batch.`);
    out.push({
      course: c._id,
      courseName: c.name,
      shortName: c.shortName,
      startMonth: ch.startMonth,
      durationMonths: c.durationMonths,
      monthlyFeePaisa: c.monthlyFeePaisa,
      registrationFeePaisa: c.registrationFeePaisa,
      classStart: c.classStart,
      classEnd: c.classEnd,
      days: c.days,
      addedBy: userId,
    });
  }
  return out;
}

function assertNoClash(enrollments) {
  const clash = findClash(enrollments);
  if (clash) throw badRequest(`${clash[0]} and ${clash[1]} have overlapping class times in the same months. Choose another batch.`);
}

const effectiveDiscount = (s) => (s.discount.status === 'approved' ? s.discount.approved : 0);

function toPublic(s, { full = false } = {}) {
  const out = {
    id: s._id.toString(),
    rollNo: s.rollNo,
    machineId: s.machineId,
    campus: s.campus,
    name: s.name,
    email: s.email,
    phone: s.phone,
    fatherName: s.fatherName,
    admissionDate: s.admissionDate,
    status: s.status,
    photoUrl: s.photo?.url || '',
    discount: { requested: s.discount.requested, approved: s.discount.approved, status: s.discount.status },
    admissionFee: { amount: toRupees(s.admissionFee.amountPaisa), paid: Boolean(s.admissionFee.paidAt) },
    courses: s.enrollments.map((e) => ({ id: e._id.toString(), courseId: e.course.toString(), name: e.courseName, shortName: e.shortName, startMonth: e.startMonth, durationMonths: e.durationMonths })),
  };
  if (full) {
    Object.assign(out, {
      dob: s.dob,
      gender: s.gender,
      cnic: s.cnic,
      passportNo: s.passportNo,
      passportExpiry: s.passportExpiry,
      nationality: s.nationality,
      address: s.address,
      city: s.city,
      guardian: s.guardian,
      emergencyPhone: s.emergencyPhone,
      education: s.education,
      documents: s.documents.map((d) => ({ id: d._id.toString(), label: d.label, url: d.url, fileType: d.fileType, uploadedAt: d.uploadedAt })),
      courses: s.enrollments.map((e) => ({
        id: e._id.toString(),
        courseId: e.course.toString(),
        name: e.courseName,
        shortName: e.shortName,
        startMonth: e.startMonth,
        durationMonths: e.durationMonths,
        monthlyFee: toRupees(e.monthlyFeePaisa),
        registrationFee: toRupees(e.registrationFeePaisa),
        classStart: e.classStart,
        classEnd: e.classEnd,
        days: e.days,
      })),
      feePlan: planForClient(monthPlan(s.enrollments, effectiveDiscount(s))),
      createdAt: s.createdAt,
    });
  }
  return out;
}

async function load(req) {
  const s = await Student.findById(req.params.id);
  if (!s) throw notFound('Student not found.');
  assertCampus(req.user, s.campus);
  return s;
}

const campusFor = (req, bodyCampus) => (req.user.role === SA ? String(bodyCampus || '').toUpperCase() : req.user.campus);

// ---- reading ----

// Courses with batches a new student can join at a campus (this month or later).
router.get('/batches', allow(...EDIT), async (req, res) => {
  const campus = campusFor(req, req.query.campus);
  if (!campus) throw badRequest('Choose a campus.');
  const now = thisMonthLocal();
  const courses = await Course.find({ isActive: true, 'campuses.campus': campus }).sort({ name: 1 });
  res.json({
    month: now,
    courses: courses
      .map((c) => {
        const run = c.campuses.find((r) => r.campus === campus);
        return { ...c.toPublic(), batches: run.batches.map((b) => b.startMonth).filter((m) => m >= now).sort() };
      })
      .filter((c) => c.batches.length),
  });
});

// Fee preview for the admission form.
router.post('/preview', allow(...EDIT), async (req, res) => {
  const body = parse(z.object({ campus: z.string().optional(), courses: z.array(courseChoice).max(10).default([]), discountPercent: z.coerce.number().min(0).max(100).default(0) }), req.body);
  const campus = campusFor(req, body.campus);
  const rules = await getRules();
  const enrollments = await buildEnrollments(campus, body.courses);
  const clash = findClash(enrollments);
  const needsApproval = req.user.role !== SA && body.discountPercent > rules.maxDiscountPercent;
  const plan = monthPlan(enrollments, needsApproval ? 0 : body.discountPercent);
  res.json({
    admissionFee: toRupees(rules.admissionFeePaisa),
    maxDiscountPercent: rules.maxDiscountPercent,
    needsApproval,
    clash: clash ? `${clash[0]} and ${clash[1]} have overlapping class times in the same months.` : null,
    firstMonth: plan[0] ? { month: plan[0].month, ...planForClient([plan[0]])[0] } : null,
    ranges: planRanges(plan).map((r) => ({ ...r, total: toRupees(r.total) })),
    vouchers: plan.length ? 2 : 1,
  });
});

router.get('/me', allow(ROLES.STUDENT), async (req, res) => {
  const s = await Student.findOne({ user: req.user._id });
  if (!s) throw notFound('Your student record was not found.');
  res.json({ student: toPublic(s, { full: true }) });
});

router.get('/', allow(...VIEW), async (req, res) => {
  const q = {};
  const scope = campusScope(req.user);
  if (scope) q.campus = { $in: scope };
  else if (req.query.campus && req.query.campus !== 'ALL') q.campus = String(req.query.campus).toUpperCase();
  const text = String(req.query.q || '').trim();
  if (text) {
    const rx = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$or = [{ name: rx }, { rollNo: rx }, { phone: rx }];
  }
  if (req.query.course && req.query.course !== 'all') q['enrollments.course'] = String(req.query.course);
  if (req.query.status && req.query.status !== 'all') q.status = String(req.query.status);
  if (req.query.discount === 'pending') q['discount.status'] = 'pending';
  if (req.query.month && /^\d{4}-\d{2}$/.test(String(req.query.month))) q.admissionDate = { $regex: `^${req.query.month}` };
  const page = Math.max(1, Number(req.query.page) || 1);
  const per = Math.min(Number(req.query.per) || 20, 100);
  const [total, list, pendingDiscounts] = await Promise.all([
    Student.countDocuments(q),
    Student.find(q).sort({ createdAt: -1 }).skip((page - 1) * per).limit(per),
    Student.countDocuments({ ...(scope ? { campus: { $in: scope } } : {}), 'discount.status': 'pending' }),
  ]);
  res.json({ students: list.map((s) => toPublic(s)), total, page, per, pendingDiscounts });
});

router.get('/:id', allow(...VIEW), async (req, res) => {
  const s = await load(req);
  res.json({ student: toPublic(s, { full: true }) });
});

// ---- admission ----

router.post('/', allow(...EDIT), async (req, res) => {
  const body = parse(
    z.object({
      ...profileFields,
      email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email. The portal login is sent here.')),
      campus: z.string().optional(),
      courses: z.array(courseChoice).max(10).default([]),
      discountPercent: z.coerce.number().min(0).max(100).default(0),
    }),
    req.body
  );
  const campus = campusFor(req, body.campus);
  if (!campus || !(await Campus.exists({ code: campus, isActive: true }))) throw badRequest('Choose a campus.');
  if (await User.exists({ email: body.email })) throw conflict('This email already has an account. Each student needs their own email.');
  const rules = await getRules();
  const enrollments = await buildEnrollments(campus, body.courses, req.user._id);
  assertNoClash(enrollments);

  const pct = body.discountPercent;
  const needsApproval = req.user.role !== SA && pct > rules.maxDiscountPercent;
  const discount = { requested: pct, approved: needsApproval ? 0 : pct, status: pct === 0 ? 'none' : needsApproval ? 'pending' : 'approved' };
  if (!needsApproval && pct) Object.assign(discount, { decidedBy: req.user._id, decidedAt: new Date() });

  // Roll no. per campus and year: FSD-26-001, FSD-26-002 ... Machine ID: 2026001 (the roll no. as a number).
  const today = todayLocal();
  const yy = today.slice(2, 4);
  const seq = await nextSeq(`roll:${campus}:${yy}`);
  const rollNo = `${campus}-${yy}-${String(seq).padStart(3, '0')}`;
  const machineId = `20${yy}${String(seq).padStart(3, '0')}`;

  const password = generatePassword();
  const user = await User.create({
    name: body.name,
    email: body.email,
    phone: body.phone,
    role: ROLES.STUDENT,
    campus,
    designation: 'Student',
    machineId,
    passwordHash: await hashSecret(password),
    mustChangePassword: true,
  });
  let student;
  try {
    const { campus: _c, courses: _cs, discountPercent: _d, ...profile } = body;
    student = await Student.create({
      ...profile,
      user: user._id,
      campus,
      rollNo,
      machineId,
      admissionDate: today,
      discount,
      admissionFee: { amountPaisa: rules.admissionFeePaisa },
      enrollments,
      createdBy: req.user._id,
    });
  } catch (e) {
    await User.deleteOne({ _id: user._id }); // keep things clean if the student record fails
    throw e;
  }
  await linkEarlierScans({ campus, machineId, userId: user._id });
  await syncStudentVouchers(student); // admission fee voucher, and the first month voucher if a course was chosen

  let emailed = true;
  try {
    await sendMail({ to: user.email, ...welcomeEmail({ name: user.name, email: user.email, password, roleLabel: 'Student', extraLine: `Roll no.: ${rollNo}` }) });
  } catch (e) {
    emailed = false;
    console.error('student welcome email failed', e.message);
  }
  await audit(req, { action: 'student.admit', entity: 'Student', entityId: student._id, campus, details: { name: student.name, rollNo, courses: enrollments.map((e) => e.courseName), discount } });
  res.status(201).json({ student: toPublic(student, { full: true }), emailed });
});

// Admin edits contact and family details. Name, father's name, CNIC and date of birth need Super Admin.
router.patch('/:id', allow(...EDIT), async (req, res) => {
  const parsed = parse(z.object(profileFields).partial(), req.body);
  // Only the fields that were sent (defaults must not overwrite saved values).
  const sent = new Set(Object.keys(req.body || {}));
  const body = Object.fromEntries(Object.entries(parsed).filter(([k]) => sent.has(k)));
  const s = await load(req);
  const locked = ['name', 'fatherName', 'cnic', 'dob'];
  if (req.user.role !== SA && locked.some((k) => body[k] !== undefined && body[k] !== s[k])) {
    throw forbidden("Name, father's name, CNIC and date of birth can only be changed by Super Admin.");
  }
  for (const [k, v] of Object.entries(body)) if (v !== undefined) s[k] = v;
  await s.save();
  if (body.name || body.phone) await User.updateOne({ _id: s.user }, { $set: { name: s.name, phone: s.phone } });
  await audit(req, { action: 'student.update', entity: 'Student', entityId: s._id, campus: s.campus, details: { name: s.name, fields: Object.keys(body) } });
  res.json({ student: toPublic(s, { full: true }) });
});

// Add another course later. It joins a batch of the student's campus.
router.post('/:id/courses', allow(...EDIT), async (req, res) => {
  const body = parse(courseChoice, req.body);
  const s = await load(req);
  if (s.enrollments.some((e) => e.course.toString() === body.courseId)) throw badRequest('The student already has this course.');
  const [e] = await buildEnrollments(s.campus, [body], req.user._id);
  assertNoClash([...s.enrollments, e]);
  s.enrollments.push(e);
  await s.save();
  await syncStudentVouchers(s); // that course's first month is billed now
  await audit(req, { action: 'student.add_course', entity: 'Student', entityId: s._id, campus: s.campus, details: { name: s.name, course: e.courseName, startMonth: e.startMonth } });
  res.status(201).json({ student: toPublic(s, { full: true }) });
});

// Super Admin approves or rejects a discount above the limit.
router.post('/:id/discount', allow(SA), async (req, res) => {
  const body = parse(z.object({ approve: z.boolean(), percent: z.coerce.number().min(0).max(100).optional() }), req.body);
  const s = await load(req);
  if (s.discount.status !== 'pending') throw badRequest('There is no discount waiting for approval.');
  s.discount.status = body.approve ? 'approved' : 'rejected';
  s.discount.approved = body.approve ? (body.percent ?? s.discount.requested) : 0;
  s.discount.decidedBy = req.user._id;
  s.discount.decidedAt = new Date();
  await s.save();
  await syncStudentVouchers(s); // unpaid vouchers pick up the approved discount
  await audit(req, { action: body.approve ? 'student.discount_approve' : 'student.discount_reject', entity: 'Student', entityId: s._id, campus: s.campus, details: { name: s.name, percent: s.discount.approved, requested: s.discount.requested } });
  res.json({ student: toPublic(s, { full: true }) });
});

// Email a new portal password.
router.post('/:id/resend-login', allow(...EDIT), async (req, res) => {
  const s = await load(req);
  const user = await User.findById(s.user);
  const password = generatePassword();
  user.passwordHash = await hashSecret(password);
  user.mustChangePassword = true;
  user.passwordChangedAt = new Date();
  await user.save();
  await sendMail({ to: user.email, ...welcomeEmail({ name: user.name, email: user.email, password, roleLabel: 'Student', extraLine: `Roll no.: ${s.rollNo}` }) });
  await audit(req, { action: 'student.resend_login', entity: 'Student', entityId: s._id, campus: s.campus, details: { name: s.name } });
  res.json({ message: `A new portal password was emailed to ${user.email}.` });
});

// ---- photo and documents (Cloudinary) ----

const IMAGE = ['image/jpeg', 'image/png', 'image/webp'];
const DOC = [...IMAGE, 'application/pdf'];

router.post('/:id/files', allow(...EDIT), upload.single('file'), async (req, res) => {
  const s = await load(req);
  const kind = req.body.kind === 'photo' ? 'photo' : 'document';
  const f = req.file;
  if (!f) throw badRequest('Choose a file.');
  if (kind === 'photo' && (!IMAGE.includes(f.mimetype) || f.size > 3 * 1024 * 1024)) throw badRequest('The photo must be a JPG, PNG or WebP image under 3 MB.');
  if (kind === 'document' && !DOC.includes(f.mimetype)) throw badRequest('Documents must be a PDF or an image (JPG, PNG, WebP).');
  const label = kind === 'photo' ? 'Photo' : String(req.body.label || '').trim().slice(0, 60) || 'Document';
  let saved;
  try {
    saved = await uploadFile(f.buffer, { folder: `students/${s.rollNo}`, filename: f.originalname, mimetype: f.mimetype });
  } catch (e) {
    console.error('upload failed', e.message);
    throw new HttpError(502, 'The file could not be saved to storage. Please try again in a moment.');
  }
  if (kind === 'photo') {
    if (s.photo?.publicId) await deleteFile(s.photo.publicId);
    s.photo = { url: saved.url, publicId: saved.publicId };
  } else {
    s.documents.push({ label, url: saved.url, publicId: saved.publicId, fileType: f.mimetype });
  }
  await s.save();
  await audit(req, { action: 'student.upload', entity: 'Student', entityId: s._id, campus: s.campus, details: { name: s.name, label } });
  res.status(201).json({ student: toPublic(s, { full: true }) });
});

router.delete('/:id/files/:fileId', allow(...EDIT), async (req, res) => {
  const s = await load(req);
  const doc = s.documents.id(req.params.fileId);
  if (!doc) throw notFound('Document not found.');
  await deleteFile(doc.publicId, doc.fileType);
  doc.deleteOne();
  await s.save();
  await audit(req, { action: 'student.delete_file', entity: 'Student', entityId: s._id, campus: s.campus, details: { name: s.name, label: doc.label } });
  res.json({ student: toPublic(s, { full: true }) });
});

export default router;
