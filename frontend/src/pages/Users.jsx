import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ROLE_LABELS, STAFF_ROLES, fmtDateTime, nm, todayPk } from '../constants.js';
import { Empty, ErrorNote, Field, Loading, Modal, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';

const blank = { name: '', phone: '', email: '', designation: '', role: 'instructor', campus: '', salary: '', joinedOn: todayPk() };

function UserForm({ initial, campuses, onSaved, onCancel, isEdit }) {
  const [f, setF] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { name: f.name, phone: f.phone, designation: f.designation, role: f.role, campus: f.campus, salary: Number(f.salary || 0), ...(f.joinedOn ? { joinedOn: f.joinedOn } : {}) };
      const r = isEdit ? await api(`/api/users/${f.id}`, { method: 'PATCH', body }) : await api('/api/users', { method: 'POST', body: { ...body, email: f.email } });
      onSaved(r);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <ErrorNote error={error} />
      <div className="form">
        <Field label="Full name" id="u1">
          <input id="u1" required value={f.name} onChange={set('name')} placeholder="e.g. Ali Hassan" />
        </Field>
        <Field label="Phone" id="u2">
          <input id="u2" type="tel" required value={f.phone} onChange={set('phone')} placeholder="0300-1234567" />
        </Field>
        <Field label="Email (login)" id="u3" hint={isEdit ? 'Email cannot be changed.' : 'The password is sent here.'}>
          <input id="u3" type="email" required disabled={isEdit} value={f.email} onChange={set('email')} placeholder="name@example.com" />
        </Field>
        <Field label="Role" id="u4">
          <select id="u4" value={f.role} onChange={set('role')}>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Designation" id="u5" hint="Optional. Shown on salary slips.">
          <input id="u5" value={f.designation} onChange={set('designation')} placeholder="e.g. Senior Instructor" />
        </Field>
        <Field label="Campus" id="u6">
          <select id="u6" required value={f.campus} onChange={set('campus')}>
            <option value="">Choose campus</option>
            {campuses.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Monthly salary (PKR)" id="u7" hint="Salary is worked out per hour from attendance.">
          <input id="u7" type="number" min="0" step="500" value={f.salary} onChange={set('salary')} placeholder="e.g. 60000" />
        </Field>
        <Field label="Joining date" id="u8" hint="Days before this are not counted in attendance or salary.">
          <input id="u8" type="date" value={f.joinedOn || ''} onChange={set('joinedOn')} />
        </Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Add user and email password'}
        </button>
        <button className="btn g" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function Users({ campuses }) {
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const [campus, setCampus] = useState('ALL');
  const [role, setRole] = useState('all');
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null); // null | 'new' | user
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api(`/api/users?campus=${campus}&role=${role}`), [campus, role]);
  const cname = (code) => campuses.find((c) => c.code === code)?.name || '—';

  const list = (data?.users || []).filter((u) => !q || `${u.name} ${u.email} ${u.phone}`.toLowerCase().includes(q.toLowerCase()));

  const resend = async (u) => {
    try {
      const r = await api(`/api/users/${u.id}/reset-password`, { method: 'POST' });
      toast(r.message);
    } catch (e) {
      toast(e.message, 'no');
    }
  };
  const toggle = async (u) => {
    try {
      await api(`/api/users/${u.id}`, { method: 'PATCH', body: { isActive: !u.isActive } });
      toast(u.isActive ? `${u.name} can no longer log in` : `${u.name} is active again`);
      reload();
    } catch (e) {
      toast(e.message, 'no');
    }
  };

  return (
    <>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="fc">
            <select id="fc" value={campus} onChange={(e) => setCampus(e.target.value)}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Role" id="fr">
          <select id="fr" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="all">All roles</option>
            {['super_admin', ...STAFF_ROLES].map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Search" id="fq">
          <input id="fq" type="search" placeholder="Name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        </Field>
        {isSA && (
          <button className="btn" type="button" onClick={() => setForm('new')}>
            + Add user
          </button>
        )}
      </div>

      <Panel title="Users" sub={isSA ? 'Staff of every campus. Students are added from the admission form (Phase 2).' : 'Staff of your campus.'}>
        <ErrorNote error={error} />
        {loading ? (
          <Loading />
        ) : list.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Campus</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th className="c">Machine ID</th>
                  {isSA && <th className="n">Salary</th>}
                  <th className="c">Status</th>
                  {isSA && <th className="c">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {list.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <b>{u.name}</b>
                      <span className="sub">{u.designation || ROLE_LABELS[u.role]}</span>
                    </td>
                    <td>{ROLE_LABELS[u.role]}</td>
                    <td>{u.campus ? cname(u.campus) : 'All'}</td>
                    <td className="nw">{u.phone || '—'}</td>
                    <td className="nw">{u.email}</td>
                    <td className="c">{u.machineId || '—'}</td>
                    {isSA && <td className="n">{u.salary ? nm(u.salary) : '—'}</td>}
                    <td className="c">
                      <Pill>{!u.isActive ? 'Inactive' : u.mustChangePassword ? 'Must change password' : 'Active'}</Pill>
                      <span className="sub">{u.lastLoginAt ? `Last login ${fmtDateTime(u.lastLoginAt)}` : 'Never logged in'}</span>
                    </td>
                    {isSA && (
                      <td className="c">
                        {u.role !== 'super_admin' && (
                          <div className="acts">
                            <button className="btn s g" type="button" onClick={() => setForm(u)}>
                              Edit
                            </button>
                            <button className="btn s g" type="button" onClick={() => resend(u)}>
                              New password
                            </button>
                            <button className="btn s g" type="button" onClick={() => toggle(u)}>
                              {u.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No users match these filters." />
        )}
      </Panel>
      <p className="small foot-note">The machine ID is what the person types on the campus attendance machine (staff IDs start from 9001 at each campus).</p>

      {form && (
        <Modal title={form === 'new' ? 'Add user' : `Edit ${form.name}`} sub={form === 'new' ? 'A random password is made and emailed to them. They must change it at first login.' : ''} onClose={() => setForm(null)}>
          <UserForm
            campuses={campuses}
            isEdit={form !== 'new'}
            initial={form === 'new' ? blank : { ...form, salary: form.salary || '' }}
            onCancel={() => setForm(null)}
            onSaved={(r) => {
              setForm(null);
              toast(form === 'new' ? (r.emailed ? `User added. Password emailed to ${r.user.email}` : 'User added, but the email could not be sent. Use "New password" to try again.') : 'Changes saved', r.emailed === false ? 'no' : 'ok');
              reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
