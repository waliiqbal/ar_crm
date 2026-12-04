import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ROLE_LABELS, fmtDateTime, todayPk } from '../constants.js';
import { Panel, useLoad } from '../components/ui.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const staff = user.role !== 'student';
  const canScans = ['super_admin', 'regional_manager', 'admin', 'hr'].includes(user.role);
  const { data } = useLoad(async () => {
    if (!staff) return null;
    const [c, d, s] = await Promise.all([
      api('/api/courses'),
      canScans ? api('/api/devices') : Promise.resolve({ devices: [] }),
      canScans ? api(`/api/scans?date=${todayPk()}&limit=1000`) : Promise.resolve({ scans: [] }),
    ]);
    return { courses: c.courses, devices: d.devices, scans: s.scans };
  }, []);

  return (
    <>
      <div className="note">
        Welcome, <b>{user.name}</b> ({ROLE_LABELS[user.role]}). This is Phase 1: logins, users, settings, courses and attendance machines. Leads, admissions, fees, attendance reports and salaries come in the next phases.
      </div>
      {staff && (
        <div className="cards">
          <div className="kpi">
            <span>Active courses</span>
            <b>{data ? data.courses.filter((c) => c.isActive).length : '–'}</b>
            <Link to="/courses" className="small">
              Open courses
            </Link>
          </div>
          {canScans && (
            <>
              <div className="kpi">
                <span>Attendance machines</span>
                <b>{data ? data.devices.length : '–'}</b>
                <span className="small">{data ? `${data.devices.filter((d) => d.lastSeenAt).length} connected at least once` : ''}</span>
              </div>
              <div className="kpi">
                <span>Card scans today</span>
                <b>{data ? data.scans.length : '–'}</b>
                <span className="small">{data ? `${data.scans.filter((s) => !s.user).length} with an unknown ID` : ''}</span>
              </div>
              <div className="kpi">
                <span>Last scan</span>
                <b className="kpi-sm">{data && data.scans[0] ? fmtDateTime(data.scans[0].at) : '—'}</b>
                <Link to="/machines" className="small">
                  Open machines
                </Link>
              </div>
            </>
          )}
        </div>
      )}
      <Panel title="What you can do now">
        <ul className="plain">
          {user.role === 'super_admin' && <li>Add staff in Users. Each person gets a random password by email.</li>}
          {user.role === 'super_admin' && <li>Set office timing, grace time, paid leave, discount limit, fee due day and admission fee in Settings.</li>}
          {['super_admin', 'admin'].includes(user.role) && <li>Add courses with their monthly fee, registration fee, duration, timing and campus batches.</li>}
          {user.role === 'super_admin' && <li>Register each campus attendance machine and see card scans arrive.</li>}
          {['admin', 'hr'].includes(user.role) && <li>Upload a file exported from the attendance machine if it cannot send scans by itself.</li>}
          <li>Change your password from the menu under your name at the top right.</li>
        </ul>
      </Panel>
    </>
  );
}
