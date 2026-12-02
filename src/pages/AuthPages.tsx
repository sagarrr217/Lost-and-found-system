import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { api, backendMode } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Button, FieldLabel } from '../components/ui/Primitives';

const PREVIEW_ACCOUNTS = [
  { label: 'Maya Patel (Student)', email: 'maya.patel@crestview.edu' },
  { label: 'Liam Chen (Student)', email: 'liam.chen@crestview.edu' },
  { label: 'Officer Vance (Admin)', email: 'security.desk@crestview.edu' },
];

export function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email, password);
      showToast({ title: `Welcome back, ${user.full_name}`, tone: 'success' });
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="surface-card rounded-3xl p-6 sm:p-8">
        <div className="mb-6">
          <h1 className="type-title text-[var(--text-primary)]">
            Sign in to Campus Lost &amp; Found
          </h1>
          <p className="mt-2 text-base text-[var(--text-secondary)]">
            Use your university email account to report items, verify ownership claims, and chat securely.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-[var(--btn-danger-outline-border)] bg-[var(--status-lost-bg)] p-4 text-sm font-medium text-[var(--status-lost-fg)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <FieldLabel
              htmlFor="login-email"
              required
              hint="Example: name@crestview.edu"
              hintId="login-email-hint"
            >
              College Email
            </FieldLabel>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="login-email-hint"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field-control"
            />
            <div className="error-msg">Enter a valid college email address.</div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label htmlFor="login-password" className="text-sm font-semibold text-[var(--text-primary)]">
                Password <span className="ml-1 text-xs font-medium text-[var(--text-muted)]">(required)</span>
              </label>
              <Link
                to="/forgot-password"
                className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-sm font-semibold text-[var(--brand-teal)] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPass ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field-control pr-12"
              />
              <button
                type="button"
                aria-pressed={showPass}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                onClick={() => setShowPass((v) => !v)}
                className="ui-icon-btn absolute right-0 top-1/2 -translate-y-1/2 border-0 bg-transparent"
              >
                {showPass ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          <Button type="submit" variant="navy" size="lg" loading={submitting} className="w-full">
            Sign In
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-[var(--text-secondary)]">
          New to campus?{' '}
          <Link
            to="/signup"
            className="inline-flex min-h-[44px] items-center px-1.5 font-semibold text-[var(--brand-teal)] hover:underline"
          >
            Create an account
          </Link>
        </p>

        {backendMode === 'local-server' && (
          <div className="surface-subtle mt-5 rounded-2xl p-4">
            <p className="text-sm font-bold text-[var(--text-primary)]">Preview / Development Quick Fill</p>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              Select a seeded campus account (password: <code className="font-mono-code">CampusPass!2026</code>)
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {PREVIEW_ACCOUNTS.map((acc) => (
                <Button
                  key={acc.email}
                  variant="secondary"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('CampusPass!2026');
                  }}
                >
                  {acc.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SignupPage() {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    department: '',
    year_or_role: '',
    role: 'student' as 'student' | 'faculty' | 'staff',
    password: '',
  });
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const allowedDomains = (import.meta.env.VITE_ALLOWED_CAMPUS_DOMAINS || 'edu,ac.in,edu.in,crestview.edu')
    .split(',')
    .map((s: string) => s.trim().toLowerCase())
    .filter(Boolean);
  const emailDomain = form.email.trim().toLowerCase().split('@')[1] || '';
  const looksLikeCollegeEmail =
    Boolean(emailDomain) &&
    allowedDomains.some((d: string) => emailDomain === d || emailDomain.endsWith(`.${d}`));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.signup(form);
      if (res.needsEmailConfirmation) {
        showToast({
          title: 'Verify your email',
          description: 'Please check your campus inbox to confirm your account before signing in.',
          tone: 'info',
        });
        navigate('/login');
        return;
      }
      await refreshUser();
      showToast({
        title: 'Account created',
        description: res.college_domain_verified
          ? 'Your college email earned a Verified Campus badge.'
          : 'Welcome to Campus Lost & Found!',
        tone: 'success',
      });
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg py-8">
      <div className="surface-card rounded-3xl p-6 sm:p-8">
        <div className="mb-6 flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-teal-soft)] text-[var(--brand-teal)]">
            <UserPlus className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="type-title text-[var(--text-primary)]">Create Campus Account</h1>
            <p className="mt-1 text-base text-[var(--text-secondary)]">
              Register with your college email to receive automatic verified status and real-time found-item alerts.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-[var(--btn-danger-outline-border)] bg-[var(--status-lost-bg)] p-4 text-sm font-medium text-[var(--status-lost-fg)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <FieldLabel htmlFor="signup-name" required>
              Full Name
            </FieldLabel>
            <input
              id="signup-name"
              name="full_name"
              type="text"
              required
              minLength={2}
              autoComplete="name"
              value={form.full_name}
              onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
              className="field-control"
            />
            <div className="error-msg">Please enter your full name.</div>
          </div>

          <div>
            <FieldLabel
              htmlFor="signup-email"
              required
              hint="Use your institutional address (e.g. .edu or .ac.in) for an automatic Verified badge."
              hintId="signup-email-hint"
            >
              College Email
            </FieldLabel>
            <input
              id="signup-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="signup-email-hint"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              className="field-control"
            />
            <div className="error-msg">Enter a valid email address.</div>
            {form.email.includes('@') && (
              <p className="mt-2 flex items-center gap-1.5 text-sm">
                {looksLikeCollegeEmail ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--brand-teal)]">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Eligible for Verified Student/Staff badge
                  </span>
                ) : (
                  <span className="text-[var(--text-muted)]">
                    Non-institutional email; an administrator can verify your profile later.
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="signup-role" required>
                Campus Role
              </FieldLabel>
              <select
                id="signup-role"
                name="role"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as 'student' | 'faculty' | 'staff' }))}
                className="field-control"
              >
                <option value="student">Student</option>
                <option value="faculty">Faculty</option>
                <option value="staff">Staff</option>
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="signup-year" required>
                Year / Designation
              </FieldLabel>
              <input
                id="signup-year"
                name="year_or_role"
                type="text"
                required
                placeholder="e.g. Year 2 B.Tech"
                value={form.year_or_role}
                onChange={(e) => setForm((p) => ({ ...p, year_or_role: e.target.value }))}
                className="field-control"
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="signup-dept" required>
              Department
            </FieldLabel>
            <input
              id="signup-dept"
              name="department"
              type="text"
              required
              placeholder="e.g. Computer Science, Administration"
              value={form.department}
              onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
              className="field-control"
            />
          </div>

          <div>
            <FieldLabel
              htmlFor="signup-password"
              required
              hint="At least 8 characters. Avoid reusing passwords from other sites."
              hintId="signup-pass-hint"
            >
              Password
            </FieldLabel>
            <div className="relative">
              <input
                id="signup-password"
                name="password"
                type={showPass ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                aria-describedby="signup-pass-hint"
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                className="field-control pr-12"
              />
              <button
                type="button"
                aria-pressed={showPass}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                onClick={() => setShowPass((v) => !v)}
                className="ui-icon-btn absolute right-0 top-1/2 -translate-y-1/2 border-0 bg-transparent"
              >
                {showPass ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            <div className="error-msg">Password must be at least 8 characters long.</div>
          </div>

          <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
            Create Account
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-[var(--text-secondary)]">
          Already registered?{' '}
          <Link
            to="/login"
            className="inline-flex min-h-[44px] items-center px-1.5 font-semibold text-[var(--brand-teal)] hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.forgotPassword(email);
      setMessage(res.message);
      setPreviewToken(res.preview_reset_token ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="surface-card rounded-3xl p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-teal-soft)] text-[var(--brand-teal)]">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="type-title text-[var(--text-primary)]">Reset Your Password</h1>
            <p className="text-sm text-[var(--text-secondary)]">We will issue a secure reset link for your account.</p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-[var(--btn-danger-outline-border)] bg-[var(--status-lost-bg)] p-4 text-sm text-[var(--status-lost-fg)]"
          >
            {error}
          </div>
        )}

        {message ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--status-returned-fg)]/30 bg-[var(--status-returned-bg)] p-4 text-sm text-[var(--status-returned-fg)]">
              {message}
            </div>
            {previewToken && (
              <div className="surface-subtle rounded-xl p-4 text-sm">
                <p className="font-bold text-[var(--text-primary)]">Local Preview Reset Link</p>
                <p className="mt-1 text-[var(--text-secondary)]">
                  In production this is emailed via SMTP. Click below to open the reset page now:
                </p>
                <Link
                  to={`/reset-password?token=${encodeURIComponent(previewToken)}`}
                  className="ui-btn ui-btn-primary mt-3"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" /> Continue to Reset Password
                </Link>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <FieldLabel htmlFor="forgot-email" required>
                College Email
              </FieldLabel>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-control"
              />
            </div>
            <Button type="submit" variant="navy" size="lg" loading={busy} className="w-full">
              Send Reset Link
            </Button>
          </form>
        )}

        <p className="mt-4 text-center text-sm text-[var(--text-secondary)]">
          <Link
            to="/login"
            className="inline-flex min-h-[44px] items-center px-2 font-semibold text-[var(--brand-teal)] hover:underline"
          >
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [token, setToken] = useState(params.get('token') || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.resetPassword(token, password);
      showToast({ title: 'Password reset', description: res.message, tone: 'success' });
      navigate('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="surface-card rounded-3xl p-6 sm:p-8">
        <h1 className="type-title text-[var(--text-primary)]">Choose a New Password</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Enter at least 8 characters for your updated password.</p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--btn-danger-outline-border)] bg-[var(--status-lost-bg)] p-4 text-sm text-[var(--status-lost-fg)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {!params.get('token') && (
            <div>
              <FieldLabel htmlFor="reset-token" required>
                Reset Token
              </FieldLabel>
              <input
                id="reset-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="field-control font-mono-code text-sm"
              />
            </div>
          )}

          <div>
            <FieldLabel htmlFor="reset-pass" required>
              New Password
            </FieldLabel>
            <input
              id="reset-pass"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field-control"
            />
          </div>

          <div>
            <FieldLabel htmlFor="reset-confirm" required>
              Confirm New Password
            </FieldLabel>
            <input
              id="reset-confirm"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="field-control"
            />
          </div>

          <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
            Save New Password
          </Button>
        </form>
      </div>
    </div>
  );
}
