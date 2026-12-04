export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  regional_manager: 'Regional Manager',
  admin: 'Admin',
  hr: 'HR',
  instructor: 'Instructor',
  student: 'Student',
};

export const STAFF_ROLES = ['regional_manager', 'admin', 'hr', 'instructor'];

const SA = 'super_admin';
const RM = 'regional_manager';
const AD = 'admin';
const HR = 'hr';
const IN = 'instructor';

// Phase 1 menu. Later phases add Leads, Students, Fees, Attendance, Salaries, EOD.
export const MENU = [
  { group: 'Overview', items: [{ to: '/', label: 'Dashboard', icon: 'dash', roles: [SA, RM, AD, HR, IN, 'student'] }] },
  { group: 'Courses', items: [{ to: '/courses', label: 'Courses', icon: 'book', roles: [SA, RM, AD, HR, IN] }] },
  { group: 'Attendance', items: [{ to: '/machines', label: 'Machines and scans', icon: 'scan', roles: [SA, RM, AD, HR] }] },
  {
    group: 'Admin',
    items: [
      { to: '/users', label: 'Users', icon: 'users', roles: [SA, RM, HR] },
      { to: '/settings', label: 'Settings', icon: 'gear', roles: [SA, RM, AD, HR, IN] },
      { to: '/audit', label: 'Activity log', icon: 'log', roles: [SA, RM] },
    ],
  },
];

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const nm = (n) => Number(n || 0).toLocaleString('en-PK');

export const monthLabel = (ym) => {
  if (!ym) return '';
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
};

export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }) : '—';

export const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }) : '—');

export const todayPk = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

export const t12 = (hhmm) => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
