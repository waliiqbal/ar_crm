import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ROLE_LABELS, fmtDateTime, nm, todayPk } from '../constants.js';
import { Panel, useLoad } from '../components/ui.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const staff = user.role !== 'student';
  const canScans = ['super_admin', 'regional_manager', 'admin', 'hr'].includes(user.role);
  const canLeads = ['super_admin', 'regional_manager', 'admin'].includes(user.role);
  const { data } = useLoad(async () => {
    if (!staff) return null;
    const fin = ['super_admin', 'regional_manager', 'admin'].includes(user.role);
    const [c, d, s, l, st, fee] = await Promise.all([
      api('/api/courses'),
      canScans ? api('/api/devices') : Promise.resolve({ devices: [] }),
      canScans ? api(`/api/scans?date=${todayPk()}&limit=1000`) : Promise.resolve({ scans: [] }),
      canLeads ? api('/api/leads?due=today&month=all&per=100') : Promise.resolve(null),
      api('/api/students?per=1'),
      fin ? api('/api/vouchers?per=1') : Promise.resolve(null),
    ]);
    return { courses: c.courses, devices: d.devices, scans: s.scans, due: l, students: st, fee };
  }, []);

  return (
    <>
      <div className="note">
        Welcome, <b>{user.name}</b> ({ROLE_LABELS[user.role]}). Phase 3 adds fee vouchers and Mark Paid. Attendance reports, salaries and EOD come in the next phases.
      </div>
      {staff && data?.students?.pendingDiscounts > 0 && user.role === 'super_admin' && (
        <div className="note warn row">
          <span>
            <b>{data.students.pendingDiscounts}</b> student discount{data.students.pendingDiscounts > 1 ? 's wait' : ' waits'} for your approval.
          </span>
          <Link className="btn s" to="/students">
            Open students
          </Link>
        </div>
      )}
      {staff && (
        <div className="cards">
          <div className="kpi">
            <span>Students</span>
            <b>{data ? data.students.total : '–'}</b>
            <Link to="/students" className="small">
              Open students
            </Link>
          </div>
          {data?.fee && (
            <div className="kpi">
              <span>Fees this month</span>
              <b style={{ color: 'var(--ok)' }}>{nm(data.fee.cards.collected)}</b>
              <Link to="/fees" className="small">
                {nm(data.fee.cards.toCollect)} still to collect
              </Link>
            </div>
          )}
          {canLeads && (
            <div className="kpi">
              <span>Calls due today</span>
              <b style={{ color: data?.due?.total ? 'var(--wa)' : undefined }}>{data ? data.due.total : '–'}</b>
              <Link to="/leads" className="small">
                Open leads
              </Link>
            </div>
          )}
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
          {['admin', 'super_admin'].includes(user.role) && <li>Add leads and their follow-ups, and fill the admission form for new students. Each student gets a roll no. and a portal login by email.</li>}
          <li>Change your password from the menu under your name at the top right.</li>
        </ul>
      </Panel>
    </>
  );
}
