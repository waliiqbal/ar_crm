import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { monthLabel, nm, t12 } from '../constants.js';
import { Empty, ErrorNote, Field, Loading, Modal, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';

const blank = (campuses) => ({
  name: '',
  shortName: '',
  monthlyFee: '',
  registrationFee: '',
  durationMonths: '',
  classStart: '09:00',
  classEnd: '13:00',
  days: 'Mon–Sat',
  campuses: campuses.map((c) => ({ campus: c.code, on: false, batches: [] })),
  isActive: true,
});

function toForm(course, campuses) {
  return {
    ...course,
    campuses: campuses.map((c) => {
      const run = course.campuses.find((x) => x.campus === c.code);
      return { campus: c.code, on: Boolean(run), batches: run ? run.batches.map((b) => b.startMonth) : [] };
    }),
  };
}

function CourseForm({ initial, campuses, isEdit, onSaved, onCancel, lockedCampus }) {
  const [f, setF] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setRun = (code, patch) => setF({ ...f, campuses: f.campuses.map((r) => (r.campus === code ? { ...r, ...patch } : r)) });
  const cname = (code) => campuses.find((c) => c.code === code)?.name || code;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = {
        name: f.name,
        shortName: f.shortName,
        monthlyFee: Number(f.monthlyFee),
        registrationFee: Number(f.registrationFee || 0),
        durationMonths: Number(f.durationMonths),
        classStart: f.classStart,
        classEnd: f.classEnd,
        days: f.days,
        campuses: f.campuses.filter((r) => r.on).map((r) => ({ campus: r.campus, batches: r.batches.filter(Boolean).map((m) => ({ startMonth: m })) })),
        isActive: f.isActive,
      };
      const r = isEdit ? await api(`/api/courses/${f.id}`, { method: 'PUT', body }) : await api('/api/courses', { method: 'POST', body });
      onSaved(r.course);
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
        <Field label="Course name" id="c1" wide>
          <input id="c1" required value={f.name} onChange={set('name')} placeholder="e.g. B1.1 Aircraft Maintenance (Mechanical)" />
        </Field>
        <Field label="Short name" id="c2" hint="Shown in tight places.">
          <input id="c2" value={f.shortName} onChange={set('shortName')} placeholder="e.g. B1.1" />
        </Field>
        <Field label="Monthly fee (PKR)" id="c3">
          <input id="c3" type="number" min="0" step="500" required value={f.monthlyFee} onChange={set('monthlyFee')} />
        </Field>
        <Field label="Registration fee (PKR)" id="c4" hint="One time, added to the first month.">
          <input id="c4" type="number" min="0" step="500" value={f.registrationFee} onChange={set('registrationFee')} />
        </Field>
        <Field label="Duration (months)" id="c5">
          <input id="c5" type="number" min="1" max="60" required value={f.durationMonths} onChange={set('durationMonths')} />
        </Field>
        <Field label="Class starts" id="c6">
          <input id="c6" type="time" required value={f.classStart} onChange={set('classStart')} />
        </Field>
        <Field label="Class ends" id="c7">
          <input id="c7" type="time" required value={f.classEnd} onChange={set('classEnd')} />
        </Field>
        <Field label="Class days" id="c8">
          <input id="c8" required value={f.days} onChange={set('days')} placeholder="e.g. Mon, Wed, Fri" />
        </Field>
        {isEdit && (
          <Field label="Status" id="c9">
            <select id="c9" value={f.isActive ? '1' : '0'} onChange={(e) => setF({ ...f, isActive: e.target.value === '1' })}>
              <option value="1">Active</option>
              <option value="0">Not offered any more</option>
            </select>
          </Field>
        )}
      </div>

      <span className="lbl" style={{ marginTop: 18 }}>
        Campuses and batch start months
      </span>
      <p className="small" style={{ margin: '0 0 10px' }}>
        All students of one campus batch start together. Add a start month for each batch.
      </p>
      <div className="runs">
        {f.campuses
          .filter((r) => !lockedCampus || r.campus === lockedCampus)
          .map((r) => (
            <div key={r.campus} className={`run${r.on ? ' on' : ''}`}>
              <label className="chk">
                <input type="checkbox" checked={r.on} onChange={(e) => setRun(r.campus, { on: e.target.checked })} /> <b>{cname(r.campus)}</b>
              </label>
              {r.on && (
                <div className="batches">
                  {r.batches.map((m, i) => (
                    <span key={i} className="batch">
                      <input type="month" aria-label={`${cname(r.campus)} batch ${i + 1} start month`} value={m} onChange={(e) => setRun(r.campus, { batches: r.batches.map((x, k) => (k === i ? e.target.value : x)) })} />
                      <button type="button" className="x" aria-label="Remove batch" onClick={() => setRun(r.campus, { batches: r.batches.filter((_, k) => k !== i) })}>
                        ×
                      </button>
                    </span>
                  ))}
                  <button type="button" className="btn s g" onClick={() => setRun(r.campus, { batches: [...r.batches, ''] })}>
                    + Add batch
                  </button>
                </div>
              )}
            </div>
          ))}
      </div>
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEdit ? 'Save course' : 'Add course'}
        </button>
        <button className="btn g" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function Courses({ campuses }) {
  const { user } = useAuth();
  const canEdit = ['super_admin', 'admin'].includes(user.role);
  const lockedCampus = user.role === 'admin' ? user.campus : null;
  const [form, setForm] = useState(null);
  const [q, setQ] = useState('');
  const [show, setShow] = useState('active');
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api('/api/courses'), []);
  const cname = (code) => campuses.find((c) => c.code === code)?.name || code;
  const list = (data?.courses || []).filter((c) => (show === 'all' || c.isActive) && (!q || `${c.name} ${c.shortName}`.toLowerCase().includes(q.toLowerCase())));

  return (
    <>
      <div className="filters">
        <Field label="Course name" id="cq">
          <input id="cq" type="search" placeholder="Search course" value={q} onChange={(e) => setQ(e.target.value)} />
        </Field>
        <Field label="Show" id="cs">
          <select id="cs" value={show} onChange={(e) => setShow(e.target.value)}>
            <option value="active">Active courses</option>
            <option value="all">All courses</option>
          </select>
        </Field>
        {canEdit && (
          <button className="btn" type="button" onClick={() => setForm('new')}>
            + Add course
          </button>
        )}
      </div>
      <Panel title="Courses" sub="Fee is charged only for the months a course runs. Registration fee is added to its first month.">
        <ErrorNote error={error} />
        {loading ? (
          <Loading />
        ) : list.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Course</th>
                  <th className="n">Monthly fee</th>
                  <th className="n">Registration</th>
                  <th className="c">Duration</th>
                  <th>Timing</th>
                  <th>Batches</th>
                  <th className="c">Status</th>
                  {canEdit && <th />}
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <b>{c.name}</b>
                      {c.shortName && <span className="sub">{c.shortName}</span>}
                    </td>
                    <td className="n">{nm(c.monthlyFee)}</td>
                    <td className="n">{nm(c.registrationFee)}</td>
                    <td className="c">{c.durationMonths} mo</td>
                    <td className="nw">
                      {t12(c.classStart)} – {t12(c.classEnd)}
                      <span className="sub">{c.days}</span>
                    </td>
                    <td>
                      {c.campuses.map((r) => (
                        <span key={r.campus} className="sub runl">
                          <b>{cname(r.campus)}:</b> {r.batches.length ? r.batches.map((b) => monthLabel(b.startMonth)).join(', ') : 'no batch yet'}
                        </span>
                      ))}
                    </td>
                    <td className="c">
                      <Pill>{c.isActive ? 'Active' : 'Inactive'}</Pill>
                    </td>
                    {canEdit && (
                      <td className="c">
                        <button className="btn s g" type="button" onClick={() => setForm(c)}>
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={data?.courses?.length ? 'No courses match.' : 'No courses yet.'}>{canEdit && !data?.courses?.length ? 'Use "+ Add course" to add the first one.' : null}</Empty>
        )}
      </Panel>
      {form && (
        <Modal title={form === 'new' ? 'Add course' : `Edit ${form.name}`} sub={lockedCampus ? `You can set batches for ${cname(lockedCampus)} only.` : ''} onClose={() => setForm(null)}>
          <CourseForm
            campuses={campuses}
            lockedCampus={lockedCampus}
            isEdit={form !== 'new'}
            initial={form === 'new' ? { ...blank(campuses), campuses: blank(campuses).campuses.map((r) => ({ ...r, on: r.campus === lockedCampus })) } : toForm(form, campuses)}
            onCancel={() => setForm(null)}
            onSaved={() => {
              setForm(null);
              toast(form === 'new' ? 'Course added' : 'Course saved');
              reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
