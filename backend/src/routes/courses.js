import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../config/constants.js';
import { allow, campusScope } from '../middleware/auth.js';
import { Campus } from '../models/Campus.js';
import { Course } from '../models/Course.js';
import { audit } from '../utils/audit.js';
import { badRequest, notFound, parse, toPaisa } from '../utils/http.js';

const router = Router();
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm, for example 09:00.');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM, for example 2027-01.');

const courseSchema = z.object({
  name: z.string().trim().min(2, 'Enter the course name.').max(120),
  shortName: z.string().trim().max(20).optional().default(''),
  monthlyFee: z.coerce.number().min(0, 'Fee cannot be negative.').max(10_000_000),
  registrationFee: z.coerce.number().min(0).max(10_000_000).optional().default(0),
  durationMonths: z.coerce.number().int().min(1, 'Duration must be at least 1 month.').max(60),
  classStart: hhmm,
  classEnd: hhmm,
  days: z.string().trim().min(1, 'Enter the class days.').max(40),
  campuses: z
    .array(z.object({ campus: z.string().trim().toUpperCase(), batches: z.array(z.object({ startMonth: month })).default([]) }))
    .min(1, 'Choose at least one campus.'),
  isActive: z.boolean().optional(),
});

async function cleanCampuses(list) {
  const codes = (await Campus.find({ isActive: true })).map((c) => c.code);
  const seen = new Set();
  return list.map((c) => {
    if (!codes.includes(c.campus)) throw badRequest(`Unknown campus ${c.campus}.`);
    if (seen.has(c.campus)) throw badRequest(`Campus ${c.campus} is listed twice.`);
    seen.add(c.campus);
    const months = [...new Set(c.batches.map((b) => b.startMonth))].sort();
    return { campus: c.campus, batches: months.map((startMonth) => ({ startMonth })) };
  });
}

const STAFF = [ROLES.SUPER_ADMIN, ROLES.REGIONAL_MANAGER, ROLES.ADMIN, ROLES.HR, ROLES.INSTRUCTOR];

// Staff outside Super Admin only see courses that run at their campus.
router.get('/', allow(...STAFF), async (req, res) => {
  const q = {};
  const scope = campusScope(req.user);
  if (scope) q['campuses.campus'] = { $in: scope };
  if (req.query.active === 'true') q.isActive = true;
  const courses = await Course.find(q).sort({ isActive: -1, name: 1 });
  res.json({ courses: courses.map((c) => c.toPublic()) });
});

router.get('/:id', allow(...STAFF), async (req, res) => {
  const c = await Course.findById(req.params.id);
  if (!c) throw notFound('Course not found.');
  const scope = campusScope(req.user);
  if (scope && !c.campuses.some((x) => scope.includes(x.campus))) throw notFound('Course not found.');
  res.json({ course: c.toPublic() });
});

// Super Admin and Admin add and edit courses (Admin can only change batches of their own campus).
router.post('/', allow(ROLES.SUPER_ADMIN, ROLES.ADMIN), async (req, res) => {
  const body = parse(courseSchema, req.body);
  if (body.classEnd <= body.classStart) throw badRequest('Class end time must be after the start time.');
  let campuses = await cleanCampuses(body.campuses);
  if (req.user.role === ROLES.ADMIN) campuses = campuses.filter((c) => c.campus === req.user.campus);
  if (!campuses.length) throw badRequest('Choose your campus for this course.');
  const course = await Course.create({
    name: body.name,
    shortName: body.shortName,
    monthlyFeePaisa: toPaisa(body.monthlyFee),
    registrationFeePaisa: toPaisa(body.registrationFee),
    durationMonths: body.durationMonths,
    classStart: body.classStart,
    classEnd: body.classEnd,
    days: body.days,
    campuses,
    createdBy: req.user._id,
  });
  await audit(req, { action: 'course.create', entity: 'Course', entityId: course._id, details: { name: course.name } });
  res.status(201).json({ course: course.toPublic() });
});

router.put('/:id', allow(ROLES.SUPER_ADMIN, ROLES.ADMIN), async (req, res) => {
  const body = parse(courseSchema, req.body);
  if (body.classEnd <= body.classStart) throw badRequest('Class end time must be after the start time.');
  const course = await Course.findById(req.params.id);
  if (!course) throw notFound('Course not found.');
  let campuses = await cleanCampuses(body.campuses);
  if (req.user.role === ROLES.ADMIN) {
    // Admin edits fees/timing and only their own campus batches; other campuses stay as they are.
    const mine = campuses.find((c) => c.campus === req.user.campus);
    const others = course.campuses.filter((c) => c.campus !== req.user.campus).map((c) => ({ campus: c.campus, batches: c.batches.map((b) => ({ startMonth: b.startMonth })) }));
    campuses = mine ? [...others, mine] : others;
  }
  Object.assign(course, {
    name: body.name,
    shortName: body.shortName,
    monthlyFeePaisa: toPaisa(body.monthlyFee),
    registrationFeePaisa: toPaisa(body.registrationFee),
    durationMonths: body.durationMonths,
    classStart: body.classStart,
    classEnd: body.classEnd,
    days: body.days,
    campuses,
  });
  if (body.isActive !== undefined) course.isActive = body.isActive;
  await course.save();
  await audit(req, { action: 'course.update', entity: 'Course', entityId: course._id, details: { name: course.name } });
  res.json({ course: course.toPublic() });
});

export default router;
