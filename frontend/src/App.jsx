import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api.js';
import { AuthProvider, useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import { Loading, Panel, ToastProvider } from './components/ui.jsx';
import { MENU } from './constants.js';
import Audit from './pages/Audit.jsx';
import { ChangePasswordForm, FirstPassword, ForgotPassword, Login } from './pages/AuthPages.jsx';
import Courses from './pages/Courses.jsx';
import Admission from './pages/Admission.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Fees from './pages/Fees.jsx';
import MyFees from './pages/MyFees.jsx';
import LeadDetail from './pages/LeadDetail.jsx';
import Leads from './pages/Leads.jsx';
import StudentDetail from './pages/StudentDetail.jsx';
import Students from './pages/Students.jsx';
import Machines from './pages/Machines.jsx';
import Settings from './pages/Settings.jsx';
import Users from './pages/Users.jsx';
import EodList, { EodDetail, MyEod } from './pages/Eod.jsx';
import Statement, { Expenses } from './pages/Finance.jsx';
import Progress, { CoursePlan, MyProgress } from './pages/Progress.jsx';
import Salaries, { MyAttendance, MySlips } from './pages/Salaries.jsx';
import StaffAttendance, { StaffAttendanceDetail } from './pages/StaffAttendance.jsx';
import StudentAttendance, { StudentAttendanceDetail } from './pages/StudentAttendance.jsx';

const allowed = (role, path) => MENU.flatMap((g) => g.items).some((i) => i.to === path && i.roles.includes(role));

function Guard({ path, children }) {
  const { user } = useAuth();
  return allowed(user.role, path) ? children : <Navigate to="/" replace />;
}

function Signed() {
  const { user } = useAuth();
  const loc = useLocation();
  const [campuses, setCampuses] = useState([]);
  useEffect(() => {
    if (!user.mustChangePassword)
      api('/api/settings/campuses')
        .then((r) => setCampuses(r.campuses))
        .catch(() => {});
  }, [user.mustChangePassword]);

  if (user.mustChangePassword) {
    return (
      <Routes>
        <Route path="*" element={<FirstPassword />} />
      </Routes>
    );
  }
  const p = { campuses };
  return (
    <Routes>
      <Route element={<Layout {...p} />}>
        <Route index element={user.role === 'student' ? <StudentDetail {...p} self /> : <Dashboard {...p} />} />
        <Route path="/leads" element={<Guard path="/leads"><Leads {...p} /></Guard>} />
        <Route path="/leads/:id" element={<Guard path="/leads"><LeadDetail {...p} /></Guard>} />
        <Route path="/admission" element={<Guard path="/admission"><Admission {...p} key={loc.key} /></Guard>} />
        <Route path="/fees" element={<Guard path="/fees"><Fees {...p} key="m" type="monthly" /></Guard>} />
        <Route path="/admission-fees" element={<Guard path="/admission-fees"><Fees {...p} key="a" type="admission" /></Guard>} />
        <Route path="/my-fees" element={<Guard path="/my-fees"><MyFees {...p} /></Guard>} />
        <Route path="/students" element={<Guard path="/students"><Students {...p} /></Guard>} />
        <Route path="/students/:id" element={<Guard path="/students"><StudentDetail {...p} /></Guard>} />
        <Route path="/student-attendance" element={<Guard path="/student-attendance"><StudentAttendance {...p} /></Guard>} />
        <Route path="/student-attendance/:id" element={<Guard path="/student-attendance"><StudentAttendanceDetail key={loc.pathname} /></Guard>} />
        <Route path="/progress" element={<Guard path="/progress"><Progress {...p} /></Guard>} />
        <Route path="/course-plan" element={<Guard path="/course-plan"><CoursePlan {...p} /></Guard>} />
        <Route path="/staff-attendance" element={<Guard path="/staff-attendance"><StaffAttendance {...p} /></Guard>} />
        <Route path="/staff-attendance/:id" element={<Guard path="/staff-attendance"><StaffAttendanceDetail key={loc.pathname} /></Guard>} />
        <Route path="/salaries" element={<Guard path="/salaries"><Salaries {...p} /></Guard>} />
        <Route path="/my-attendance" element={<Guard path="/my-attendance"><MyAttendance /></Guard>} />
        <Route path="/my-progress" element={<Guard path="/my-progress"><MyProgress /></Guard>} />
        <Route path="/my-slips" element={<Guard path="/my-slips"><MySlips {...p} /></Guard>} />
        <Route path="/eod" element={<Guard path="/eod"><EodList {...p} /></Guard>} />
        <Route path="/eod/:userId/:date" element={<EodDetail key={loc.pathname} />} />
        <Route path="/my-eod" element={<Guard path="/my-eod"><MyEod /></Guard>} />
        <Route path="/expenses" element={<Guard path="/expenses"><Expenses {...p} /></Guard>} />
        <Route path="/income" element={<Guard path="/income"><Statement {...p} key="i" kind="income" /></Guard>} />
        <Route path="/expense-sheet" element={<Guard path="/expense-sheet"><Statement {...p} key="e" kind="expense" /></Guard>} />
        <Route path="/courses" element={<Guard path="/courses"><Courses {...p} /></Guard>} />
        <Route path="/machines" element={<Guard path="/machines"><Machines {...p} /></Guard>} />
        <Route path="/users" element={<Guard path="/users"><Users {...p} /></Guard>} />
        <Route path="/settings" element={<Guard path="/settings"><Settings {...p} /></Guard>} />
        <Route path="/audit" element={<Guard path="/audit"><Audit {...p} /></Guard>} />
        <Route
          path="/change-password"
          element={
            <Panel title="Change password" sub="After changing it, other devices where you are logged in are logged out.">
              <div style={{ maxWidth: 420 }}>
                <ChangePasswordForm />
              </div>
            </Panel>
          }
        />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

function Root() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user)
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  return <Signed />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Root />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
