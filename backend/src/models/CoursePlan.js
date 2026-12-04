import mongoose from 'mongoose';

// One topic in an Instructor's course plan for a campus batch.
const planSchema = new mongoose.Schema(
  {
    campus: { type: String, required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    courseName: { type: String, required: true },
    startMonth: { type: String, required: true }, // batch
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    instructorName: String,
    week: { type: String, required: true },
    startsOn: { type: String, default: '' }, // YYYY-MM-DD
    topic: { type: String, required: true },
    status: { type: String, enum: ['planned', 'in_progress', 'done'], default: 'planned' },
  },
  { timestamps: true }
);

planSchema.index({ campus: 1, course: 1, startMonth: 1, instructor: 1 });

export const CoursePlan = mongoose.model('CoursePlan', planSchema);
