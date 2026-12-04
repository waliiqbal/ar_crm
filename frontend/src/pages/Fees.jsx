import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDate, monthLong, nm, recentMonths, todayPk } from '../constants.js';
import { Empty, ErrorNote, Field, Loading, Pager, Panel, Pill, useLoad, useToast } from '../components/ui.jsx';
import { VoucherModal, methodLabel, voucherStatus } from '../components/Voucher.jsx';

/** Monthly fees (type="monthly") and Admission fees (type="admission"). */
export default function Fees({ campuses, type = 'monthly' }) {
  const { user } = useAuth();
  const isSA = user.role === 'super_admin';
  const canPay = user.role === 'admin';
  const adm = type === 'admission';
  const toast = useToast();
  const now = todayPk().slice(0, 7);
  const months = [[monthLong(addOne(now)), addOne(now)], ...recentMonths().map(([v, l]) => [l, v])];
  const blank = { campus: 'ALL', month: adm ? '' : now, status: 'all', q: '', course: 'all', page: 1 };
  const [flt, setFlt] = useState(blank);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setFlt({ ...flt, [k]: e.target.value, page: 1 });
  const qs = new URLSearchParams({ type, campus: flt.campus, month: flt.month, status: flt.status, q: flt.q, course: flt.course, page: String(flt.page) });
  const { data, error, loading, reload } = useLoad(() => api(`/api/vouchers?${qs}`), [qs.toString()]);
  const courses = useLoad(() => (adm ? Promise.resolve({ courses: [] }) : api('/api/courses')), [adm]);
  const cname = (code) => campuses.find((c) => c.code === code)?.name || code;
  const multi = isSA && flt.campus === 'ALL';

  const generate = async () => {
    setBusy(true);
    try {
      const r = await api('/api/vouchers/generate', { method: 'POST' });
      toast(r.made ? `${r.made} new vouchers made` : 'All vouchers for this month are already made');
      reload();
    } catch (e) {
      toast(e.message, 'no');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="note">
        {adm ? (
          <>Admission fee is paid once, on its own voucher. When it is Paid the student becomes Active and their courses are registered.</>
        ) : (
          <>
            Each month a voucher is made for every student with a course running that month. Students pay in the bank with their roll no. in Reference, or cash at the campus. {canPay ? 'Check the bank statement, then use Mark Paid.' : 'Only Admin marks vouchers Paid.'}
          </>
        )}
      </div>
      <div className="filters">
        {isSA && (
          <Field label="Campus" id="fc">
            <select id="fc" value={flt.campus} onChange={set('campus')}>
              <option value="ALL">All campuses</option>
              {campuses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={adm ? 'Admission month' : 'Fee month'} id="fm">
          <select id="fm" value={flt.month} onChange={set('month')}>
            {adm && <option value="">All months</option>}
            {months.map(([l, v]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" id="fs">
          <select id="fs" value={flt.status} onChange={set('status')}>
            <option value="all">All</option>
            <option value="unpaid">Not paid</option>
            <option value="overdue">Overdue</option>
            <option value="paid">Paid</option>
          </select>
        </Field>
        {!adm && (
          <Field label="Course" id="fco">
            <select id="fco" value={flt.course} onChange={set('course')}>
              <option value="all">All courses</option>
              {(courses.data?.courses || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Name, roll no. or voucher no." id="fq">
          <input id="fq" type="search" value={flt.q} onChange={set('q')} placeholder="Search" />
        </Field>
        <button className="btn g" type="button" onClick={() => setFlt(blank)}>
          Clear filters
        </button>
      </div>

      {data && (
        <div className="cards">
          <div className="kpi">
            <span>Billed</span>
            <b>{nm(data.cards.billed)}</b>
            <span className="small">{data.cards.paidCount + data.cards.unpaidCount} vouchers</span>
          </div>
          <div className="kpi">
            <span>Collected</span>
            <b style={{ color: 'var(--ok)' }}>{nm(data.cards.collected)}</b>
            <span className="small">
              {data.cards.paidCount} paid · {data.cards.cash} cash, {data.cards.bank} bank
            </span>
          </div>
          <div className="kpi">
            <span>To collect</span>
            <b style={{ color: 'var(--no)' }}>{nm(data.cards.toCollect)}</b>
            <span className="small">{data.cards.unpaidCount} not paid</span>
          </div>
          <div className="kpi">
            <span>Overdue</span>
            <b style={{ color: data.cards.overdueCount ? 'var(--no)' : undefined }}>{data.cards.overdueCount}</b>
            <span className="small">past the pay-before date</span>
          </div>
        </div>
      )}

      <Panel
        title={adm ? 'Admission fees' : `Fees · ${monthLong(flt.month)}`}
        sub={data ? `${data.total} voucher${data.total === 1 ? '' : 's'} · not paid first` : ''}
        actions={
          isSA &&
          !adm && (
            <button className="btn s g" type="button" disabled={busy} onClick={generate}>
              {busy ? 'Making…' : "Make this month's vouchers"}
            </button>
          )
        }
      >
        <ErrorNote error={error} />
        {loading && !data ? (
          <Loading />
        ) : data.vouchers.length ? (
          <>
            <div className="scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Student</th>
                    {multi && <th>Campus</th>}
                    <th>Voucher no.</th>
                    {adm && <th>Admission date</th>}
                    <th className="n">Amount</th>
                    <th>Pay before</th>
                    <th className="c">Status</th>
                    <th className="c">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.vouchers.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <b>{v.studentName}</b>
                        <span className="sub">{v.rollNo}</span>
                      </td>
                      {multi && <td>{cname(v.campus)}</td>}
                      <td className="nw">
                        {v.voucherNo}
                        {v.part > 1 && <span className="sub">extra, course added later</span>}
                      </td>
                      {adm && <td className="nw">{fmtDate(v.issuedOn)}</td>}
                      <td className="n">{nm(v.total)}</td>
                      <td className="nw">{fmtDate(v.dueDate)}</td>
                      <td className="c">
                        <Pill>{voucherStatus(v)}</Pill>
                        {v.payment && <span className="sub">{methodLabel(v.payment.method)}</span>}
                      </td>
                      <td className="c">
                        <div className="acts">
                          <button className="btn s g" type="button" onClick={() => setOpen({ id: v.id })}>
                            Voucher
                          </button>
                          {canPay && v.status === 'unpaid' && (
                            <button className="btn s" type="button" onClick={() => setOpen({ id: v.id, pay: true })}>
                              Mark Paid
                            </button>
                          )}
                          <Link className="btn s g" to={`/students/${v.studentId}`}>
                            Student
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager total={data.total} page={data.page} per={data.per} onPage={(page) => setFlt({ ...flt, page })} />
          </>
        ) : (
          <Empty title="No vouchers match these filters." />
        )}
      </Panel>
      {open && <VoucherModal id={open.id} startWithPay={open.pay} campuses={campuses} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}

function addOne(ym) {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}
