import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  MailCheck,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import {
  DEPARTMENTS,
  IDEA_CATEGORIES,
  ROLE_META,
  type Role,
} from '../../shared/types';
import { BrandMark } from '../ui/BrandMark';
import { PasswordInput } from '../ui/PasswordInput';

function AuthPortalShell({
  role,
  title,
  subtitle,
  children,
}: {
  role?: Role;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const { navigate } = useAuth();
  const accent = role ? ROLE_META[role].accent : '#FF762E';

  const bgClass =
    role === 'ADMIN'
      ? 'auth-gradient-admin'
      : role === 'MEMBER'
        ? 'auth-gradient-member'
        : role === 'REVIEWER'
          ? 'auth-gradient-reviewer'
          : role === 'PROJECT_LEAD'
            ? 'auth-gradient-lead'
            : 'auth-gradient-default';

  return (
    <div className={`min-h-screen ${bgClass} text-[#F5F7FA]`}>
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-8">
        <header className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 whitespace-nowrap"
          >
            <BrandMark size={24} />
            <span className="font-display text-base font-bold tracking-tight text-[#F5F7FA]">
              IDEORA
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[#A5B0C0] transition-colors hover:text-[#F5F7FA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to overview
          </button>
        </header>

        <main className="mx-auto my-auto w-full max-w-lg py-10">
          {/* Role Portal Switcher */}
          <div className="mb-6 grid grid-cols-4 gap-1 rounded-lg border border-[#293548] bg-[#0D1320] p-1">
            {(['ADMIN', 'MEMBER', 'REVIEWER', 'PROJECT_LEAD'] as Role[]).map((r) => {
              const meta = ROLE_META[r];
              const active = role === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => navigate(meta.signInPath)}
                  className={`truncate rounded-md px-2 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#192333] text-[#F5F7FA]'
                      : 'text-[#A5B0C0] hover:text-[#F5F7FA]'
                  }`}
                  style={active ? { boxShadow: `inset 0 -2px 0 ${meta.accent}` } : undefined}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-xl border border-[#293548] bg-[#111722]/95 p-6 shadow-2xl backdrop-blur-md sm:p-8"
          >
            <div className="mb-6">
              {role && (
                <p className="text-xs font-semibold" style={{ color: accent }}>
                  {ROLE_META[role].label} Authentication
                </p>
              )}
              <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#F5F7FA]">
                {title}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[#A5B0C0]">{subtitle}</p>
            </div>

            {children}
          </motion.div>

          <p className="mt-6 text-center text-xs text-[#7C8AA0]">
            Protected by rolling 5-attempt / 60s rate limits · HttpOnly server-managed sessions
          </p>
        </main>
      </div>
    </div>
  );
}

export function RoleSignInView({ role }: { role: Role }) {
  const { navigate, refreshUser, showAlert, showToast, systemStatus } = useAuth();
  const meta = ROLE_META[role];

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setInlineError('');
    setSubmitting(true);

    const res = await apiRequest<{
      mfaRequired?: boolean;
      redirectPath?: string;
      portalMismatchNotice?: string;
    }>('/api/auth/login', {
      method: 'POST',
      body: {
        email,
        password,
        rememberMe,
        expectedPortalRole: role,
        mfaCode: mfaRequired ? mfaCode : undefined,
      },
    });

    setSubmitting(false);

    if (res.data.mfaRequired) {
      setMfaRequired(true);
      if (res.data.code === 'MFA_INVALID') {
        setInlineError(res.data.message || 'Invalid authenticator code.');
      }
      return;
    }

    if (res.ok && res.data.success) {
      await refreshUser();
      if (res.data.portalMismatchNotice) {
        showToast('Role Verified', res.data.portalMismatchNotice, 'info');
      } else {
        showToast('Signed in', 'Secure server-managed session established.', 'success');
      }
      navigate(res.data.redirectPath || meta.dashboardPath);
      return;
    }

    const code = res.data.code || 'UNEXPECTED_SERVER_ERROR';
    const message = res.data.message || 'Authentication failed.';

    if (res.status === 429 || code === 'AUTH_RATE_LIMITED') {
      showAlert({
        type: 'TOO_MANY_ATTEMPTS',
        title: 'Too Many Sign-In Attempts',
        message,
        severity: 'warning',
        code: 'AUTH_RATE_LIMITED',
        retryAfterSeconds: res.data.retryAfterSeconds ?? 60,
        manualDismiss: true,
      });
    } else if (code === 'EMAIL_NOT_VERIFIED') {
      showAlert({
        type: 'EMAIL_NOT_VERIFIED',
        title: 'Email Verification Required',
        message,
        severity: 'warning',
        code,
        actionLabel: 'Resend Verification',
        actionPath: '/auth/verify-email',
      });
    } else if (code === 'ACCOUNT_PENDING_APPROVAL') {
      showAlert({
        type: 'ACCOUNT_PENDING_APPROVAL',
        title: 'Account Pending Admin Approval',
        message,
        severity: 'info',
        code,
        actionLabel: 'View Status Info',
        actionPath: '/auth/pending-approval',
      });
    } else if (code === 'ACCOUNT_REJECTED') {
      showAlert({
        type: 'ACCOUNT_REJECTED',
        title: 'Access Request Rejected',
        message,
        severity: 'error',
        code,
      });
    } else if (code === 'ACCOUNT_SUSPENDED') {
      showAlert({
        type: 'ACCOUNT_SUSPENDED',
        title: 'Account Suspended',
        message,
        severity: 'error',
        code,
      });
    } else {
      setInlineError(message);
      showAlert({
        type: 'INVALID_CREDENTIALS',
        title: 'Invalid Credentials',
        message,
        severity: 'error',
        code,
      });
    }
  };

  return (
    <AuthPortalShell
      role={role}
      title={`${meta.label} Sign In`}
      subtitle={meta.description}
    >
      {role === 'ADMIN' && systemStatus && !systemStatus.adminProvisioned && (
        <div className="mb-5 rounded-lg border border-[#FF762E]/40 bg-[#FF762E]/10 p-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF762E]" />
            <div className="text-xs leading-relaxed text-[#F5F7FA]">
              <p className="font-semibold">Initial Administrator Not Yet Provisioned</p>
              <p className="mt-1 text-[#A5B0C0]">
                No administrator password is hardcoded. Claim the first administrator account securely once to manage approvals, roles, and invitations.
              </p>
              <button
                type="button"
                onClick={() => navigate('/auth/admin/provision')}
                className="mt-2.5 inline-flex items-center gap-1.5 font-semibold text-[#FF762E] hover:underline"
              >
                Open First-Run Admin Setup
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="signin-email" className="block text-sm font-medium text-[#F5F7FA]">
            Official Email
          </label>
          <input
            id="signin-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA] placeholder-[#6B7A90] focus:border-[#438BFF] focus:outline-none"
          />
        </div>

        <PasswordInput
          id="signin-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          placeholder="Enter your passphrase"
          accentColor={meta.accent}
        />

        {mfaRequired && (
          <div className="space-y-1.5 rounded-lg border border-[#293548] bg-[#0D1320] p-4">
            <label htmlFor="mfa-code" className="flex items-center gap-2 text-sm font-medium text-[#F5F7FA]">
              <KeyRound className="h-4 w-4 text-[#FF762E]" />
              Authenticator or Recovery Code
            </label>
            <input
              id="mfa-code"
              type="text"
              required
              autoFocus
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              placeholder="123456 or XXXXX-XXXXX"
              className="w-full rounded-lg border border-[#293548] bg-[#111722] px-3.5 py-2 font-mono text-sm text-[#F5F7FA] focus:border-[#FF762E] focus:outline-none"
            />
          </div>
        )}

        <div className="flex items-center justify-between text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 text-[#A5B0C0]">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-[#293548] bg-[#0D1320]"
            />
            Keep signed in (7 days)
          </label>
          <button
            type="button"
            onClick={() => navigate('/auth/forgot-password')}
            className="font-medium text-[#A5B0C0] hover:text-[#F5F7FA]"
          >
            Forgot password?
          </button>
        </div>

        {inlineError && (
          <p role="alert" className="text-xs text-[#EF4444]">
            {inlineError}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-[#090B10] transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: meta.accent }}
        >
          {submitting ? 'Verifying credentials…' : `Sign In as ${meta.shortLabel}`}
        </button>
      </form>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#293548] pt-5 text-xs text-[#A5B0C0]">
        {meta.signUpPath ? (
          <>
            <span>Need an account?</span>
            <button
              type="button"
              onClick={() => navigate(meta.signUpPath!)}
              className="font-semibold hover:underline"
              style={{ color: meta.accent }}
            >
              {role === 'MEMBER' ? 'Request Member Access' : `Register as ${meta.shortLabel}`}
            </button>
          </>
        ) : (
          <>
            <span>No public admin signup.</span>
            <button
              type="button"
              onClick={() => navigate('/auth/admin/provision')}
              className="font-semibold text-[#FF762E] hover:underline"
            >
              Provisioning Portal
            </button>
          </>
        )}
      </div>
    </AuthPortalShell>
  );
}

export function AdminProvisionView() {
  const { navigate, refreshUser, refreshSystemStatus, systemStatus, showAlert, showToast } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('Tech Dastak');
  const [provisioningToken, setProvisioningToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const isFirstRun = Boolean(systemStatus && !systemStatus.adminProvisioned && !systemStatus.adminProvisioningTokenRequired);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setSubmitting(true);

    const res = await apiRequest('/api/auth/admin/provision', {
      method: 'POST',
      body: { fullName, email, organization, provisioningToken, password, confirmPassword },
    });
    setSubmitting(false);

    if (res.ok && res.data.success) {
      await Promise.all([refreshUser(), refreshSystemStatus()]);
      showToast('Admin Provisioned', 'Enable MFA immediately in your Security Center.', 'success');
      navigate('/admin/dashboard');
      return;
    }

    if (res.data.fieldErrors) setFieldErrors(res.data.fieldErrors);
    showAlert({
      type: res.status === 403 ? 'UNAUTHORIZED_ACCESS' : 'INVALID_CREDENTIALS',
      title: 'Provisioning Rejected',
      message: res.data.message || 'Unable to provision administrator account.',
      severity: 'error',
      code: res.data.code,
    });
  };

  return (
    <AuthPortalShell
      role="ADMIN"
      title={isFirstRun ? 'Claim First Administrator' : 'Admin Provisioning'}
      subtitle={
        isFirstRun
          ? 'This one-time bootstrap locks permanently after creating the initial Administrator account.'
          : 'Requires an environment provisioning secret or a valid single-use Admin invitation token.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="adm-name" className="block text-sm font-medium text-[#F5F7FA]">
            Full Name
          </label>
          <input
            id="adm-name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name"
            className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
          />
          {fieldErrors.fullName && <p className="text-xs text-[#EF4444]">{fieldErrors.fullName}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="adm-email" className="block text-sm font-medium text-[#F5F7FA]">
              Official Email
            </label>
            <input
              id="adm-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@company.com"
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
            />
            {fieldErrors.email && <p className="text-xs text-[#EF4444]">{fieldErrors.email}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="adm-org" className="block text-sm font-medium text-[#F5F7FA]">
              Organization
            </label>
            <input
              id="adm-org"
              required
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
            />
          </div>
        </div>

        {!isFirstRun && (
          <div className="space-y-1.5">
            <label htmlFor="adm-token" className="block text-sm font-medium text-[#F5F7FA]">
              Provisioning or Admin Invitation Token
            </label>
            <input
              id="adm-token"
              required
              value={provisioningToken}
              onChange={(e) => setProvisioningToken(e.target.value)}
              placeholder="IDR-ADM-XXXX-XXXX-XXXX"
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 font-mono text-sm text-[#F5F7FA]"
            />
          </div>
        )}

        <PasswordInput
          id="adm-password"
          label="Administrator Passphrase"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          showStrength
          accentColor="#FF762E"
          contextHints={[email.split('@')[0] || '', 'ideora', 'techdastak']}
          error={fieldErrors.password}
        />

        <PasswordInput
          id="adm-confirm"
          label="Confirm Passphrase"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
          placeholder="Re-enter passphrase"
          error={fieldErrors.confirmPassword}
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-[#FF762E] px-4 py-2.5 text-sm font-semibold text-[#090B10] hover:bg-[#ff8a4d] disabled:opacity-50"
        >
          {submitting ? 'Provisioning securely…' : isFirstRun ? 'Claim Administrator Access' : 'Provision Administrator'}
        </button>
      </form>
    </AuthPortalShell>
  );
}

export function RoleSignUpView({ role }: { role: 'MEMBER' | 'REVIEWER' | 'PROJECT_LEAD' }) {
  const { navigate, showAlert } = useAuth();
  const meta = ROLE_META[role];

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [department, setDepartment] = useState<string>(DEPARTMENTS[0]);
  const [skills, setSkills] = useState('');
  const [areasOfInterest, setAreasOfInterest] = useState('');
  const [expertise, setExpertise] = useState('');
  const [evaluationCategories, setEvaluationCategories] = useState<string[]>([IDEA_CATEGORIES[0]]);
  const [projectExperience, setProjectExperience] = useState('');
  const [invitationToken, setInvitationToken] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    email: string;
    message: string;
    previewVerificationPath?: string;
    emailDeliveryMode?: string;
  } | null>(null);

  const toggleEvalCategory = (cat: string) => {
    setEvaluationCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setSubmitting(true);

    const endpoint =
      role === 'MEMBER'
        ? '/api/auth/register/member'
        : role === 'REVIEWER'
        ? '/api/auth/register/reviewer'
        : '/api/auth/register/project-lead';

    const payload =
      role === 'MEMBER'
        ? { fullName, email, password, confirmPassword, department, skills, areasOfInterest, privacyAccepted }
        : role === 'REVIEWER'
        ? {
            fullName,
            email,
            password,
            confirmPassword,
            expertise,
            technicalSkills: skills,
            evaluationCategories,
            invitationToken,
          }
        : {
            fullName,
            email,
            password,
            confirmPassword,
            department,
            professionalSkills: skills,
            projectExperience,
            invitationToken,
          };

    const res = await apiRequest<{
      email?: string;
      previewVerificationPath?: string;
      emailDeliveryMode?: string;
    }>(endpoint, { method: 'POST', body: payload });

    setSubmitting(false);

    if (res.ok && res.data.success) {
      setSubmittedResult({
        email,
        message: res.data.message || 'Verification link sent.',
        previewVerificationPath: res.data.previewVerificationPath,
        emailDeliveryMode: res.data.emailDeliveryMode,
      });
      return;
    }

    if (res.data.fieldErrors) setFieldErrors(res.data.fieldErrors);
    showAlert({
      type: res.status === 403 ? 'UNAUTHORIZED_ACCESS' : 'INVALID_CREDENTIALS',
      title: 'Registration Could Not Complete',
      message: res.data.message || 'Review the highlighted fields and try again.',
      severity: 'error',
      code: res.data.code,
    });
  };

  if (submittedResult) {
    return (
      <AuthPortalShell
        role={role}
        title="Verify Your Email Address"
        subtitle="Stage 1 of 2: Email ownership confirmation before Administrator review."
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-[#293548] bg-[#0D1320] p-4">
            <MailCheck className="mt-0.5 h-5 w-5 shrink-0" style={{ color: meta.accent }} />
            <div className="text-sm">
              <p className="font-semibold text-[#F5F7FA]">Account created (Pending Email Verification)</p>
              <p className="mt-1 text-xs leading-relaxed text-[#A5B0C0]">{submittedResult.message}</p>
              <p className="mt-2 font-mono text-xs text-[#F5F7FA]">{submittedResult.email}</p>
            </div>
          </div>

          {submittedResult.previewVerificationPath && (
            <div className="rounded-lg border border-[#39D5D6]/35 bg-[#39D5D6]/10 p-4 text-xs leading-relaxed">
              <p className="font-semibold text-[#F5F7FA]">SMTP Preview Mode Active</p>
              <p className="mt-1 text-[#A5B0C0]">
                No external SMTP host is configured in <code className="font-mono">.env</code>. Use the single-use verification link below to complete Stage 1:
              </p>
              <button
                type="button"
                onClick={() => navigate(submittedResult.previewVerificationPath!)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#39D5D6] px-4 py-2 text-xs font-semibold text-[#090B10]"
              >
                Open Verification Link
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 text-xs text-[#A5B0C0]">
            <button type="button" onClick={() => navigate('/auth/verify-email')} className="hover:text-[#F5F7FA]">
              Resend verification
            </button>
            <button type="button" onClick={() => navigate(meta.signInPath)} className="font-semibold text-[#F5F7FA]">
              Return to Sign In
            </button>
          </div>
        </div>
      </AuthPortalShell>
    );
  }

  return (
    <AuthPortalShell
      role={role}
      title={`${meta.label} Registration`}
      subtitle="Accounts enter Pending Email Verification first, then require independent Administrator approval."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="reg-name" className="block text-sm font-medium text-[#F5F7FA]">
              Full Name
            </label>
            <input
              id="reg-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name"
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
            />
            {fieldErrors.fullName && <p className="text-xs text-[#EF4444]">{fieldErrors.fullName}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reg-email" className="block text-sm font-medium text-[#F5F7FA]">
              Official Email
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
            />
            {fieldErrors.email && <p className="text-xs text-[#EF4444]">{fieldErrors.email}</p>}
          </div>
        </div>

        {(role === 'MEMBER' || role === 'PROJECT_LEAD') && (
          <div className="space-y-1.5">
            <label htmlFor="reg-dept" className="block text-sm font-medium text-[#F5F7FA]">
              Department
            </label>
            <select
              id="reg-dept"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}

        {role === 'REVIEWER' && (
          <div className="space-y-1.5">
            <label htmlFor="reg-expertise" className="block text-sm font-medium text-[#F5F7FA]">
              Primary Expertise
            </label>
            <input
              id="reg-expertise"
              required
              value={expertise}
              onChange={(e) => setExpertise(e.target.value)}
              placeholder="e.g. Cloud Security & Distributed Storage"
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
            />
            {fieldErrors.expertise && <p className="text-xs text-[#EF4444]">{fieldErrors.expertise}</p>}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="reg-skills" className="block text-sm font-medium text-[#F5F7FA]">
            {role === 'REVIEWER' ? 'Technical Skills (comma-separated)' : role === 'PROJECT_LEAD' ? 'Professional Skills (comma-separated)' : 'Skills (comma-separated)'}
          </label>
          <input
            id="reg-skills"
            required
            value={skills}
            onChange={(e) => setSkills(e.target.value)}
            placeholder="TypeScript, Node.js, Security Architecture"
            className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
          />
          {(fieldErrors.skills || fieldErrors.technicalSkills || fieldErrors.professionalSkills) && (
            <p className="text-xs text-[#EF4444]">
              {fieldErrors.skills || fieldErrors.technicalSkills || fieldErrors.professionalSkills}
            </p>
          )}
        </div>

        {role === 'MEMBER' && (
          <div className="space-y-1.5">
            <label htmlFor="reg-interests" className="block text-sm font-medium text-[#F5F7FA]">
              Areas of Interest (comma-separated)
            </label>
            <input
              id="reg-interests"
              required
              value={areasOfInterest}
              onChange={(e) => setAreasOfInterest(e.target.value)}
              placeholder="Developer Tooling, Multi-Tenant SaaS"
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
            />
            {fieldErrors.areasOfInterest && (
              <p className="text-xs text-[#EF4444]">{fieldErrors.areasOfInterest}</p>
            )}
          </div>
        )}

        {role === 'REVIEWER' && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-[#F5F7FA]">Evaluation Categories</p>
            <div className="flex flex-wrap gap-1.5">
              {IDEA_CATEGORIES.map((cat) => {
                const selected = evaluationCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleEvalCategory(cat)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[#9B7BFF] bg-[#9B7BFF]/15 text-[#F5F7FA]'
                        : 'border-[#293548] bg-[#0D1320] text-[#A5B0C0]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {role === 'PROJECT_LEAD' && (
          <div className="space-y-1.5">
            <label htmlFor="reg-exp" className="block text-sm font-medium text-[#F5F7FA]">
              Project Leadership Experience
            </label>
            <textarea
              id="reg-exp"
              required
              rows={3}
              value={projectExperience}
              onChange={(e) => setProjectExperience(e.target.value)}
              placeholder="Summarize delivered engineering programs, team scale, and release milestones."
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
            />
            {fieldErrors.projectExperience && (
              <p className="text-xs text-[#EF4444]">{fieldErrors.projectExperience}</p>
            )}
          </div>
        )}

        {(role === 'REVIEWER' || role === 'PROJECT_LEAD') && (
          <div className="space-y-1.5">
            <label htmlFor="reg-invite" className="block text-sm font-medium text-[#F5F7FA]">
              Invitation Token
            </label>
            <input
              id="reg-invite"
              required
              value={invitationToken}
              onChange={(e) => setInvitationToken(e.target.value)}
              placeholder={role === 'REVIEWER' ? 'IDR-REV-XXXX-XXXX-XXXX' : 'IDR-PLD-XXXX-XXXX-XXXX'}
              className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 font-mono text-sm text-[#F5F7FA]"
            />
            <p className="text-xs text-[#7C8AA0]">
              Issued by an Administrator from the Role & Invitations workspace.
            </p>
            {fieldErrors.invitationToken && (
              <p className="text-xs text-[#EF4444]">{fieldErrors.invitationToken}</p>
            )}
          </div>
        )}

        <PasswordInput
          id="reg-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          showStrength
          accentColor={meta.accent}
          contextHints={[email.split('@')[0] || '', 'ideora', 'techdastak']}
          error={fieldErrors.password}
        />

        <PasswordInput
          id="reg-confirm"
          label="Confirm Password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
          placeholder="Confirm your passphrase"
          error={fieldErrors.confirmPassword}
        />

        {role === 'MEMBER' && (
          <label className="flex items-start gap-2.5 text-xs leading-relaxed text-[#A5B0C0]">
            <input
              type="checkbox"
              checked={privacyAccepted}
              onChange={(e) => setPrivacyAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#293548] bg-[#0D1320]"
            />
            <span>
              I agree to the IDEORA Privacy Policy and understand that email verification and Administrator approval are both required before sign-in.
            </span>
          </label>
        )}
        {fieldErrors.privacyAccepted && (
          <p className="text-xs text-[#EF4444]">{fieldErrors.privacyAccepted}</p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-[#090B10] transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: meta.accent }}
        >
          {submitting ? 'Submitting registration…' : 'Submit Registration Request'}
        </button>
      </form>

      <div className="mt-5 flex items-center justify-between border-t border-[#293548] pt-4 text-xs text-[#A5B0C0]">
        <span>Already approved?</span>
        <button
          type="button"
          onClick={() => navigate(meta.signInPath)}
          className="font-semibold text-[#F5F7FA] hover:underline"
        >
          Sign In
        </button>
      </div>
    </AuthPortalShell>
  );
}

export function VerifyEmailView() {
  const { navigate, showAlert } = useAuth();
  const params = new URLSearchParams(window.location.search);
  const urlToken = params.get('token') || '';

  const [status, setStatus] = useState<'idle' | 'verifying' | 'verified' | 'error'>(
    urlToken ? 'verifying' : 'idle'
  );
  const [message, setMessage] = useState('');
  const [resendEmail, setResendEmail] = useState('');
  const [previewPath, setPreviewPath] = useState<string | undefined>();

  useEffect(() => {
    if (!urlToken) return;
    apiRequest('/api/auth/verify-email', {
      method: 'POST',
      body: { token: urlToken },
    }).then((res) => {
      if (res.ok && res.data.success) {
        setStatus('verified');
        setMessage(res.data.message || 'Email verified.');
      } else {
        setStatus('error');
        setMessage(res.data.message || 'Verification link expired or invalid.');
      }
    });
  }, [urlToken]);

  const handleResend = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ previewVerificationPath?: string }>(
      '/api/auth/resend-verification',
      { method: 'POST', body: { email: resendEmail } }
    );
    if (res.status === 429) {
      showAlert({
        type: 'TOO_MANY_ATTEMPTS',
        title: 'Resend Rate Limited',
        message: res.data.message || 'Please wait before requesting another email.',
        severity: 'warning',
        retryAfterSeconds: res.data.retryAfterSeconds ?? 60,
      });
      return;
    }
    setMessage(res.data.message || 'If eligible, a fresh link was issued.');
    setPreviewPath(res.data.previewVerificationPath);
  };

  return (
    <AuthPortalShell
      title="Email Ownership Verification"
      subtitle="Single-use SHA-256 verified token (15-minute expiration)."
    >
      {status === 'verifying' && (
        <p className="py-6 text-center text-sm text-[#A5B0C0]">Verifying token with server…</p>
      )}

      {status === 'verified' && (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-[#39D5D6]/40 bg-[#39D5D6]/10 p-4">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#39D5D6]" />
            <div className="text-sm">
              <p className="font-semibold text-[#F5F7FA]">Email Verified Successfully</p>
              <p className="mt-1 text-xs leading-relaxed text-[#A5B0C0]">{message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/auth/pending-approval')}
            className="w-full rounded-lg bg-[#39D5D6] px-4 py-2.5 text-sm font-semibold text-[#090B10]"
          >
            View Next Stage: Admin Approval
          </button>
        </div>
      )}

      {(status === 'idle' || status === 'error') && (
        <div className="space-y-5">
          {status === 'error' && (
            <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-xs text-[#F5F7FA]">
              {message}
            </div>
          )}

          <form onSubmit={handleResend} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="resend-email" className="block text-sm font-medium text-[#F5F7FA]">
                Request New Verification Link
              </label>
              <input
                id="resend-email"
                type="email"
                required
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#438BFF] px-4 py-2.5 text-sm font-semibold text-[#090B10]"
            >
              Resend Verification Email
            </button>
          </form>

          {message && status === 'idle' && (
            <p className="text-xs text-[#A5B0C0]">{message}</p>
          )}

          {previewPath && (
            <button
              type="button"
              onClick={() => navigate(previewPath)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#39D5D6]/40 bg-[#39D5D6]/10 px-4 py-2 text-xs font-semibold text-[#39D5D6]"
            >
              Open Dev Preview Verification Link
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </AuthPortalShell>
  );
}

export function PendingApprovalView() {
  const { navigate } = useAuth();
  return (
    <AuthPortalShell
      title="Pending Administrator Approval"
      subtitle="Stage 2 of 2: Independent review before account activation."
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-[#9B7BFF]/40 bg-[#9B7BFF]/10 p-4">
          <Shield className="mt-0.5 h-5 w-5 shrink-0 text-[#9B7BFF]" />
          <div className="text-sm">
            <p className="font-semibold text-[#F5F7FA]">Email Verified · Awaiting Governance Review</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A5B0C0]">
              Your email ownership is confirmed. An authorized Tech Dastak administrator will review your request, confirm your role assignment, and activate your account. Sign-in stays blocked until approval is recorded.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/auth/member/signin')}
          className="w-full rounded-lg border border-[#293548] bg-[#192333] px-4 py-2.5 text-sm font-semibold text-[#F5F7FA] hover:border-[#438BFF]"
        >
          Back to Sign In
        </button>
      </div>
    </AuthPortalShell>
  );
}

export function ForgotPasswordView() {
  const { navigate } = useAuth();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [previewPath, setPreviewPath] = useState<string | undefined>();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ previewResetPath?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
    });
    setMessage(res.data.message || 'If eligible, a reset link has been sent.');
    setPreviewPath(res.data.previewResetPath);
  };

  return (
    <AuthPortalShell
      title="Password Recovery"
      subtitle="Single-use expiring link (15 min). Completing reset revokes all active sessions."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="fp-email" className="block text-sm font-medium text-[#F5F7FA]">
            Official Email
          </label>
          <input
            id="fp-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3.5 py-2.5 text-sm text-[#F5F7FA]"
          />
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-[#FF762E] px-4 py-2.5 text-sm font-semibold text-[#090B10]"
        >
          Send Recovery Link
        </button>
      </form>

      {message && <p className="mt-4 text-xs leading-relaxed text-[#A5B0C0]">{message}</p>}
      {previewPath && (
        <button
          type="button"
          onClick={() => navigate(previewPath)}
          className="mt-3 w-full rounded-lg border border-[#39D5D6]/40 bg-[#39D5D6]/10 px-4 py-2 text-xs font-semibold text-[#39D5D6]"
        >
          Open Preview Reset Link
        </button>
      )}
    </AuthPortalShell>
  );
}

export function ResetPasswordView() {
  const { navigate, showAlert } = useAuth();
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/auth/reset-password', {
      method: 'POST',
      body: { token, password, confirmPassword },
    });
    if (res.ok && res.data.success) {
      showAlert({
        type: 'PASSWORD_RESET_SUCCESSFUL',
        title: 'Password Updated',
        message: res.data.message || 'Sign in with your new passphrase.',
        severity: 'success',
        actionLabel: 'Go to Sign In',
        actionPath: '/auth/member/signin',
      });
      navigate('/auth/member/signin');
    } else {
      showAlert({
        type: 'VERIFICATION_LINK_EXPIRED',
        title: 'Reset Link Invalid',
        message: res.data.message || 'This reset link is invalid or expired.',
        severity: 'error',
      });
    }
  };

  return (
    <AuthPortalShell
      title="Set New Passphrase"
      subtitle="All existing sessions across devices will be revoked after reset."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <PasswordInput
          id="rst-pw"
          label="New Passphrase"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          showStrength
        />
        <PasswordInput
          id="rst-cf"
          label="Confirm Passphrase"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />
        <button
          type="submit"
          className="w-full rounded-lg bg-[#FF762E] px-4 py-2.5 text-sm font-semibold text-[#090B10]"
        >
          Update Password
        </button>
      </form>
    </AuthPortalShell>
  );
}
