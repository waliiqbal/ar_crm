import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ROLES } from '../config/constants.js';
import { allow, assertCampus, campusScope } from '../middleware/auth.js';
import { Course } from '../models/Course.js';
import { CoursePlan } from '../models/CoursePlan.js';
import { ProgressReport } from '../models/ProgressReport.js';
import { getRules } from '../models/Setting.js';
import { Student } from '../models/Student.js';
import { User } from '../models/User.js';
import { loadFixes, loadScans, monthBounds, studentMonth } from '../services/attendance.js';
import { audit } from '../utils/audit.js';
import { badRequest, forbidden, notFound, parse } from '../utils/http.js';
import { addMonths, thisMonthLocal, todayLocal } from '../utils/time.js';

/* ======================================================== progress reports === */

export const progressRouter = Router();
const { SUPER_ADMIN: SA, REGIONAL_MANAGER: RM, ADMIN, INSTRUCTOR: IN, STUDENT } = ROLES;
const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;
const isId = (v) => mongoose.isValidObjectId(v);

function pickCampus(req) {
  const scope = campusScope(req.user);
  if (scope) return scope[0];
  const c = String(req.query.campus || req.body?.campus || '').toUpperCase();
  if (!c || c === 'ALL') throw badRequest('Choose a campus.');
  return c;
}

/** Course batches of a campus that run in a month: for the batch picker. */
progressRouter.get('/batches', allow(SA, RM, IN, ADMIN), async (req, res) => {
  const campus = pickCampus(req);
  const month = monthRe.test(String(req.query.month || '')) ? String(req.query.month) : thisMonthLocal();
  const courses = await Course.find({ 'campuses.campus': campus }).sort({ name: 1 });
  const batches = [];
  for (const c of courses) {
    for (const b of c.campuses.find((x) => x.campus === campus)?.batches || []) {
      const end = addMonths(b.startMonth, c.durationMonths - 1);
      if (b.startMonth <= month && month <= end) batches.push({ course: c._id.toString(), courseName: c.name, shortName: c.shortName, startMonth: b.startMonth, endMonth: end, classStart: c.classStart, classEnd: c.classEnd });
    }
  }
  res.json({ campus, month, batches });
});

async function batchStudents(campus, courseId, startMonth) {
  const list = await Student.find({ campus, status: 'active', 'enrollments.course': courseId }).sort({ rollNo: 1 });
  return list.filter((s) => s.enrollments.some((e) => e.course.toString() === String(courseId) && e.startMonth === startMonth));
}

async function attendancePercents(students, month) {
  const rules = await getRules();
  const { from, to } = monthBounds(month);
  const ids = students.map((s) => s.user);
  const [scans, fixes] = await Promise.all([loadScans(ids, from, to), loadFixes('student', ids, from, to)]);
  const today = todayLocal();
  return new Map(students.map((s) => [s._id.toString(), studentMonth({ student: s, ym: month, rules, scans: scans.get(s.user.toString()), fixes: fixes.get(s.user.toString()), today }).summary.percent]));
}

const reportView = (r) => (r ? { weeklyTests: r.weeklyTests, examName: r.examName, examMarks: r.examMarks, remark: r.remark, by: r.byName, updatedAt: r.updatedAt } : null);

/** One batch's monthly report sheet: every active student of the batch, attendance %, and what was saved. */
progressRouter.get('/', allow(SA, RM, IN, ADMIN), async (req, res) => {
  const campus = pickCampus(req);
  assertCampus(req.user, campus);
  const { course, startMonth } = req.query;
  const month = String(req.query.month || '');
  if (!isId(course) || !monthRe.test(String(startMonth)) || !monthRe.test(month)) throw badRequest('Choose a course batch and month.');
  const students = await batchStudents(campus, course, startMonth);
  const pcs = await attendancePercents(students, month);
  const reports = await ProgressReport.find({ course, month, student: { $in: students.map((s) => s._id) } });
  const byS = new Map(reports.map((r) => [r.student.toString(), r]));
  res.json({
    campus,
    month,
    canEdit: [SA, IN].includes(req.user.role) && month <= thisMonthLocal(),
    rows: students.map((s) => ({ student: { id: s._id.toString(), name: s.name, rollNo: s.rollNo, guardianPhone: s.guardian?.phone || '', phone: s.phone }, attendance: pcs.get(s._id.toString()), report: reportView(byS.get(s._id.toString())) })),
  });
});

const pct = z.union([z.literal(''), z.null(), z.coerce.number().min(0, 'Marks are 0 to 100.').max(100, 'Marks are 0 to 100.')]).transform((v) => (v === '' || v == null ? null : v));
const saveSchema = z.object({
  campus: z.string().optional(),
  course: z.string().refine(isId, 'Choose a course.'),
  startMonth: z.string().regex(monthRe),
  month: z.string().regex(monthRe),
  rows: z
    .array(
      z.object({
        student: z.string().refine(isId),
        weeklyTests: pct.optional().default(null),
        examName: z.string().trim().max(80).optional().default(''),
        examMarks: pct.optional().default(null),
        remark: z.string().trim().max(400).optional().default(''),
      })
    )
    .max(300),
});

