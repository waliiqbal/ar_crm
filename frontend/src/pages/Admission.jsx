import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { monthLabel, monthLong, nm, t12 } from '../constants.js';
import { ErrorNote, Field, Loading, Panel, useLoad } from '../components/ui.jsx';

export const DOC_LABELS = ['CNIC / B-Form copy', 'Father CNIC copy', 'Matric certificate', 'Inter certificate', 'Passport copy', 'Medical certificate', 'Other'];

const blank = {
  name: '',
  fatherName: '',
  dob: '',
  gender: '',
  cnic: '',
  passportNo: '',
  passportExpiry: '',
  nationality: 'Pakistani',
  phone: '',
  email: '',
  address: '',
  city: '',
  guardian: { name: '', relation: 'Father', occupation: '', phone: '' },
  emergencyPhone: '',
  education: { matric: { board: '', year: '', marks: '' }, inter: { board: '', year: '', marks: '' } },
  discountPercent: '',
};

function FeeSummary({ preview, error }) {
  if (error) return <div className="note no">{error}</div>;
  if (!preview) return null;
  return (
    <div className="calc">
      {preview.clash && <div className="note no">{preview.clash} Choose another batch.</div>}
      {preview.needsApproval && <div className="note warn">Discount is above {preview.maxDiscountPercent}%. It is saved as a request and Super Admin must approve it. Until then no discount is applied.</div>}
      <div className="calc-row">
        <span>1. Admission fee voucher (one time)</span>
        <b>{nm(preview.admissionFee)}</b>
      </div>
      {preview.firstMonth ? (
        <>
          <div className="calc-row">
            <span>
              2. {monthLong(preview.firstMonth.month)} fee voucher
              <span className="sub">
                Courses {nm(preview.firstMonth.courseFee)}
                {preview.firstMonth.discount ? ` − discount ${nm(preview.firstMonth.discount)}` : ''} + registration {nm(preview.firstMonth.registration)}
              </span>
            </span>
            <b>{nm(preview.firstMonth.total)}</b>
          </div>
          <div className="calc-row tot">
            <span>Total of both vouchers</span>
            <b>PKR {nm(preview.admissionFee + preview.firstMonth.total)}</b>
          </div>
          <div className="plan">
            <b>Monthly fee plan</b>
            {preview.ranges.map((r) => (
              <div key={r.from} className="calc-row">
                <span>
                  {r.from === r.to ? monthLong(r.from) : `${monthLabel(r.from)} – ${monthLabel(r.to)}`}
                  {r.hasReg ? ' (with registration)' : ''}
                </span>
                <b>
                  {nm(r.total)}
                  {r.from === r.to ? '' : ' / month'}
                </b>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="calc-row tot">
          <span>No course chosen, so only 1 voucher is sent: the admission fee. Courses can be added later from the student's page.</span>
          <b>PKR {nm(preview.admissionFee)}</b>
        </div>
      )}
    </div>
  );
}

export default function Admission({ campuses }) {
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const [campus, setCampus] = useState(isSA ? '' : user.campus);
  const [f, setF] = useState(blank);
  const [picked, setPicked] = useState({}); // courseId -> startMonth
  const [photo, setPhoto] = useState(null);
  const [docs, setDocs] = useState([{ label: DOC_LABELS[0], file: null }]);
  const [preview, setPreview] = useState(null);
  const [previewErr, setPreviewErr] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const top = useRef(null);
  const batches = useLoad(() => (campus ? api(`/api/students/batches?campus=${campus}`) : Promise.resolve({ courses: [] })), [campus]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setG = (k) => (e) => setF({ ...f, guardian: { ...f.guardian, [k]: e.target.value } });
  const setE = (lvl, k) => (e) => setF({ ...f, education: { ...f.education, [lvl]: { ...f.education[lvl], [k]: e.target.value } } });
  const choices = Object.entries(picked).map(([courseId, startMonth]) => ({ courseId, startMonth }));
  const choiceKey = JSON.stringify(choices) + f.discountPercent + campus;

  useEffect(() => {
    if (!campus) return;
    const t = setTimeout(() => {
      api('/api/students/preview', { method: 'POST', body: { campus, courses: choices, discountPercent: Number(f.discountPercent || 0) } })
        .then((r) => {
          setPreview(r);
          setPreviewErr('');
        })
        .catch((e) => setPreviewErr(e.message));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey]);

  const toggleCourse = (c, on) => {
    const next = { ...picked };
    if (on) next[c.id] = c.batches[0];
    else delete next[c.id];
    setPicked(next);
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (preview?.clash) return setError(`${preview.clash} Choose another batch.`);
    setBusy(true);
    try {
      const r = await api('/api/students', { method: 'POST', body: { ...f, campus, courses: choices, discountPercent: Number(f.discountPercent || 0) } });
      const s = r.student;
      const problems = [];
      const send = async (file, kind, label) => {
        const fd = new FormData();
        fd.append('kind', kind);
        if (label) fd.append('label', label);
        fd.append('file', file);
        try {
          await api(`/api/students/${s.id}/files`, { method: 'POST', form: fd });
        } catch (err) {
          problems.push(`${label || 'Photo'}: ${err.message}`);
        }
      };
      if (photo) await send(photo, 'photo');
      for (const d of docs) if (d.file) await send(d.file, 'document', d.label);
      setDone({ student: s, emailed: r.emailed, problems, firstMonth: preview?.firstMonth, admissionFee: preview?.admissionFee });
      top.current?.scrollIntoView({ block: 'start' });
    } catch (err) {
      setError(err.message);
      top.current?.scrollIntoView({ block: 'start' });
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setF(blank);
    setPicked({});
    setPhoto(null);
    setDocs([{ label: DOC_LABELS[0], file: null }]);
    setDone(null);
  };

  if (done) {
    const s = done.student;
    return (
      <Panel title="Admission saved" sub={`${s.name} · ${campuses.find((c) => c.code === s.campus)?.name} campus`}>
        <div ref={top} />
        <div className="note ok">
          Roll no. <b>{s.rollNo}</b> given to <b>{s.name}</b>. Attendance machine ID: <b>{s.machineId}</b>.{' '}
          {done.emailed ? (
            <>
              Portal login and password sent to <b>{s.email}</b>.
            </>
          ) : (
            <>The login email could not be sent. Open the student and use "Email new portal password".</>
          )}
        </div>
        <p>
          {done.firstMonth ? (
            <>
              <b>2 vouchers</b> go to the student: admission fee <b>PKR {nm(done.admissionFee)}</b> and {monthLong(done.firstMonth.month)} fee <b>PKR {nm(done.firstMonth.total)}</b>.
            </>
          ) : (
            <>
              No course chosen, so <b>1 voucher</b> goes to the student: admission fee <b>PKR {nm(done.admissionFee)}</b>.
            </>
          )}{' '}
          <span className="small">They are on the student's page and in their portal.</span>
        </p>
        {s.discount.status === 'pending' && <div className="note warn">Discount of {s.discount.requested}% is waiting for Super Admin approval.</div>}
        {done.problems.length > 0 && <div className="note no">Some files were not uploaded: {done.problems.join(' · ')}. Upload them from the student's page.</div>}
        <div className="row" style={{ marginTop: 14 }}>
          <Link className="btn" to={`/students/${s.id}`}>
            Open student
          </Link>
          <button className="btn g" type="button" onClick={reset}>
            New admission
          </button>
        </div>
      </Panel>
    );
  }

  return (
    <form onSubmit={submit} className="adm">
      <div ref={top} />
      <ErrorNote error={error} />
      {isSA && (
        <Panel title="Campus">
          <div className="form">
            <Field label="Campus" id="acampus">
              <select
                id="acampus"
                required
                value={campus}
                onChange={(e) => {
                  setCampus(e.target.value);
                  setPicked({});
                }}
              >
                <option value="">Choose campus</option>
                {campuses.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Panel>
      )}

      <Panel title="1. Personal details" sub="As on the paper admission form">
        <div className="form">
          <Field label="Student full name" id="a1">
            <input id="a1" required value={f.name} onChange={set('name')} />
          </Field>
          <Field label="Father's name" id="a2">
            <input id="a2" required value={f.fatherName} onChange={set('fatherName')} />
          </Field>
          <Field label="Date of birth" id="a3">
            <input id="a3" type="date" value={f.dob} onChange={set('dob')} />
          </Field>
          <Field label="Gender" id="a4">
            <select id="a4" value={f.gender} onChange={set('gender')}>
              <option value="">Choose</option>
              <option>Male</option>
              <option>Female</option>
            </select>
          </Field>
          <Field label="CNIC / B-Form no." id="a5" hint="e.g. 35202-1234567-1">
            <input id="a5" value={f.cnic} onChange={set('cnic')} />
          </Field>
          <Field label="Nationality" id="a6">
            <input id="a6" value={f.nationality} onChange={set('nationality')} />
          </Field>
          <Field label="Passport no. (if any)" id="a7">
            <input id="a7" value={f.passportNo} onChange={set('passportNo')} />
          </Field>
          <Field label="Passport expiry" id="a8">
            <input id="a8" type="date" value={f.passportExpiry} onChange={set('passportExpiry')} />
          </Field>
        </div>
      </Panel>

      <Panel title="2. Contact">
        <div className="form">
          <Field label="Student phone" id="b1">
            <input id="b1" type="tel" required value={f.phone} onChange={set('phone')} placeholder="0300-1234567" />
          </Field>
          <Field label="Student email (portal login)" id="b2" hint="The portal password is sent here. Each student needs their own email.">
            <input id="b2" type="email" required value={f.email} onChange={set('email')} placeholder="name@example.com" />
          </Field>
          <Field label="City" id="b3">
            <input id="b3" value={f.city} onChange={set('city')} />
          </Field>
          <Field label="Home address" id="b4" wide>
            <input id="b4" value={f.address} onChange={set('address')} />
          </Field>
        </div>
      </Panel>

      <Panel title="3. Parent / guardian">
        <div className="form">
          <Field label="Guardian name" id="c1">
            <input id="c1" value={f.guardian.name} onChange={setG('name')} />
          </Field>
          <Field label="Relationship" id="c2">
            <input id="c2" value={f.guardian.relation} onChange={setG('relation')} />
          </Field>
          <Field label="Occupation" id="c3">
            <input id="c3" value={f.guardian.occupation} onChange={setG('occupation')} />
          </Field>
          <Field label="Guardian phone / WhatsApp" id="c4">
            <input id="c4" type="tel" value={f.guardian.phone} onChange={setG('phone')} />
          </Field>
          <Field label="Emergency contact" id="c5">
            <input id="c5" type="tel" value={f.emergencyPhone} onChange={set('emergencyPhone')} />
          </Field>
        </div>
      </Panel>

      <Panel title="4. Education">
        <div className="scroll">
          <table className="tbl edu">
            <thead>
              <tr>
                <th>Exam</th>
                <th>Board / school</th>
                <th>Year</th>
                <th>Marks / grade</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['matric', 'Matric / O-Level'],
                ['inter', 'Inter / A-Level'],
              ].map(([k, label]) => (
                <tr key={k}>
                  <td>
                    <b>{label}</b>
                  </td>
                  <td>
                    <input aria-label={`${label} board`} value={f.education[k].board} onChange={setE(k, 'board')} />
                  </td>
                  <td>
                    <input aria-label={`${label} year`} value={f.education[k].year} onChange={setE(k, 'year')} inputMode="numeric" maxLength={4} />
                  </td>
                  <td>
                    <input aria-label={`${label} marks`} value={f.education[k].marks} onChange={setE(k, 'marks')} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="5. Courses and fee" sub="Choose the courses and their batch. All students of a campus batch start together. You can also save without a course.">
        {!campus ? (
          <p className="small">Choose the campus first.</p>
        ) : batches.loading ? (
          <Loading />
        ) : batches.data.courses.length ? (
          <div className="pick">
            {batches.data.courses.map((c) => {
              const on = Boolean(picked[c.id]);
              return (
                <div key={c.id} className={`pick-row${on ? ' on' : ''}`}>
                  <label className="chk">
                    <input type="checkbox" checked={on} onChange={(e) => toggleCourse(c, e.target.checked)} />
                    <span>
                      <b>{c.name}</b>
                      <span className="sub">
                        {nm(c.monthlyFee)} / month × {c.durationMonths} · registration {nm(c.registrationFee)} · {t12(c.classStart)}–{t12(c.classEnd)}, {c.days}
                      </span>
                    </span>
                  </label>
                  {on && (
                    <select aria-label={`${c.name} batch`} value={picked[c.id]} onChange={(e) => setPicked({ ...picked, [c.id]: e.target.value })}>
                      {c.batches.map((m) => (
                        <option key={m} value={m}>
                          Batch starting {monthLong(m)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="note warn">No course has an upcoming batch at this campus. Add a batch in Courses, or save the admission without a course.</div>
        )}
        <div className="form" style={{ marginTop: 14 }}>
          <Field label="Discount on course fee (%)" id="d1" hint={preview ? `Up to ${preview.maxDiscountPercent}% is applied at once. More needs Super Admin approval.` : ''}>
            <input id="d1" type="number" min="0" max="100" step="0.5" value={f.discountPercent} onChange={set('discountPercent')} placeholder="0" />
          </Field>
        </div>
        {campus && <FeeSummary preview={preview} error={previewErr} />}
      </Panel>

      <Panel title="6. Photo and documents" sub="Optional. JPG, PNG or PDF. They can also be added later from the student's page.">
        <div className="form">
          <Field label="Student photo" id="p1" hint="JPG or PNG, under 3 MB.">
            <input id="p1" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files[0] || null)} />
          </Field>
        </div>
        <span className="lbl">Documents</span>
        <div className="docs-in">
          {docs.map((d, i) => (
            <div key={i} className="doc-row">
              <select aria-label={`Document ${i + 1} type`} value={d.label} onChange={(e) => setDocs(docs.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))}>
                {DOC_LABELS.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <input aria-label={`Document ${i + 1} file`} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setDocs(docs.map((x, k) => (k === i ? { ...x, file: e.target.files[0] || null } : x)))} />
              {docs.length > 1 && (
                <button type="button" className="btn s g" onClick={() => setDocs(docs.filter((_, k) => k !== i))}>
                  Remove
                </button>
              )}
            </div>
          ))}
          <button type="button" className="btn s g" onClick={() => setDocs([...docs, { label: DOC_LABELS[Math.min(docs.length, DOC_LABELS.length - 1)], file: null }])}>
            + Add another document
          </button>
        </div>
      </Panel>

      <div className="row sticky-act">
        <button className="btn" type="submit" disabled={busy || !campus}>
          {busy ? 'Saving…' : 'Save admission'}
        </button>
        <span className="small">On saving: the student gets a roll no., a portal login by email, and the fee vouchers shown above.</span>
      </div>
    </form>
  );
}
