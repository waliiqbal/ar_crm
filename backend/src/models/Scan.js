import mongoose from 'mongoose';

// One raw card scan from a machine. Attendance (present / late / hours) is worked out from these in Phase 4.
const scanSchema = new mongoose.Schema(
  {
    campus: { type: String, required: true },
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', default: null },
    machineUserId: { type: String, required: true }, // the ID typed on the machine (roll no. number for students)
    at: { type: Date, required: true },
    source: { type: String, enum: ['adms', 'api', 'import'], required: true },
    // Who this scan belongs to, found by campus + machineUserId. Null if nobody has that ID yet.
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    raw: { type: String, default: '' },
  },
  { timestamps: true }
);

// The same scan sent twice is stored once.
scanSchema.index({ campus: 1, machineUserId: 1, at: 1 }, { unique: true });
scanSchema.index({ campus: 1, at: -1 });

export const Scan = mongoose.model('Scan', scanSchema);
