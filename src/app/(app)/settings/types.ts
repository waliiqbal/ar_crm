import type { Role } from "@/lib/roles";

export type CampusRow = {
  id: string;
  name: string;
  city: string;
  code: string;
  note: string;
  active: boolean;
  staff: number;
};

export type UserRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  roles: Role[];
  campusId: string | null;
  active: boolean;
  lastLoginAt: string | null;
};

export type RulesData = {
  instituteName: string;
  logoUrl: string;
  discountLimitPct: number;
  feeDueDay: number;
  graceMinutes: number;
  classStartTime: string;
  absentCutoffTime: string;
  staffStartTime: string;
  halfDayLateHours: number;
  absentLateHours: number;
  requiredHours: number;
  /** paisa */
  expenseApprovalLimit: number;
};
