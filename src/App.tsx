/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingPage } from './components/landing/LandingPage';
import {
  AdminProvisionView,
  ForgotPasswordView,
  PendingApprovalView,
  ResetPasswordView,
  RoleSignInView,
  RoleSignUpView,
  VerifyEmailView,
} from './components/auth/AuthPortals';
import { AdminDashboard } from './components/dashboard/AdminDashboard';
import { MemberDashboard } from './components/dashboard/MemberDashboard';
import { ReviewerDashboard } from './components/dashboard/ReviewerDashboard';
import { LeadDashboard } from './components/dashboard/LeadDashboard';
import { ROLE_META, type Role } from './shared/types';

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: Role[];
  children: React.ReactNode;
}) {
  const { user, loading, navigate } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090B10] text-sm text-[#A5B0C0]">
        Verifying secure session…
      </div>
    );
  }

  if (!user) {
    const fallbackSignIn = ROLE_META[allowedRoles[0]].signInPath;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#090B10] px-6 text-center">
        <h1 className="font-display text-2xl font-bold text-[#F5F7FA]">Authentication Required</h1>
        <p className="mt-2 max-w-md text-sm text-[#A5B0C0]">
          Sign in with an approved, verified account to access this workspace.
        </p>
        <button
          type="button"
          onClick={() => navigate(fallbackSignIn)}
          className="mt-6 rounded-lg bg-[#FF762E] px-5 py-2.5 text-sm font-semibold text-[#090B10]"
        >
          Go to {ROLE_META[allowedRoles[0]].label} Sign In
        </button>
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#090B10] px-6 text-center">
        <h1 className="font-display text-2xl font-bold text-[#F5F7FA]">Unauthorized Access</h1>
        <p className="mt-2 max-w-md text-sm text-[#A5B0C0]">
          Your server-assigned role ({ROLE_META[user.role].label}) does not permit access to this route.
        </p>
        <button
          type="button"
          onClick={() => navigate(ROLE_META[user.role].dashboardPath)}
          className="mt-6 rounded-lg bg-[#438BFF] px-5 py-2.5 text-sm font-semibold text-[#090B10]"
        >
          Open My Workspace
        </button>
      </div>
    );
  }

  return <>{children}</>;
}

function IdeoraRouter() {
  const { currentPath } = useAuth();
  const pathname = currentPath.split('?')[0].replace(/\/$/, '') || '/';

  // Public authentication routes (all 4 role-specific portals + lifecycle routes)
  if (pathname === '/auth/admin/signin') return <RoleSignInView role="ADMIN" />;
  if (pathname === '/auth/admin/provision') return <AdminProvisionView />;
  if (pathname === '/auth/member/signin' || pathname === '/auth/signin') return <RoleSignInView role="MEMBER" />;
  if (pathname === '/auth/reviewer/signin') return <RoleSignInView role="REVIEWER" />;
  if (pathname === '/auth/project-lead/signin') return <RoleSignInView role="PROJECT_LEAD" />;

  if (pathname === '/auth/member/signup' || pathname === '/auth/register/member') {
    return <RoleSignUpView role="MEMBER" />;
  }
  if (pathname === '/auth/reviewer/signup' || pathname === '/auth/register/reviewer') {
    return <RoleSignUpView role="REVIEWER" />;
  }
  if (pathname === '/auth/project-lead/signup' || pathname === '/auth/register/project-lead') {
    return <RoleSignUpView role="PROJECT_LEAD" />;
  }

  if (pathname === '/auth/verify-email') return <VerifyEmailView />;
  if (pathname === '/auth/pending-approval') return <PendingApprovalView />;
  if (pathname === '/auth/forgot-password') return <ForgotPasswordView />;
  if (pathname === '/auth/reset-password') return <ResetPasswordView />;

  // Protected role-specific dashboards
  if (pathname.startsWith('/admin')) {
    return (
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <AdminDashboard />
      </ProtectedRoute>
    );
  }
  if (pathname.startsWith('/member')) {
    return (
      <ProtectedRoute allowedRoles={['MEMBER', 'ADMIN']}>
        <MemberDashboard />
      </ProtectedRoute>
    );
  }
  if (pathname.startsWith('/reviewer')) {
    return (
      <ProtectedRoute allowedRoles={['REVIEWER', 'ADMIN']}>
        <ReviewerDashboard />
      </ProtectedRoute>
    );
  }
  if (pathname.startsWith('/lead')) {
    return (
      <ProtectedRoute allowedRoles={['PROJECT_LEAD', 'ADMIN']}>
        <LeadDashboard />
      </ProtectedRoute>
    );
  }

  return <LandingPage />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <IdeoraRouter />
      </AuthProvider>
    </MotionConfig>
  );
}
