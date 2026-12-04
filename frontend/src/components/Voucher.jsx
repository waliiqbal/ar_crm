import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDate, monthLong, nm } from '../constants.js';
import { Logo } from './Icon.jsx';
import { ErrorNote, Field, Loading, Modal, Pill, useLoad, useToast } from './ui.jsx';

export const voucherStatus = (v) => (v.status === 'paid' ? 'Paid' : v.overdue ? 'Overdue' : 'Not paid');
export const methodLabel = (m) => (m === 'cash' ? 'Cash at campus' : m === 'bank' ? 'Bank' : '');

/** The printable voucher. PAID stamp and payment box once Admin has marked it Paid. */
function VoucherPaper({ v, student, bank, campusName }) {
  const paid = v.status === 'paid';
  const title = v.type === 'admission' ? 'ADMISSION FEE VOUCHER' : 'FEE VOUCHER';
  return (
    <div className="vp">
      <header className="vp-h">
        <div className="vp-brand">
          <Logo />
          <div>
            <b>AR Aerospace</b>
            <span>{campusName} campus</span>
          </div>
        </div>
        <div className="vp-r">
          <b>{title}</b>
          <span>{v.voucherNo}</span>
        </div>
      </header>
      {paid && <div className="stamp">PAID</div>}
      <dl className="vp-f">
        <div>
          <dt>Student</dt>
          <dd>{v.studentName}</dd>
        </div>
        <div>
          <dt>Roll no.</dt>
          <dd>{v.rollNo}</dd>
        </div>
        <div>
          <dt>{v.type === 'admission' ? 'Admission' : 'Fee month'}</dt>
          <dd>{v.type === 'admission' ? fmtDate(v.issuedOn) : monthLong(v.month)}</dd>
        </div>
        {student?.fatherName && (
          <div>
            <dt>Father's name</dt>
            <dd>{student.fatherName}</dd>
          </div>
        )}
        <div>
          <dt>Issued on</dt>
          <dd>{fmtDate(v.issuedOn)}</dd>
        </div>
        <div>
          <dt>Pay before</dt>
          <dd>{fmtDate(v.dueDate)}</dd>
        </div>
      </dl>
      <table className="vp-t">
        <thead>
          <tr>
            <th>Description</th>
            <th className="n">Amount (PKR)</th>
          </tr>
        </thead>
        <tbody>
          {v.lines.map((l, i) => (
            <tr key={i}>
              <td>
                {l.label}
                <span className="sub">{l.sub}</span>
              </td>
              <td className="n">{l.amount < 0 ? `− ${nm(-l.amount)}` : nm(l.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>{paid ? 'Total paid' : 'Total to pay'}</td>
            <td className="n">{nm(v.total)}</td>
          </tr>
        </tfoot>
      </table>
      {paid ? (
        <div className="vp-paid">
          <b>Payment</b>
          <dl>
            <div>
              <dt>Paid on</dt>
              <dd>{fmtDate(v.payment.paidOn)}</dd>
            </div>
            <div>
              <dt>Paid by</dt>
              <dd>{methodLabel(v.payment.method)}</dd>
            </div>
            {v.payment.method === 'bank' && (
              <div>
                <dt>Transaction ID</dt>
                <dd>{v.payment.reference || '—'}</dd>
              </div>
            )}
            <div>
              <dt>{v.payment.method === 'bank' ? 'Checked in bank statement by' : 'Cash received by'}</dt>
              <dd>{v.payment.byName} (Admin)</dd>
            </div>
          </dl>
        </div>
      ) : (
        <div className="vp-pay">
          <div>
            <b>How to pay</b>
            <ol>
              <li>
                <b>Bank or mobile app:</b> pay into the account here and write your <b>Roll No. {v.rollNo}</b> in Reference. Admin checks the bank statement and marks it Paid.
              </li>
              <li>
                <b>Cash:</b> pay at the {campusName} campus front desk. You get this voucher printed with PAID.
              </li>
            </ol>
          </div>
          <dl>
            <div>
              <dt>Bank</dt>
              <dd>{bank.name || '—'}</dd>
            </div>
            <div>
              <dt>Account title</dt>
              <dd>{bank.title || '—'}</dd>
            </div>
            <div>
              <dt>Account no.</dt>
              <dd>{bank.accountNo || '—'}</dd>
            </div>
            <div>
              <dt>Write in Reference</dt>
              <dd>
                <b>{v.rollNo}</b>
              </dd>
            </div>
          </dl>
        </div>
      )}
      <p className="vp-foot">Computer generated voucher. No signature needed.{paid ? ' This PAID voucher is the proof of payment.' : ''}</p>
    </div>
  );
}

export function PayForm({ v, onDone, onCancel }) {
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await api(`/api/vouchers/${v.id}/pay`, { method: 'POST', body: { method, reference, paidOn } });
      onDone(r.voucher);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <ErrorNote error={error} />
      <div className="pay-sum">
        <span>
          <b>{v.studentName}</b> · {v.rollNo} · {v.voucherNo}
        </span>
        <b>PKR {nm(v.total)}</b>
      </div>
      <div className="form">
        <div className="f">
          <span className="lbl" style={{ margin: 0 }}>
            Paid by
          </span>
          <div className="seg" role="radiogroup" aria-label="Paid by">
            <label className={method === 'cash' ? 'on' : ''}>
              <input type="radio" name="pm" value="cash" checked={method === 'cash'} onChange={() => setMethod('cash')} /> Cash at campus
            </label>
            <label className={method === 'bank' ? 'on' : ''}>
              <input type="radio" name="pm" value="bank" checked={method === 'bank'} onChange={() => setMethod('bank')} /> Bank
            </label>
          </div>
        </div>
        <Field label="Paid on" id="pd">
          <input id="pd" type="date" required value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </Field>
        {method === 'bank' && (
          <Field label="Transaction ID (optional)" id="pr">
            <input id="pr" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. MBL-90211784" />
          </Field>
        )}
      </div>
      <p className="small">
        {method === 'bank' ? (
          <>
            First find <b>{v.rollNo}</b> and <b>PKR {nm(v.total)}</b> in the bank statement.
          </>
        ) : (
          <>Take the full amount in cash. After saving, print the PAID voucher and give it to the student.</>
        )}
      </p>
      <div className="row">
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save and mark Paid'}
        </button>
        <button className="btn g" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * Opens one voucher. Admin can mark it Paid from here; Super Admin can undo a payment.
 * startWithPay: open straight on the Mark Paid form.
 */
export function VoucherModal({ id, campuses, onClose, onChanged, startWithPay = false }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => api(`/api/vouchers/${id}`), [id]);
  const [mode, setMode] = useState(startWithPay ? 'pay' : 'view');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const v = data?.voucher;
  const campusName = v ? campuses.find((c) => c.code === v.campus)?.name || v.campus : '';

  const undo = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api(`/api/vouchers/${id}/unpay`, { method: 'POST', body: { reason } });
      toast('Payment undone');
      setMode('view');
      reload();
      onChanged?.();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const actions = v && mode === 'view' && (
    <div className="row">
      <button className="btn g s" type="button" onClick={() => window.print()}>
        Print
      </button>
      {user.role === 'admin' && v.status === 'unpaid' && (
        <button className="btn s" type="button" onClick={() => setMode('pay')}>
          Mark Paid
        </button>
      )}
      {user.role === 'super_admin' && v.status === 'paid' && (
        <button className="btn g s" type="button" onClick={() => setMode('undo')}>
          Undo payment
        </button>
      )}
    </div>
  );

  return (
    <Modal
      title={mode === 'pay' ? 'Mark Paid' : v?.type === 'admission' ? 'Admission fee voucher' : 'Fee voucher'}
      sub={v && mode === 'view' ? (v.status === 'paid' ? 'Paid. This voucher is the proof of payment.' : `Pay before ${fmtDate(v.dueDate)}.`) : ''}
      onClose={onClose}
      actions={actions}
    >
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorNote error={error} />
      ) : mode === 'pay' ? (
        <PayForm
          v={v}
          onCancel={() => (startWithPay ? onClose() : setMode('view'))}
          onDone={() => {
            toast(`Marked Paid. ${v.studentName}'s voucher now shows PAID.`);
            setMode('view');
            reload();
            onChanged?.();
          }}
        />
      ) : (
        <>
          {mode === 'undo' && (
            <form className="undo" onSubmit={undo}>
              <ErrorNote error={err} />
              <Field label="Why is this payment being undone?" id="ur" wide>
                <input id="ur" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Marked on the wrong student" />
              </Field>
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn s" type="submit" disabled={busy}>
                  Undo payment
                </button>
                <button className="btn g s" type="button" onClick={() => setMode('view')}>
                  Cancel
                </button>
              </div>
            </form>
          )}
          <div className="print-area">
            <VoucherPaper v={v} student={data.student} bank={data.bank} campusName={campusName} />
          </div>
          {v.history.length > 0 && (
            <div className="vh">
              <b>History</b>
              {v.history.map((h, i) => (
                <div key={i} className="small">
                  {new Date(h.at).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })} · {h.byName} · {h.action === 'paid' ? 'Marked Paid' : 'Payment undone'}: {h.note}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

export function VoucherList({ vouchers, campuses, canPay, onChanged }) {
  const [open, setOpen] = useState(null); // { id, pay }
  if (!vouchers.length) return <p className="small">No vouchers yet.</p>;
  return (
    <>
      <div className="scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>Voucher</th>
              <th>For</th>
              <th className="n">Amount</th>
              <th>Pay before</th>
              <th className="c">Status</th>
              <th className="c" />
            </tr>
          </thead>
          <tbody>
            {vouchers.map((v) => (
              <tr key={v.id}>
                <td className="nw">
                  <b>{v.voucherNo}</b>
                </td>
                <td>{v.type === 'admission' ? 'Admission fee' : `${monthLong(v.month)}${v.part > 1 ? ' (extra)' : ''}`}</td>
                <td className="n">{nm(v.total)}</td>
                <td className="nw">{fmtDate(v.dueDate)}</td>
                <td className="c">
                  <Pill>{voucherStatus(v)}</Pill>
                  {v.payment && <span className="sub">{methodLabel(v.payment.method)} · {fmtDate(v.payment.paidOn)}</span>}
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
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && <VoucherModal id={open.id} startWithPay={open.pay} campuses={campuses} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </>
  );
}
