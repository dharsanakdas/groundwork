import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useAuth } from './AuthProvider';

// Seeded demo accounts, one per role, so reviewers can hop between views quickly.
const DEMO_ACCOUNTS = [
  { label: 'Super admin', email: 'root@groundwork.example' },
  { label: 'Org admin', email: 'admin@northbeam.example' },
  { label: 'Project manager', email: 'pm1@northbeam.example' },
  { label: 'Site engineer', email: 'engineer1@northbeam.example' },
  // a second engineer on a different project, for the concurrent inventory request demo
  { label: 'Site engineer 2', email: 'engineer3@northbeam.example' },
  { label: 'Contractor', email: 'contractor1@northbeam.example' },
];
const DEMO_PASSWORD = 'Demo@1234';

export function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const signedIn = await signIn(email, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from ?? (signedIn.role === 'contractor' ? '/my-work' : signedIn.role === 'super_admin' ? '/admin/organizations' : '/'), {
        replace: true,
      });
    } catch (err) {
      setError(errorMessage(err, 'Could not sign in'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="login__panel">
        <div className="brand brand--large">
          <span className="brand__mark" aria-hidden>
            ▲
          </span>
          Groundwork
        </div>
        <p className="muted">Sites, contractors and materials in one place.</p>

        <form onSubmit={submit} className="stack">
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="btn btn--primary btn--block" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="demo-accounts">
          <p className="eyebrow">Demo accounts · password {DEMO_PASSWORD}</p>
          <div className="demo-accounts__grid">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                className="chip"
                onClick={() => {
                  setEmail(a.email);
                  setPassword(DEMO_PASSWORD);
                }}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="login__art" aria-hidden>
        <div className="blueprint" />
      </div>
    </div>
  );
}
