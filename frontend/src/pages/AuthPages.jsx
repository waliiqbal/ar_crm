import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Logo } from '../components/Icon.jsx';
import { ErrorNote, Field, useToast } from '../components/ui.jsx';

function AuthCard({ title, sub, children }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-brand">
          <Logo />
          <div>
            <b>AR Aerospace</b>
            <span>Institute CRM</span>
          </div>
        </div>
        <h1>{title}</h1>
        {sub && <p className="small">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

export function Login() {
  const { login, notice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const u = await login(email, password);
      nav(u.mustChangePassword ? '/change-password' : '/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Log in" sub="Use the email and password sent to your email.">
      {notice && !error && <div className="note">{notice}</div>}
      <ErrorNote error={error} />
      <form onSubmit={submit} className="stack-f">
        <Field label="Email" id="email">
          <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" id="password">
          <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button className="btn full" type="submit" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="auth-link">
        <Link to="/forgot-password">Forgot password?</Link>
      </p>
    </AuthCard>
  );
}

export function ForgotPassword() {
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const { setNotice } = useAuth();
  const nav = useNavigate();

  const sendCode = async (e) => {
    e?.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await api('/api/auth/forgot-password', { method: 'POST', body: { email } });
      setInfo(r.message);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e) => {
    e.preventDefault();
    setError('');
    if (pw !== pw2) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const r = await api('/api/auth/reset-password', { method: 'POST', body: { email, otp, newPassword: pw } });
      setNotice(r.message);
      nav('/login', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Forgot password" sub={step === 1 ? 'Enter your email. We will send you a 6-digit code.' : 'Enter the code from your email and choose a new password.'}>
      <ErrorNote error={error} />
      {step === 1 ? (
        <form onSubmit={sendCode} className="stack-f">
          <Field label="Email" id="femail">
            <input id="femail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <button className="btn full" type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send code'}
          </button>
        </form>
      ) : (
        <form onSubmit={reset} className="stack-f">
          {info && <div className="note">{info}</div>}
          <Field label="6-digit code" id="otp">
            <input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} className="otp" />
          </Field>
          <Field label="New password" id="np" hint="At least 8 characters, with a letter and a number.">
            <input id="np" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <Field label="New password again" id="np2">
            <input id="np2" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </Field>
          <button className="btn full" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Set new password'}
          </button>
          <button className="btn g full" type="button" disabled={busy} onClick={sendCode}>
            Send a new code
          </button>
        </form>
      )}
      <p className="auth-link">
        <Link to="/login">Back to log in</Link>
      </p>
    </AuthCard>
  );
}

export function ChangePasswordForm({ forced }) {
  const { changePassword, logout } = useAuth();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const nav = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (pw !== pw2) return setError('The two new passwords do not match.');
    setBusy(true);
    try {
      await changePassword(cur, pw);
      toast('Password changed');
      setCur('');
      setPw('');
      setPw2('');
      if (forced) nav('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack-f">
      <ErrorNote error={error} />
      <Field label={forced ? 'Password from your email' : 'Current password'} id="cp">
        <input id="cp" type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} />
      </Field>
      <Field label="New password" id="cnp" hint="At least 8 characters, with a letter and a number.">
        <input id="cnp" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <Field label="New password again" id="cnp2">
        <input id="cnp2" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
      </Field>
      <div className="row">
        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Change password'}
        </button>
        {forced && (
          <button className="btn g" type="button" onClick={() => logout()}>
            Log out
          </button>
        )}
      </div>
    </form>
  );
}

/** Shown right after the first login, before anything else. */
export function FirstPassword() {
  const { user } = useAuth();
  return (
    <AuthCard title="Choose your own password" sub={`Welcome, ${user.name}. For safety, change the password we emailed you before you continue.`}>
      <ChangePasswordForm forced />
    </AuthCard>
  );
}
