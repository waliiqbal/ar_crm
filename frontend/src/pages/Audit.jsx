import { api } from '../api.js';
import { fmtDateTime } from '../constants.js';
import { Empty, ErrorNote, Loading, Panel, useLoad } from '../components/ui.jsx';

const LABELS = {
  'user.create': 'Added a user',
  'user.update': 'Changed a user',
  'user.reset_password': 'Sent a new password',
  'auth.change_password': 'Changed own password',
  'auth.reset_password': 'Reset password with email code',
  'settings.update': 'Changed the rules',
  'course.create': 'Added a course',
  'course.update': 'Changed a course',
  'device.create': 'Added a machine',
  'device.update': 'Changed a machine',
  'device.rotate_token': 'Made a new machine key',
  'device.import': 'Uploaded a machine file',
};

const summary = (l) => {
  const d = l.details || {};
  if (d.name) return d.name;
  if (d.email) return d.email;
  if (d.file) return `${d.file}: ${d.saved} new scans`;
  return '';
};

export default function Audit({ campuses }) {
  const { data, error, loading } = useLoad(() => api('/api/audit?limit=200'), []);
  const cname = (code) => campuses.find((c) => c.code === code)?.name || '—';
  return (
    <Panel title="Activity log" sub="Who changed what, newest first. Nobody can edit or delete this list.">
      <ErrorNote error={error} />
      {loading ? (
        <Loading />
      ) : data.logs.length ? (
        <div className="scroll">
          <table className="tbl">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>What</th>
                <th>Details</th>
                <th>Campus</th>
              </tr>
            </thead>
            <tbody>
              {data.logs.map((l) => (
                <tr key={l.id}>
                  <td className="nw">{fmtDateTime(l.at)}</td>
                  <td>{l.actor}</td>
                  <td>{LABELS[l.action] || l.action}</td>
                  <td className="brk">{summary(l)}</td>
                  <td>{l.campus ? cname(l.campus) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="Nothing recorded yet." />
      )}
    </Panel>
  );
}
