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

// Menu by role.
export const MENU = [
  {
    group: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: 'dash', roles: [SA, RM, AD, HR, IN] },
      { to: '/eod', label: 'EOD reports', icon: 'eod', roles: [SA, RM] },
      { to: '/my-eod', label: 'My EOD report', icon: 'write', roles: [RM, AD, HR, IN] },
    ],
  },
  {
    group: 'My portal',
    items: [
      { to: '/', label: 'My profile', icon: 'cap', roles: ['student'] },
      { to: '/my-attendance', label: 'My attendance', icon: 'cal', roles: ['student', RM, AD, HR, IN] },
      { to: '/my-progress', label: 'My progress', icon: 'chart', roles: ['student'] },
      { to: '/my-fees', label: 'My fees', icon: 'card', roles: ['student'] },
      { to: '/my-slips', label: 'My salary slips', icon: 'slip', roles: [RM, AD, HR, IN] },
    ],
  },
  {
    group: 'Admissions',
    items: [
      { to: '/leads', label: 'Leads', icon: 'phone', roles: [SA, RM, AD] },
      { to: '/admission', label: 'New admission', icon: 'plus', roles: [SA, AD] },
    ],
  },
  {
    group: 'Finance',
    items: [
      { to: '/fees', label: 'Fees', icon: 'card', roles: [SA, RM, AD] },
      { to: '/admission-fees', label: 'Admission fees', icon: 'card', roles: [SA, RM, AD] },
      { to: '/expenses', label: 'Expenses', icon: 'exp', roles: [SA, RM, AD] },
      { to: '/income', label: 'Income sheet', icon: 'inc', roles: [SA] },
      { to: '/expense-sheet', label: 'Expense sheet', icon: 'exp', roles: [SA] },
    ],
  },
  {
    group: 'Students',
    items: [
      { to: '/students', label: 'Students', icon: 'cap', roles: [SA, RM, AD, HR, IN] },
      { to: '/student-attendance', label: 'Student attendance', icon: 'cal', roles: [SA, RM, AD, IN] },
      { to: '/progress', label: 'Progress reports', icon: 'chart', roles: [SA, RM, AD, IN] },
      { to: '/course-plan', label: 'Course plan', icon: 'plan', roles: [SA, RM, IN] },
    ],
  },
  {
    group: 'Staff',
    items: [
      { to: '/staff-attendance', label: 'Staff attendance', icon: 'users', roles: [SA, RM, HR] },
      { to: '/salaries', label: 'Salaries', icon: 'money', roles: [SA, HR] },
    ],
  },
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

export const monthLong = (ym) => {
  if (!ym) return '';
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};

export const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

export const fmtDate = (ymd) => (ymd ? new Date(`${ymd}T00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

/** Last 12 months, newest first, as [YYYY-MM, label]. */
export const recentMonths = (n = 12) => {
  const now = todayPk().slice(0, 7);
  return Array.from({ length: n }, (_, i) => {
    const m = addMonths(now, -i);
    return [m, monthLong(m)];
  });
};

export const STUDENT_STATUS = { admission_pending: 'Admission pending', active: 'Active', left: 'Left' };
