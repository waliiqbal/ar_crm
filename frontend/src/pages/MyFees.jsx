import { useState } from 'react';
import { api } from '../api.js';
import { fmtDate, monthLong, nm } from '../constants.js';
import { Empty, ErrorNote, Loading, Panel, Pill, useLoad } from '../components/ui.jsx';
import { VoucherModal, methodLabel, voucherStatus } from '../components/Voucher.jsx';

/** Student portal: my vouchers. Unpaid first, so the one to pay is on top. */
export default function MyFees({ campuses }) {
  const { data, error, loading } = useLoad(() => api('/api/vouchers/student/me'), []);
  const [open, setOpen] = useState(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const list = [...data.vouchers].sort((a, b) => (a.status === b.status ? b.month.localeCompare(a.month) : a.status === 'unpaid' ? -1 : 1));
  const due = list.filter((v) => v.status === 'unpaid');
  const dueTotal = due.reduce((a, v) => a + v.total, 0);
  return (
    <>
      <div className="cards">
        <div className="kpi">
          <span>To pay now</span>
          <b style={{ color: dueTotal ? 'var(--no)' : 'var(--ok)' }}>{nm(dueTotal)}</b>
          <span className="small">{due.length ? `${due.length} voucher${due.length > 1 ? 's' : ''} not paid` : 'Nothing to pay'}</span>
        </div>
        <div className="kpi">
          <span>Paid vouchers</span>
          <b>{list.length - due.length}</b>
          <span className="small">open one to print it</span>
        </div>
      </div>
      <div className="note">
        <b>How to pay:</b> open the voucher and pay into the bank account on it with your <b>roll no.</b> in Reference, or pay cash at the campus front desk. Admin checks the payment and marks it Paid. You don't need to upload anything. The voucher then shows PAID.
      </div>
      <Panel title="My vouchers">
        {list.length ? (
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>For</th>
                  <th>Voucher no.</th>
                  <th className="n">Amount</th>
                  <th>Pay before</th>
                  <th className="c">Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <b>{v.type === 'admission' ? 'Admission fee' : monthLong(v.month)}</b>
                    </td>
                    <td className="nw">{v.voucherNo}</td>
                    <td className="n">{nm(v.total)}</td>
                    <td className="nw">{fmtDate(v.dueDate)}</td>
                    <td className="c">
                      <Pill>{voucherStatus(v)}</Pill>
                      {v.payment && <span className="sub">{methodLabel(v.payment.method)} · {fmtDate(v.payment.paidOn)}</span>}
                    </td>
                    <td className="c">
                      <button className="btn s g" type="button" onClick={() => setOpen(v.id)}>
                        {v.status === 'paid' ? 'Open paid voucher' : 'Open voucher'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No vouchers yet." />
        )}
      </Panel>
      {open && <VoucherModal id={open} campuses={campuses} onClose={() => setOpen(null)} />}
    </>
  );
}
