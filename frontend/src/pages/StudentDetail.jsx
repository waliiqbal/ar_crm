import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { STUDENT_STATUS, addMonths, fmtDate, monthLabel, monthLong, nm, t12, todayPk } from '../constants.js';
import { Avatar, Empty, ErrorNote, Field, Loading, Modal, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';
import { DOC_LABELS } from './Admission.jsx';
import { VoucherList } from '../components/Voucher.jsx';
import { PctBar } from '../components/Att.jsx';

/** This month's attendance in short, with a link to the daily detail. */
function AttendanceSummary({ self, id }) {
  const { user } = useAuth();
  const { data } = useLoad(() => api(self ? '/api/attendance/me' : `/api/attendance/students/${id}`), [self, id]);
  if (!data) return null;
  const s = data.summary;
  const link = self ? '/my-attendance' : ['super_admin', 'regional_manager', 'admin', 'instructor'].includes(user.role) ? `/student-attendance/${id}` : null;
  return (
    <Panel title={`Attendance · ${monthLong(s.month)}`} sub="From card scans on the machine" actions={link && <Link className="btn s g" to={link}>Daily detail</Link>}>
      <div className="row" style={{ gap: 24 }}>
        <span>Present <b>{s.present}</b></span>
        <span>Late <b style={{ color: 'var(--wa)' }}>{s.late}</b></span>
        <span>Absent <b style={{ color: 'var(--no)' }}>{s.absent}</b></span>
        <div style={{ minWidth: 200 }}><PctBar pc={s.percent} /></div>
      </div>
    </Panel>
  );
}

/** Joins months in a row that cost the same (no registration) into one line. */
function groupPlan(plan) {
  const out = [];
  for (const r of plan) {
    const last = out[out.length - 1];
    if (last && !r.registration && !last.registration && last.total === r.total && last.courses.join() === r.courses.join() && addMonths(last.to, 1) === r.month) {
      last.to = r.month;
      last.count += 1;
    } else out.push({ ...r, from: r.month, to: r.month, count: 1 });
  }
  return out;
}

function EditForm({ s, isSA, onSaved, onCancel }) {
  const [f, setF] = useState({
    name: s.name,
    fatherName: s.fatherName,
    dob: s.dob,
    cnic: s.cnic,
    phone: s.phone,
    address: s.address,
    city: s.city,
    guardian: { ...s.guardian },
    emergencyPhone: s.emergencyPhone,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setG = (k) => (e) => setF({ ...f, guardian: { ...f.guardian, [k]: e.target.value } });
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { ...f };
      if (!isSA) for (const k of ['name', 'fatherName', 'dob', 'cnic']) delete body[k];
      const r = await api(`/api/students/${s.id}`, { method: 'PATCH', body });
      onSaved(r.student);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <ErrorNote error={error} />
      {!isSA && <div className="note" style={{ marginBottom: 12 }}>Name, father's name, CNIC and date of birth can only be changed by Super Admin.</div>}
      <div className="form">
        <Field label="Student name" id="e1">
          <input id="e1" required disabled={!isSA} value={f.name} onChange={set('name')} />
        </Field>
        <Field label="Father's name" id="e2">
          <input id="e2" required disabled={!isSA} value={f.fatherName} onChange={set('fatherName')} />
        </Field>
        <Field label="Date of birth" id="e3">
          <input id="e3" type="date" disabled={!isSA} value={f.dob} onChange={set('dob')} />
        </Field>
        <Field label="CNIC / B-Form" id="e4">
          <input id="e4" disabled={!isSA} value={f.cnic} onChange={set('cnic')} />
        </Field>
        <Field label="Phone" id="e5">
          <input id="e5" required value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label="City" id="e6">
          <input id="e6" value={f.city} onChange={set('city')} />
        </Field>
        <Field label="Address" id="e7" wide>
          <input id="e7" value={f.address} onChange={set('address')} />
        </Field>
        <Field label="Guardian name" id="e8">
          <input id="e8" value={f.guardian.name} onChange={setG('name')} />
        </Field>
        <Field label="Relationship" id="e9">
          <input id="e9" value={f.guardian.relation} onChange={setG('relation')} />
        </Field>
        <Field label="Guardian phone" id="e10">
          <input id="e10" value={f.guardian.phone} onChange={setG('phone')} />
        </Field>
        <Field label="Emergency contact" id="e11">
          <input id="e11" value={f.emergencyPhone} onChange={set('emergencyPhone')} />
        </Field>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button className="btn g" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function AddCourse({ s, onSaved }) {
  const { data } = useLoad(() => api(`/api/students/batches?campus=${s.campus}`), [s.campus]);
  const [courseId, setCourseId] = useState('');
  const [month, setMonth] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = (data?.courses || []).filter((c) => !s.courses.some((x) => x.courseId === c.id));
  const chosen = list.find((c) => c.id === courseId);
  if (!data) return null;
  if (!list.length) return <p className="small">No other course has an upcoming batch at this campus.</p>;
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await api(`/api/students/${s.id}/courses`, { method: 'POST', body: { courseId, startMonth: month || chosen.batches[0] } });
      setCourseId('');
      setMonth('');
      onSaved(r.student);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="add-course" onSubmit={submit}>
      <ErrorNote error={error} />
      <div className="row">
        <Field label="Add another course" id="ac1">
          <select id="ac1" required value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">Choose course</option>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {nm(c.monthlyFee)}/month
              </option>
            ))}
          </select>
        </Field>
        {chosen && (
          <Field label="Batch" id="ac2">
            <select id="ac2" value={month || chosen.batches[0]} onChange={(e) => setMonth(e.target.value)}>
              {chosen.batches.map((m) => (
                <option key={m} value={m}>
                  Starting {monthLong(m)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <button className="btn" type="submit" disabled={busy || !courseId} style={{ alignSelf: 'flex-end' }}>
          {busy ? 'Adding…' : 'Add course'}
        </button>
      </div>
      {chosen && <p className="small">Its first month voucher is sent when it is added: {nm(chosen.monthlyFee)} + registration {nm(chosen.registrationFee)}.</p>}
    </form>
  );
}

function Documents({ s, canEdit, onSaved }) {
  const [label, setLabel] = useState(DOC_LABELS[0]);
  const [file, setFile] = useState(null);
  const [kind, setKind] = useState('document');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const up = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('kind', kind);
      fd.append('label', label);
      fd.append('file', file);
      const r = await api(`/api/students/${s.id}/files`, { method: 'POST', form: fd });
      setFile(null);
      e.target.reset();
      toast(kind === 'photo' ? 'Photo saved' : 'Document uploaded');
      onSaved(r.student);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const del = async (d) => {
    try {
      const r = await api(`/api/students/${s.id}/files/${d.id}`, { method: 'DELETE' });
      toast('Document removed');
      onSaved(r.student);
    } catch (err) {
      toast(err.message, 'no');
    }
  };
  return (
    <>
      {s.documents.length ? (
        <ul className="doc-list">
          {s.documents.map((d) => (
            <li key={d.id}>
              <a href={d.url} target="_blank" rel="noreferrer">
                {d.label}
              </a>
              <span className="small">
                {d.fileType === 'application/pdf' ? 'PDF' : 'Image'} · {fmtDate(String(d.uploadedAt).slice(0, 10))}
              </span>
              {canEdit && (
                <button className="btn s g" type="button" onClick={() => del(d)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="small">No documents yet.</p>
      )}
      {canEdit && (
        <form className="up-form" onSubmit={up}>
          <ErrorNote error={error} />
          <div className="row">
            <Field label="Upload" id="dk">
              <select id="dk" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="document">Document</option>
                <option value="photo">Student photo</option>
              </select>
            </Field>
            {kind === 'document' && (
              <Field label="Type" id="dl">
                <select id="dl" value={label} onChange={(e) => setLabel(e.target.value)}>
                  {DOC_LABELS.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="File" id="df">
              <input id="df" type="file" required accept={kind === 'photo' ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,application/pdf'} onChange={(e) => setFile(e.target.files[0] || null)} />
            </Field>
            <button className="btn" type="submit" disabled={busy || !file} style={{ alignSelf: 'flex-end' }}>
              {busy ? 'Uploading…' : 'Upload'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

/** Student page. Staff open it from Students; the student sees their own (self). */
export default function StudentDetail({ campuses, self = false }) {
  const { id } = useParams();
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const canEdit = !self && ['admin', 'super_admin'].includes(user.role);
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api(self ? '/api/students/me' : `/api/students/${id}`), [id, self]);
  const sid = self ? 'me' : id;
  const vouchers = useLoad(() => api(`/api/vouchers/student/${sid}`), [sid]);
  const refresh = () => {
    setOver(null);
    reload();
    vouchers.reload();
  };
  const [over, setOver] = useState(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const s = over && over.id === data.student.id ? over : data.student;
  const updated = (st) => setOver(st);
  const cname = campuses.find((c) => c.code === s.campus)?.name || s.campus;
  const now = todayPk().slice(0, 7);

  const decide = async (approve) => {
    setBusy(true);
    try {
      const r = await api(`/api/students/${s.id}/discount`, { method: 'POST', body: { approve } });
      updated(r.student);
      toast(approve ? 'Discount approved' : 'Discount rejected');
    } catch (e) {
      toast(e.message, 'no');
    } finally {
      setBusy(false);
    }
  };
  const resend = async () => {
    try {
      const r = await api(`/api/students/${s.id}/resend-login`, { method: 'POST' });
      toast(r.message);
    } catch (e) {
      toast(e.message, 'no');
    }
  };

  const g = s.guardian || {};
  const ed = s.education || {};
  return (
    <>
      {!self && (
        <div className="row">
          <Link className="btn g s" to="/students">
            ‹ Back to students
          </Link>
        </div>
      )}
      <section className="panel st-head">
        <Avatar name={s.name} url={s.photoUrl} size={64} />
        <div className="st-id">
          <h2>{s.name}</h2>
          <p className="small">
            Roll no. <b>{s.rollNo}</b> · {cname} campus · admitted {fmtDate(s.admissionDate)} · machine ID {s.machineId}
          </p>
        </div>
        <Pill>{STUDENT_STATUS[s.status]}</Pill>
        {canEdit && (
          <div className="row">
            <button className="btn s g" type="button" onClick={() => setEditing(true)}>
              Edit details
            </button>
            <button className="btn s g" type="button" onClick={resend}>
              Email new portal password
            </button>
          </div>
        )}
      </section>

      {s.discount.status === 'pending' && (
        <div className="note warn row">
          <span>
            Discount of <b>{s.discount.requested}%</b> was asked at admission. It is above the limit and waits for Super Admin. No discount is applied until then.
          </span>
          {isSA && !self && (
            <span className="row">
              <button className="btn s" type="button" disabled={busy} onClick={() => decide(true)}>
                Approve {s.discount.requested}%
              </button>
              <button className="btn s g" type="button" disabled={busy} onClick={() => decide(false)}>
                Reject
              </button>
            </span>
          )}
        </div>
      )}

      <div className="cards">
        <div className="kpi">
          <span>Admission fee</span>
          <b>{nm(s.admissionFee.amount)}</b>
          <span className="small">{s.admissionFee.paid ? <Pill>Paid</Pill> : 'Not paid yet · one time, own voucher'}</span>
        </div>
        <div className="kpi">
          <span>Courses</span>
          <b>{s.courses.length}</b>
          <span className="small">{s.status === 'admission_pending' && s.courses.length ? 'registered when the admission fee is paid' : ''}</span>
        </div>
        <div className="kpi">
          <span>Discount</span>
          <b>{s.discount.status === 'approved' ? `${s.discount.approved}%` : '0%'}</b>
          <span className="small">{s.discount.status === 'pending' ? `${s.discount.requested}% waiting approval` : s.discount.status === 'rejected' ? `${s.discount.requested}% was rejected` : 'on course fees'}</span>
        </div>
        <div className="kpi">
          <span>{s.feePlan[0] ? `First month (${monthLabel(s.feePlan[0].month)})` : 'Monthly fee'}</span>
          <b>{s.feePlan[0] ? nm(s.feePlan[0].total) : '—'}</b>
          <span className="small">{s.feePlan[0] ? 'courses + registration' : 'no course yet'}</span>
        </div>
      </div>

      {s.status === 'active' && <AttendanceSummary self={self} id={id} />}
      <Panel title="Courses" sub="Each course is charged only for its own months">
        {s.courses.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Batch</th>
                  <th>Ends</th>
                  <th>Timing</th>
                  <th className="n">Monthly fee</th>
                  <th className="n">Registration</th>
                  <th className="c">Status</th>
                </tr>
              </thead>
              <tbody>
                {s.courses.map((c) => {
                  const end = addMonths(c.startMonth, c.durationMonths - 1);
                  const st = s.status === 'admission_pending' ? 'Admission pending' : now < c.startMonth ? 'Upcoming' : now > end ? 'Completed' : 'Running';
                  return (
                    <tr key={c.id}>
                      <td>
                        <b>{c.name}</b>
                        <span className="sub">{c.durationMonths} months</span>
                      </td>
                      <td className="nw">{monthLong(c.startMonth)}</td>
                      <td className="nw">{monthLong(end)}</td>
                      <td className="nw">
                        {t12(c.classStart)} – {t12(c.classEnd)}
                        <span className="sub">{c.days}</span>
                      </td>
                      <td className="n">{nm(c.monthlyFee)}</td>
                      <td className="n">{nm(c.registrationFee)}</td>
                      <td className="c">
                        <Pill tone={st === 'Running' ? 'ok' : st === 'Completed' ? 'nu' : 'wa'}>{st}</Pill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No course yet.">{canEdit ? 'Add a course below. Its first month voucher is sent then.' : ''}</Empty>
        )}
        {canEdit && <AddCourse s={s} onSaved={(st) => (updated(st), vouchers.reload(), toast('Course added. Its first month voucher is made.'))} />}
      </Panel>

      {!self && (
        <Panel title="Vouchers" sub="Admission fee and monthly fee vouchers. Paid vouchers show PAID and are the proof of payment.">
          <ErrorNote error={vouchers.error} />
          {vouchers.data ? <VoucherList vouchers={vouchers.data.vouchers} campuses={campuses} canPay={user.role === 'admin'} onChanged={refresh} /> : <Loading />}
        </Panel>
      )}

      {s.feePlan.length > 0 && (
        <Panel title="Monthly fee plan" sub="What each month will cost. Admission fee is separate. A voucher is made each month.">
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Months</th>
                  <th className="n">Course fee</th>
                  <th className="n">Discount</th>
                  <th className="n">Registration</th>
                  <th className="n">Total per month</th>
                </tr>
              </thead>
              <tbody>
                {groupPlan(s.feePlan).map((r) => (
                  <tr key={r.from}>
                    <td className="nw">
                      <b>{r.from === r.to ? monthLong(r.from) : `${monthLabel(r.from)} – ${monthLabel(r.to)}`}</b>
                      <span className="sub">
                        {r.count > 1 ? `${r.count} months · ` : ''}
                        {r.courses.join(', ')}
                      </span>
                    </td>
                    <td className="n">{nm(r.courseFee)}</td>
                    <td className="n">{r.discount ? `− ${nm(r.discount)}` : '—'}</td>
                    <td className="n">{r.registration ? nm(r.registration) : '—'}</td>
                    <td className="n">
                      <b>{nm(r.total)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <div className="two">
        <Panel title="Personal and contact">
          <dl className="facts">
            <div><dt>Father's name</dt><dd>{s.fatherName || '—'}</dd></div>
            <div><dt>Date of birth</dt><dd>{s.dob ? fmtDate(s.dob) : '—'}</dd></div>
            <div><dt>CNIC / B-Form</dt><dd>{s.cnic || '—'}</dd></div>
            <div><dt>Gender</dt><dd>{s.gender || '—'}</dd></div>
            <div><dt>Phone</dt><dd>{s.phone}</dd></div>
            <div><dt>Email (portal login)</dt><dd className="brk">{s.email}</dd></div>
            <div><dt>Passport</dt><dd>{s.passportNo ? `${s.passportNo}${s.passportExpiry ? `, expires ${fmtDate(s.passportExpiry)}` : ''}` : '—'}</dd></div>
            <div><dt>City</dt><dd>{s.city || '—'}</dd></div>
            <div className="wide"><dt>Address</dt><dd>{s.address || '—'}</dd></div>
          </dl>
        </Panel>
        <Panel title="Guardian and education">
          <dl className="facts">
            <div><dt>Guardian</dt><dd>{g.name ? `${g.name}${g.relation ? ` (${g.relation})` : ''}` : '—'}</dd></div>
            <div><dt>Guardian phone</dt><dd>{g.phone || '—'}</dd></div>
            <div><dt>Occupation</dt><dd>{g.occupation || '—'}</dd></div>
            <div><dt>Emergency contact</dt><dd>{s.emergencyPhone || '—'}</dd></div>
            <div><dt>Matric</dt><dd>{ed.matric?.board ? `${ed.matric.board}, ${ed.matric.year} · ${ed.matric.marks}` : '—'}</dd></div>
            <div><dt>Inter</dt><dd>{ed.inter?.board ? `${ed.inter.board}, ${ed.inter.year} · ${ed.inter.marks}` : '—'}</dd></div>
          </dl>
        </Panel>
      </div>

      <Panel title="Photo and documents">
        <Documents s={s} canEdit={canEdit} onSaved={updated} />
      </Panel>

      {editing && (
        <Modal title={`Edit ${s.name}`} onClose={() => setEditing(false)}>
          <EditForm
            s={s}
            isSA={isSA}
            onCancel={() => setEditing(false)}
            onSaved={(st) => {
              setEditing(false);
              updated(st);
              toast('Details saved');
              reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
