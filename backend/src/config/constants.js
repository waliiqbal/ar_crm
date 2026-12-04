export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  REGIONAL_MANAGER: 'regional_manager',
  ADMIN: 'admin',
  HR: 'hr',
  INSTRUCTOR: 'instructor',
  STUDENT: 'student',
};

export const ROLE_LIST = Object.values(ROLES);

// Roles Super Admin can create from "Add user" (students come from the admission form in Phase 2).
export const STAFF_ROLES = [ROLES.REGIONAL_MANAGER, ROLES.ADMIN, ROLES.HR, ROLES.INSTRUCTOR];

export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  regional_manager: 'Regional Manager',
  admin: 'Admin',
  hr: 'HR',
  instructor: 'Instructor',
  student: 'Student',
};

export const DEFAULT_CAMPUSES = [
  { code: 'KHI', name: 'Karachi' },
  { code: 'FSD', name: 'Faisalabad' },
  { code: 'ISB', name: 'Islamabad' },
];

export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
