import mongoose from 'mongoose';

const schoolSchema = new mongoose.Schema({ board: String, year: String, marks: String }, { _id: false });

// A course the student joined. Fees and timing are copied at joining time, so later course edits do not change old bills.
const enrollmentSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    courseName: { type: String, required: true },
    shortName: { type: String, default: '' },
    startMonth: { type: String, required: true }, // YYYY-MM, the campus batch start
    durationMonths: { type: Number, required: true },
    monthlyFeePaisa: { type: Number, required: true },
    registrationFeePaisa: { type: Number, default: 0 },
    classStart: String,
    classEnd: String,
    days: String,
    addedAt: { type: Date, default: Date.now },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { _id: true }
);

const fileSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    url: { type: String, required: true },
    publicId: { type: String, default: '' },
    fileType: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const studentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    campus: { type: String, required: true },
    rollNo: { type: String, required: true, unique: true }, // FSD-26-087
    machineId: { type: String, required: true }, // 2026087, what the student uses on the attendance machine
    admissionDate: { type: String, required: true }, // YYYY-MM-DD
    // admission_pending until the admission fee is Paid (Phase 3), then active.
    status: { type: String, enum: ['admission_pending', 'active', 'left'], default: 'admission_pending' },

    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    fatherName: { type: String, trim: true, default: '' },
    dob: { type: String, default: '' }, // YYYY-MM-DD
    gender: { type: String, default: '' },
    cnic: { type: String, trim: true, default: '' },
    passportNo: { type: String, trim: true, default: '' },
    passportExpiry: { type: String, default: '' },
    nationality: { type: String, default: 'Pakistani' },
    address: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    guardian: {
      name: { type: String, default: '' },
      relation: { type: String, default: '' },
      occupation: { type: String, default: '' },
      phone: { type: String, default: '' },
    },
    emergencyPhone: { type: String, default: '' },
    education: { matric: { type: schoolSchema, default: {} }, inter: { type: schoolSchema, default: {} } },

    photo: { url: { type: String, default: '' }, publicId: { type: String, default: '' } },
    documents: { type: [fileSchema], default: [] },

    discount: {
      requested: { type: Number, default: 0 }, // percent asked at admission
      approved: { type: Number, default: 0 }, // percent actually used on course fees
      status: { type: String, enum: ['none', 'approved', 'pending', 'rejected'], default: 'none' },
      decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      decidedAt: { type: Date, default: null },
    },
    admissionFee: {
      amountPaisa: { type: Number, required: true },
      paidAt: { type: Date, default: null },
      method: { type: String, default: '' },
    },
    enrollments: { type: [enrollmentSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

studentSchema.index({ campus: 1, machineId: 1 }, { unique: true });
studentSchema.index({ campus: 1, createdAt: -1 });

export const Student = mongoose.model('Student', studentSchema);
