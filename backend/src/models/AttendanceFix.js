import mongoose from 'mongoose';

/**
 * A hand correction of one day, for when the machine missed a scan or the person forgot to punch.
 * Students (Instructor): status present / late / absent / leave.
 * Staff (HR): check in and check out times.
 * Every change is kept in history and in the activity log.
 */
const historySchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
    action: String, // set | remove
    status: String,
    checkIn: String,
    checkOut: String,
    reason: String,
  },
  { _id: false }
);

const fixSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['student', 'staff'], required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    campus: { type: String, required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    active: { type: Boolean, default: true }, // false once removed (history stays)
    status: { type: String, enum: ['present', 'late', 'absent', 'leave', null], default: null },
    checkIn: { type: String, default: null }, // HH:mm
    checkOut: { type: String, default: null },
    reason: { type: String, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true }
);

fixSchema.index({ kind: 1, user: 1, date: 1 }, { unique: true });
fixSchema.index({ campus: 1, date: 1 });

export const AttendanceFix = mongoose.model('AttendanceFix', fixSchema);
