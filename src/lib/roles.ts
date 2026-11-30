/**
 * Roles, sidebar items and page permissions — the single source of truth.
 * The sidebar, page guards and API guards all read from here.
 */

export const ROLES = [
  "super_admin",
  "campus_manager",
  "admin",
  "accountant",
  "instructor",
  "student",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super Admin",
  campus_manager: "Campus Manager",
  admin: "Admin",
  accountant: "Accountant",
  instructor: "Instructor",
  student: "Student",
};

/** Every page in the app. Keys are used in permission checks. */
export const PAGES = {
  dashboard: { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
  enquiries: { href: "/enquiries", label: "Enquiries", icon: "PhoneCall" },
  registration: { href: "/registration", label: "New Registration", icon: "UserPlus" },
  students: { href: "/students", label: "Students", icon: "GraduationCap" },
  attendance: { href: "/attendance", label: "Attendance", icon: "CalendarCheck" },
  fees: { href: "/fees", label: "Fees", icon: "Wallet" },
  books: { href: "/books", label: "Cash & Bank Book", icon: "BookOpen" },
  expenses: { href: "/expenses", label: "Expenses", icon: "Receipt" },
  staff: { href: "/staff", label: "Staff & Salary", icon: "Users" },
  reports: { href: "/reports", label: "Reports", icon: "FileBarChart" },
  marks: { href: "/marks", label: "Marks & Reports", icon: "ClipboardList" },
  myClasses: { href: "/my-classes", label: "My Classes", icon: "CalendarCheck" },
  tasks: { href: "/tasks", label: "Tasks", icon: "ListTodo" },
  dailyReport: { href: "/daily-report", label: "Daily Report", icon: "NotebookPen" },
  approvals: { href: "/approvals", label: "Approvals", icon: "BadgeCheck" },
  audit: { href: "/audit", label: "Audit Log", icon: "History" },
  settings: { href: "/settings", label: "Settings", icon: "Settings" },
  myAttendance: { href: "/my-attendance", label: "My Attendance", icon: "CalendarCheck" },
  myResults: { href: "/my-results", label: "My Results", icon: "Award" },
  myFees: { href: "/my-fees", label: "My Fees", icon: "Wallet" },
} as const;

export type PageKey = keyof typeof PAGES;

type NavItem = { page: PageKey; label?: string; viewOnly?: boolean };

/** Sidebar per role, in order. After login a role lands on its first item. */
export const NAV: Record<Role, NavItem[]> = {
  super_admin: [
    { page: "dashboard" },
    { page: "enquiries" },
    { page: "students" },
    { page: "attendance" },
    { page: "fees" },
    { page: "books" },
    { page: "staff" },
    { page: "reports" },
    { page: "tasks" },
    { page: "approvals" },
    { page: "audit" },
    { page: "settings" },
  ],
  campus_manager: [
    { page: "dashboard" },
    { page: "students", label: "Students", viewOnly: true },
    { page: "attendance", label: "Attendance", viewOnly: true },
    { page: "fees" },
    { page: "books" },
    { page: "tasks", label: "Tasks & Daily Reports" },
  ],
  admin: [
    { page: "dashboard" },
    { page: "enquiries" },
    { page: "registration" },
    { page: "students" },
    { page: "fees" },
    { page: "tasks" },
    { page: "dailyReport" },
  ],
  accountant: [
    { page: "dashboard" },
    { page: "fees" },
    { page: "books" },
    { page: "expenses" },
    { page: "staff" },
    { page: "tasks" },
  ],
  instructor: [
    { page: "myClasses" },
    { page: "marks" },
    { page: "students", label: "Students", viewOnly: true },
    { page: "tasks" },
  ],
  student: [{ page: "myAttendance" }, { page: "myResults" }, { page: "myFees" }],
};

/**
 * Extra pages a role may open that are not in its sidebar
 * (e.g. Super Admin can do everything except the student portal).
 */
const EXTRA_ACCESS: Partial<Record<Role, PageKey[]>> = {
  super_admin: ["registration", "expenses", "marks", "dailyReport"],
  campus_manager: ["expenses", "dailyReport"],
};

export function canOpenPage(role: Role, page: PageKey): boolean {
  return NAV[role].some((n) => n.page === page) || (EXTRA_ACCESS[role]?.includes(page) ?? false);
}

/** True when the role may only view (not change) this page. */
export function isViewOnly(role: Role, page: PageKey): boolean {
  return NAV[role].find((n) => n.page === page)?.viewOnly ?? false;
}

export function homeFor(role: Role): string {
  return PAGES[NAV[role][0].page].href;
}

export function navFor(role: Role) {
  return NAV[role].map((n) => ({
    key: n.page,
    href: PAGES[n.page].href,
    label: n.label ?? PAGES[n.page].label,
    icon: PAGES[n.page].icon,
  }));
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
