import mongoose from 'mongoose';
import { ROLE_LIST } from '../config/constants.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, default: '' },
    role: { type: String, enum: ROLE_LIST, required: true },
    // Campus code (KHI / FSD / ISB). Empty for Super Admin, who sees every campus.
    campus: { type: String, default: null },
    designation: { type: String, trim: true, default: '' },
    // Monthly salary in paisa (staff only). Used from Phase 4.
    salaryPaisa: { type: Number, default: 0, min: 0 },
    // ID this person uses on the campus attendance machine. Unique per campus.
    machineId: { type: String, default: null },
    // First working day (YYYY-MM-DD). Days before it are not counted in attendance or salary.
    joinedOn: { type: String, default: null },
    passwordHash: { type: String, required: true, select: false },
    mustChangePassword: { type: Boolean, default: true },
    passwordChangedAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.index({ campus: 1, machineId: 1 }, { unique: true, partialFilterExpression: { machineId: { $type: 'string' } } });
userSchema.index({ role: 1, campus: 1 });

userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    phone: this.phone,
    role: this.role,
    campus: this.campus,
    designation: this.designation,
    salary: Math.round((this.salaryPaisa || 0) / 100),
    machineId: this.machineId,
    joinedOn: this.joinedOn || (this.createdAt ? this.createdAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) : null),
    mustChangePassword: this.mustChangePassword,
    isActive: this.isActive,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model('User', userSchema);
