import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export function Panel({ title, sub, actions, children, className = '' }) {
  return (
    <section className={`panel ${className}`}>
      {(title || actions) && (
        <div className="ph">
          <div>
            {title && <h2>{title}</h2>}
            {sub && <p>{sub}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, id, hint, error, children, wide }) {
  return (
    <div className={`f${wide ? ' wide' : ''}`}>
      {label && <label htmlFor={id}>{label}</label>}
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="ferr">{error}</span>}
    </div>
  );
}

const PILL = {
  Active: 'ok',
  Inactive: 'nu',
  'Must change password': 'wa',
  Online: 'ok',
  'Not seen yet': 'nu',
  Offline: 'wa',
  Matched: 'ok',
  'Unknown ID': 'wa',
};
export const Pill = ({ children, tone }) => <span className={`pill ${tone || PILL[children] || 'nu'}`}>{children}</span>;

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children && <span className="small">{children}</span>}
    </div>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  return (
    <div className="note no" role="alert">
      {error}
    </div>
  );
}

export function Loading() {
  return <div className="loading">Loading…</div>;
}

export function Modal({ title, sub, onClose, children, actions }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="mTitle" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mbox" tabIndex={-1} ref={ref}>
        <div className="mh">
          <div>
            <h2 id="mTitle">{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <button className="btn g s" type="button" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="mbody">{children}</div>
        {actions && <div className="mfoot">{actions}</div>}
      </div>
    </div>
  );
}

const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState(null);
  const timer = useRef();
  const toast = useCallback((text, tone = 'ok') => {
    setMsg({ text, tone });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      {msg && (
        <div className={`toast ${msg.tone}`} role="status">
          {msg.text}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Small data-loading hook: { data, error, loading, reload }. */
export function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    fn()
      .then((data) => alive && setState({ data, error: '', loading: false }))
      .catch((e) => alive && setState({ data: null, error: e.message, loading: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { ...state, reload: () => setN((x) => x + 1) };
}
