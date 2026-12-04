import mongoose from 'mongoose';

// One student's monthly progress in one course batch, written by the Instructor.
const progressSchema = new mongoose.Schema(
  {
    campus: { type: String, required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    courseName: { type: String, required: true },
    startMonth: { type: String, required: true }, // batch
    month: { type: String, required: true }, // YYYY-MM the report is for
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    rollNo: String,
    studentName: String,
    weeklyTests: { type: Number, default: null, min: 0, max: 100 }, // average %
    examName: { type: String, default: '' },
    examMarks: { type: Number, default: null, min: 0, max: 100 }, // %
    remark: { type: String, default: '' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
  },
  { timestamps: true }
);

progressSchema.index({ student: 1, course: 1, month: 1 }, { unique: true });
progressSchema.index({ campus: 1, course: 1, startMonth: 1, month: 1 });

export const ProgressReport = mongoose.model('ProgressReport', progressSchema);