// Instructor saves the monthly sheet. Students, Regional Manager and Super Admin can see it.
progressRouter.put('/', allow(SA, IN), async (req, res) => {
  const body = parse(saveSchema, req.body);
  const campus = pickCampus(req);
  assertCampus(req.user, campus);
  if (body.month > thisMonthLocal()) throw badRequest('This month has not started yet.');
  const course = await Course.findById(body.course);
  if (!course) throw notFound('Course not found.');
  const students = await batchStudents(campus, course._id, body.startMonth);
  const allowed = new Map(students.map((s) => [s._id.toString(), s]));
  let saved = 0;
  for (const r of body.rows) {
    const s = allowed.get(r.student);
    if (!s) continue; // not in this batch
    const empty = r.weeklyTests == null && r.examMarks == null && !r.examName && !r.remark;
    if (empty) {
      await ProgressReport.deleteOne({ student: s._id, course: course._id, month: body.month });
      continue;
    }
    await ProgressReport.findOneAndUpdate(
      { student: s._id, course: course._id, month: body.month },
      { $set: { campus, courseName: course.name, startMonth: body.startMonth, rollNo: s.rollNo, studentName: s.name, weeklyTests: r.weeklyTests, examName: r.examName, examMarks: r.examMarks, remark: r.remark, by: req.user._id, byName: req.user.name } },
      { upsert: true }
    );
    saved++;
  }
  await audit(req, { action: 'progress.save', entity: 'Course', entityId: course._id, campus, details: { course: course.name, batch: body.startMonth, month: body.month, saved } });
  res.json({ saved });
});

async function studentReports(s) {
  const reports = await ProgressReport.find({ student: s._id }).sort({ month: -1, courseName: 1 });
  const months = [...new Set(reports.map((r) => r.month))];
  const pcs = new Map();
  for (const m of months) pcs.set(m, (await attendancePercents([s], m)).get(s._id.toString()));
  return reports.map((r) => ({ id: r._id.toString(), month: r.month, courseName: r.courseName, attendance: pcs.get(r.month), ...reportView(r) }));
}

progressRouter.get('/me', allow(STUDENT), async (req, res) => {
  const s = await Student.findOne({ user: req.user._id });
  if (!s) throw notFound('Student record not found.');
  res.json({ reports: await studentReports(s) });
});

progressRouter.get('/student/:id', allow(SA, RM, IN, ADMIN), async (req, res) => {
  const s = await Student.findById(req.params.id).catch(() => null);
  if (!s) throw notFound('Student not found.');
  assertCampus(req.user, s.campus);
  res.json({ reports: await studentReports(s) });
});

/* ============================================================ course plans === */

export const planRouter = Router();
const PLAN_STATUS = ['planned', 'in_progress', 'done'];

const planView = (p) => ({ id: p._id.toString(), course: p.course.toString(), courseName: p.courseName, startMonth: p.startMonth, instructor: p.instructor.toString(), instructorName: p.instructorName, week: p.week, startsOn: p.startsOn, topic: p.topic, status: p.status });

/** Instructors see their own plan. Regional Manager and Super Admin pick an instructor. */
planRouter.get('/', allow(SA, RM, IN), async (req, res) => {
  const campus = pickCampus(req);
  assertCampus(req.user, campus);
  const instructors = await User.find({ role: IN, campus, isActive: true }).sort({ name: 1 });
  const instructor = req.user.role === IN ? req.user._id.toString() : String(req.query.instructor || instructors[0]?._id || '');
  const q = { campus };
  if (isId(instructor)) q.instructor = instructor;
  else return res.json({ campus, instructors: [], instructor: null, plans: [] });
  if (isId(req.query.course)) q.course = req.query.course;
  if (monthRe.test(String(req.query.startMonth || ''))) q.startMonth = req.query.startMonth;
  const plans = await CoursePlan.find(q).sort({ courseName: 1, startMonth: 1, startsOn: 1, createdAt: 1 });
  res.json({ campus, instructors: instructors.map((u) => ({ id: u._id.toString(), name: u.name })), instructor, plans: plans.map(planView) });
});

const planSchema = z.object({
  course: z.string().refine(isId, 'Choose a course batch.'),
  startMonth: z.string().regex(monthRe, 'Choose a course batch.'),
  week: z.string().trim().min(1, 'Enter the week, for example Week 6.').max(30),
  startsOn: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional().default(''),
  topic: z.string().trim().min(2, 'Enter the topic.').max(200),
  status: z.enum(PLAN_STATUS).optional().default('planned'),
});

planRouter.post('/', allow(IN), async (req, res) => {
  const body = parse(planSchema, req.body);
  const course = await Course.findById(body.course);
  const run = course?.campuses.find((c) => c.campus === req.user.campus);
  if (!run || !run.batches.some((b) => b.startMonth === body.startMonth)) throw badRequest('This course batch does not run at your campus.');
  const plan = await CoursePlan.create({ ...body, campus: req.user.campus, courseName: course.name, instructor: req.user._id, instructorName: req.user.name });
  res.status(201).json({ plan: planView(plan) });
});

async function ownPlan(req) {
  const p = await CoursePlan.findById(req.params.id).catch(() => null);
  if (!p) throw notFound('Topic not found.');
  if (!p.instructor.equals(req.user._id)) throw forbidden('Only the instructor who added this topic can change it.');
  return p;
}

planRouter.patch('/:id', allow(IN), async (req, res) => {
  const body = parse(planSchema.pick({ week: true, startsOn: true, topic: true, status: true }).partial(), req.body);
  const p = await ownPlan(req);
  for (const k of ['week', 'startsOn', 'topic', 'status']) if (Object.hasOwn(req.body || {}, k) && body[k] !== undefined) p[k] = body[k];
  await p.save();
  res.json({ plan: planView(p) });
});

planRouter.delete('/:id', allow(IN), async (req, res) => {
  const p = await ownPlan(req);
  await p.deleteOne();
  res.json({ ok: true });
});
