import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Check,
  Copy,
  FileText,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  Lightbulb,
  Shield,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, formatBytes, formatDateTime, formatShortDate, statusLabel } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import {
  ROLE_META,
  type AccountApprovalRecord,
  type AuditLogRecord,
  type IdeaSummary,
  type InfrastructureStatus,
  type InvitationSummary,
  type ProjectSummary,
  type PublicUser,
  type Role,
  type SecurityEventRecord,
  type UploadedFileSummary,
} from '../../shared/types';
import { DashboardShell, type NavItem } from './DashboardShell';
import { AccountSecurityPanel } from './AccountSecurityPanel';

interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    verifiedAccounts: number;
    pendingApprovals: number;
    activeProjects: number;
    pendingIdeaDecisions: number;
    securityAlerts: number;
    cleanUploads: number;
    blockedUploads: number;
  };
  roleBreakdown: { role: string; count: number; color: string }[];
  ideaPipeline: { stage: string; count: number }[];
  status: InfrastructureStatus;
  recentAuditLogs: AuditLogRecord[];
  recentSecurityEvents: SecurityEventRecord[];
}

export function AdminDashboard() {
  const { sseVersion, showToast } = useAuth();
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [approvals, setApprovals] = useState<AccountApprovalRecord[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [invitations, setInvitations] = useState<InvitationSummary[]>([]);
  const [ideas, setIdeas] = useState<IdeaSummary[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventRecord[]>([]);
  const [uploads, setUploads] = useState<UploadedFileSummary[]>([]);
  const [auditSearch, setAuditSearch] = useState('');

  // Invite form state
  const [invRole, setInvRole] = useState<Role>('REVIEWER');
  const [invEmail, setInvEmail] = useState('');
  const [invNote, setInvNote] = useState('');
  const [invDays, setInvDays] = useState(7);
  const [createdRawCode, setCreatedRawCode] = useState<string | null>(null);

  // Convert idea modal state
  const [convertingIdea, setConvertingIdea] = useState<IdeaSummary | null>(null);
  const [convertLeadId, setConvertLeadId] = useState('');
  const [convertTargetDate, setConvertTargetDate] = useState(
    new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10)
  );

  // Decision rationale
  const [decisionReason, setDecisionReason] = useState<Record<string, string>>({});
  const [selectedReviewer, setSelectedReviewer] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    const [ov, apr, usr, inv, idRes, prj, aud, sec] = await Promise.all([
      apiRequest<AdminOverviewData>('/api/admin/overview'),
      apiRequest<{ approvals: AccountApprovalRecord[] }>('/api/admin/approvals'),
      apiRequest<{ users: PublicUser[] }>('/api/admin/users'),
      apiRequest<{ invitations: InvitationSummary[] }>('/api/admin/invitations'),
      apiRequest<{ ideas: IdeaSummary[] }>('/api/ideas'),
      apiRequest<{ projects: ProjectSummary[] }>('/api/projects'),
      apiRequest<{ logs: AuditLogRecord[] }>(
        `/api/admin/audit-logs${auditSearch ? `?search=${encodeURIComponent(auditSearch)}` : ''}`
      ),
      apiRequest<{ events: SecurityEventRecord[]; uploads: UploadedFileSummary[] }>(
        '/api/admin/security-events'
      ),
    ]);

    if (ov.ok) setOverview(ov.data as AdminOverviewData);
    if (apr.ok && apr.data.approvals) setApprovals(apr.data.approvals);
    if (usr.ok && usr.data.users) setUsers(usr.data.users);
    if (inv.ok && inv.data.invitations) setInvitations(inv.data.invitations);
    if (idRes.ok && idRes.data.ideas) setIdeas(idRes.data.ideas);
    if (prj.ok && prj.data.projects) setProjects(prj.data.projects);
    if (aud.ok && aud.data.logs) setAuditLogs(aud.data.logs);
    if (sec.ok) {
      setSecurityEvents(sec.data.events || []);
      setUploads(sec.data.uploads || []);
    }
  }, [auditSearch]);

  useEffect(() => {
    loadAll();
  }, [loadAll, sseVersion]);

  const pendingApprovalsCount = approvals.filter((a) => !a.decision).length;

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'approvals', label: 'Approvals', Icon: UserCheck, badge: pendingApprovalsCount },
    { id: 'users', label: 'Users & Roles', Icon: Users },
    { id: 'ideas', label: 'Idea Governance', Icon: Lightbulb },
    { id: 'projects', label: 'Projects', Icon: FolderKanban },
    { id: 'audit', label: 'Audit Logs', Icon: FileText },
    { id: 'security', label: 'Security Center', Icon: Shield },
    { id: 'mfa', label: 'Account & MFA', Icon: KeyRound },
  ];

  const handleApprove = async (id: string, assignedRole: Role) => {
    const res = await apiRequest(`/api/admin/approvals/${id}/approve`, {
      method: 'POST',
      body: { assignedRole, reason: 'Identity and email ownership confirmed by administrator.' },
    });
    if (res.ok) {
      showToast('Account Approved', res.data.message || 'User activated.', 'success');
      loadAll();
    } else {
      showToast('Approval Blocked', res.data.message || 'Action denied.', 'error');
    }
  };

  const handleReject = async (id: string) => {
    const res = await apiRequest(`/api/admin/approvals/${id}/reject`, {
      method: 'POST',
      body: { reason: 'Insufficient internal verification details.' },
    });
    if (res.ok) {
      showToast('Account Rejected', res.data.message || 'Request declined.', 'info');
      loadAll();
    }
  };

  const handleCreateInvitation = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ rawCode: string }>('/api/admin/invitations', {
      method: 'POST',
      body: { role: invRole, invitedEmail: invEmail || undefined, note: invNote, maxUses: 1, expiresInDays: invDays },
    });
    if (res.ok && res.data.rawCode) {
      setCreatedRawCode(res.data.rawCode);
      setInvEmail('');
      setInvNote('');
      showToast('Invitation Issued', 'Copy the token now — only its hash is persisted.', 'success');
      loadAll();
    } else {
      showToast('Error', res.data.message || 'Could not issue invitation.', 'error');
    }
  };

  const handleAssignRole = async (userId: string, role: Role) => {
    const res = await apiRequest(`/api/admin/users/${userId}/assign-role`, {
      method: 'POST',
      body: { role, reason: 'Role updated via Admin Governance console.' },
    });
    if (res.ok) {
      showToast('Role Updated', `Assigned ${ROLE_META[role].label}.`, 'success');
      loadAll();
    } else {
      showToast('Role Change Blocked', res.data.message || 'Denied.', 'error');
    }
  };

  const handleToggleSuspend = async (u: PublicUser) => {
    const endpoint =
      u.accountStatus === 'SUSPENDED'
        ? `/api/admin/users/${u.id}/activate`
        : `/api/admin/users/${u.id}/suspend`;
    const res = await apiRequest(endpoint, { method: 'POST' });
    if (res.ok) {
      showToast('Status Updated', `${u.fullName} updated.`, 'info');
      loadAll();
    } else {
      showToast('Error', res.data.message || 'Failed.', 'error');
    }
  };

  const handleIdeaDecision = async (ideaId: string, decision: 'APPROVED' | 'REJECTED' | 'CHANGES_REQUESTED') => {
    const reason = (decisionReason[ideaId] || '').trim() || `Governance decision: ${statusLabel(decision)}.`;
    const res = await apiRequest(`/api/admin/ideas/${ideaId}/decision`, {
      method: 'POST',
      body: { decision, reason },
    });
    if (res.ok) {
      showToast('Decision Recorded', `Idea marked ${statusLabel(decision)}.`, 'success');
      loadAll();
    } else {
      showToast('Decision Error', res.data.message || 'Failed.', 'error');
    }
  };

  const handleAssignReviewer = async (ideaId: string) => {
    const reviewerId = selectedReviewer[ideaId];
    if (!reviewerId) return;
    const res = await apiRequest(`/api/admin/ideas/${ideaId}/assign-reviewer`, {
      method: 'POST',
      body: { reviewerId },
    });
    if (res.ok) {
      showToast('Reviewer Assigned', 'Idea added to reviewer queue.', 'success');
      loadAll();
    } else {
      showToast('Error', res.data.message || 'Failed.', 'error');
    }
  };

  const handleConvertToProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!convertingIdea) return;
    const res = await apiRequest(`/api/admin/ideas/${convertingIdea.id}/convert-to-project`, {
      method: 'POST',
      body: { projectLeadId: convertLeadId, targetDate: convertTargetDate },
    });
    if (res.ok) {
      showToast('Project Created', `"${convertingIdea.title}" converted into active project.`, 'success');
      setConvertingIdea(null);
      loadAll();
    } else {
      showToast('Conversion Blocked', res.data.message || 'Failed.', 'error');
    }
  };

  const reviewersList = users.filter((u) => (u.role === 'REVIEWER' || u.role === 'ADMIN') && u.accountStatus === 'ACTIVE');
  const leadsList = users.filter((u) => (u.role === 'PROJECT_LEAD' || u.role === 'ADMIN') && u.accountStatus === 'ACTIVE');

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      pageTitle="Administrator Governance"
      pageSubtitle="Account approvals, RBAC policies, idea decisions, and security telemetry"
    >
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total Accounts', value: overview.kpis.totalUsers, note: `${overview.kpis.verifiedAccounts} email verified` },
              { label: 'Pending Approvals', value: overview.kpis.pendingApprovals, note: 'Awaiting review', accent: '#FF762E' },
              { label: 'Active Projects', value: overview.kpis.activeProjects, note: `${overview.kpis.pendingIdeaDecisions} ideas awaiting decision` },
              { label: 'Security Alerts', value: overview.kpis.securityAlerts, note: `${overview.kpis.blockedUploads} uploads blocked`, accent: '#EF4444' },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[#293548] bg-[#111722] p-5">
                <p className="text-xs text-[#A5B0C0]">{k.label}</p>
                <p
                  className="mt-2 font-mono text-3xl font-semibold tabular-nums"
                  style={{ color: k.accent || '#F5F7FA' }}
                >
                  {k.value}
                </p>
                <p className="mt-1 text-xs text-[#7C8AA0]">{k.note}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                Idea Governance Pipeline
              </h2>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.ideaPipeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#293548" vertical={false} />
                    <XAxis dataKey="stage" stroke="#A5B0C0" fontSize={12} tickLine={false} />
                    <YAxis stroke="#A5B0C0" fontSize={12} allowDecimals={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ background: '#0D1320', border: '1px solid #293548', borderRadius: 8, color: '#F5F7FA' }}
                    />
                    <Bar dataKey="count" fill="#FF762E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                Accounts by Assigned Role
              </h2>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.roleBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#293548" vertical={false} />
                    <XAxis dataKey="role" stroke="#A5B0C0" fontSize={12} tickLine={false} />
                    <YAxis stroke="#A5B0C0" fontSize={12} allowDecimals={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ background: '#0D1320', border: '1px solid #293548', borderRadius: 8, color: '#F5F7FA' }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {overview.roleBreakdown.map((entry) => (
                        <Cell key={entry.role} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#293548] bg-[#111722]">
            <div className="border-b border-[#293548] px-6 py-4">
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                Recent Audit Trail
              </h2>
            </div>
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#293548] bg-[#0D1320] text-[#A5B0C0]">
                <tr>
                  <th className="px-6 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Outcome</th>
                  <th className="px-6 py-3 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#293548]">
                {overview.recentAuditLogs.slice(0, 6).map((log) => (
                  <tr key={log.id} className="hover:bg-[#192333]/40">
                    <td className="px-6 py-3 font-mono text-[#F5F7FA]">{log.action}</td>
                    <td className="px-4 py-3 text-[#A5B0C0]">{log.actorName} ({log.actorRole})</td>
                    <td className="px-4 py-3 font-mono text-[#A5B0C0]">{log.targetId}</td>
                    <td className="px-4 py-3 font-medium" style={{ color: log.outcome === 'SUCCESS' ? '#39D5D6' : '#EF4444' }}>
                      {log.outcome}
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-[#A5B0C0] tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'approvals' && (
        <div className="space-y-4">
          {approvals.length === 0 ? (
            <div className="rounded-xl border border-[#293548] bg-[#111722] p-10 text-center">
              <UserCheck className="mx-auto h-7 w-7 text-[#A5B0C0]" />
              <p className="mt-3 text-sm font-semibold text-[#F5F7FA]">Approval queue is clear</p>
              <p className="mt-1 text-xs text-[#A5B0C0]">
                New applicants who complete Stage 1 email ownership verification will appear here for independent confirmation.
              </p>
            </div>
          ) : (
            approvals.map((apr) => (
              <div key={apr.id} className="rounded-xl border border-[#293548] bg-[#111722] p-6">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-semibold text-[#F5F7FA]">
                      {apr.applicantName}
                    </h3>
                    <p className="font-mono text-xs text-[#A5B0C0]">
                      {apr.applicantEmail} · Requested {ROLE_META[apr.requestedRole].label} ·{' '}
                      {apr.emailVerified ? 'Email Verified' : 'Email Unverified'}
                    </p>
                    <p className="text-xs text-[#7C8AA0]">
                      {apr.department || 'Tech Dastak'} · Registered {formatDateTime(apr.createdAt)}
                      {apr.invitationUsed ? ` · Invitation ${apr.invitationCodeMasked || 'used'}` : ''}
                    </p>
                  </div>

                  {!apr.decision ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApprove(apr.id, apr.requestedRole)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#39D5D6] px-3.5 py-2 text-xs font-semibold text-[#090B10]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve as {ROLE_META[apr.requestedRole].shortLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(apr.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#EF4444]/50 px-3.5 py-2 text-xs font-semibold text-[#EF4444] hover:bg-[#EF4444]/10"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  ) : (
                    <div className="text-right text-xs">
                      <p className="font-semibold text-[#39D5D6]">{statusLabel(apr.decision)}</p>
                      <p className="text-[#7C8AA0]">
                        by {apr.reviewedByName || 'Admin'} · {formatShortDate(apr.reviewedAt)}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-6">
          {/* Issue Privileged Invitation Token */}
          <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
            <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
              Issue Single-Use Invitation Token
            </h2>
            <p className="mt-1 text-xs text-[#A5B0C0]">
              Required for Reviewer, Project Lead, and additional Administrator provisioning. Only the SHA-256 hash is saved.
            </p>
            <form onSubmit={handleCreateInvitation} className="mt-4 grid gap-3 md:grid-cols-5">
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as Role)}
                className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA]"
              >
                <option value="REVIEWER">Reviewer</option>
                <option value="PROJECT_LEAD">Project Lead</option>
                <option value="ADMIN">Administrator</option>
                <option value="MEMBER">Member</option>
              </select>
              <input
                type="email"
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="Bind to email (optional)"
                className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA]"
              />
              <input
                value={invNote}
                onChange={(e) => setInvNote(e.target.value)}
                placeholder="Note (e.g. Q1 Security)"
                className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA]"
              />
              <input
                type="number"
                min={1}
                max={30}
                value={invDays}
                onChange={(e) => setInvDays(Number(e.target.value))}
                className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 font-mono text-sm text-[#F5F7FA]"
                aria-label="Expiry days"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#FF762E] px-4 py-2 text-sm font-semibold text-[#090B10]"
              >
                Generate Token
              </button>
            </form>

            {createdRawCode && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#39D5D6]/40 bg-[#39D5D6]/10 px-4 py-3">
                <div>
                  <p className="text-xs font-medium text-[#A5B0C0]">New invitation token (copy now):</p>
                  <p className="font-mono text-sm font-bold text-[#F5F7FA]">{createdRawCode}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(createdRawCode);
                    showToast('Copied', 'Invitation token copied to clipboard.', 'info');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#39D5D6] px-3 py-1.5 text-xs font-semibold text-[#090B10]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
              </div>
            )}

            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-[#293548] text-[#A5B0C0]">
                  <tr>
                    <th className="py-2 pr-4">Masked Code</th>
                    <th className="py-2 px-3">Role</th>
                    <th className="py-2 px-3">Usage</th>
                    <th className="py-2 px-3">Expires</th>
                    <th className="py-2 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#293548]">
                  {invitations.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-2.5 pr-4 font-mono text-[#F5F7FA]">{inv.codeMasked}</td>
                      <td className="py-2.5 px-3" style={{ color: ROLE_META[inv.role].accent }}>
                        {ROLE_META[inv.role].shortLabel}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#A5B0C0] tabular-nums">
                        {inv.usedCount}/{inv.maxUses}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[#A5B0C0] tabular-nums">
                        {formatShortDate(inv.expiresAt)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        {inv.revokedAt ? (
                          <span className="text-[#7C8AA0]">Revoked</span>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/admin/invitations/${inv.id}`, { method: 'DELETE' });
                              loadAll();
                            }}
                            className="text-[#EF4444] hover:underline"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Users Directory */}
          <div className="overflow-x-auto rounded-xl border border-[#293548] bg-[#111722]">
            <div className="border-b border-[#293548] px-6 py-4">
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                Organization Accounts
              </h2>
            </div>
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-[#293548] bg-[#0D1320] text-[#A5B0C0]">
                <tr>
                  <th className="px-6 py-3">User</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">MFA</th>
                  <th className="px-4 py-3">Assigned Role</th>
                  <th className="px-6 py-3 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#293548]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-6 py-3">
                      <p className="font-medium text-[#F5F7FA]">{u.fullName}</p>
                      <p className="font-mono text-[11px] text-[#A5B0C0]">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-[#A5B0C0]">{statusLabel(u.accountStatus)}</td>
                    <td className="px-4 py-3 text-[#A5B0C0]">{u.mfaEnabled ? 'Enabled' : 'Off'}</td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        aria-label={`Role for ${u.fullName}`}
                        onChange={(e) => handleAssignRole(u.id, e.target.value as Role)}
                        className="rounded border border-[#293548] bg-[#0D1320] px-2 py-1 text-xs text-[#F5F7FA]"
                      >
                        <option value="MEMBER">Member</option>
                        <option value="REVIEWER">Reviewer</option>
                        <option value="PROJECT_LEAD">Project Lead</option>
                        <option value="ADMIN">Admin</option>
                      </select>
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleSuspend(u)}
                        className="text-xs font-medium text-[#A5B0C0] hover:text-[#F5F7FA]"
                      >
                        {u.accountStatus === 'SUSPENDED' ? 'Reactivate' : 'Suspend'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'ideas' && (
        <div className="space-y-4">
          {ideas.map((idea) => (
            <div key={idea.id} className="rounded-xl border border-[#293548] bg-[#111722] p-6">
              <div className="flex flex-col justify-between gap-4 lg:flex-row">
                <div className="max-w-2xl space-y-1.5">
                  <p className="text-xs text-[#A5B0C0]">
                    {idea.category} · {statusLabel(idea.status)} · {idea.voteCount} votes · {idea.evaluationCount} evaluations
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[#F5F7FA]">{idea.title}</h3>
                  <p className="text-sm text-[#A5B0C0]">{idea.problem}</p>
                  <p className="text-xs text-[#7C8AA0]">
                    Author: {idea.authorName} · Assigned reviewers:{' '}
                    {idea.assignedReviewers?.map((r) => r.fullName).join(', ') || 'None yet'}
                  </p>
                </div>

                <div className="flex w-full max-w-sm shrink-0 flex-col gap-2.5">
                  <div className="flex gap-2">
                    <select
                      value={selectedReviewer[idea.id] || ''}
                      onChange={(e) =>
                        setSelectedReviewer((prev) => ({ ...prev, [idea.id]: e.target.value }))
                      }
                      aria-label="Select reviewer"
                      className="min-w-0 flex-1 rounded-lg border border-[#293548] bg-[#0D1320] px-2.5 py-1.5 text-xs text-[#F5F7FA]"
                    >
                      <option value="">Assign reviewer…</option>
                      {reviewersList.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.fullName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleAssignReviewer(idea.id)}
                      className="rounded-lg border border-[#9B7BFF]/50 px-3 py-1.5 text-xs font-medium text-[#9B7BFF]"
                    >
                      Assign
                    </button>
                  </div>

                  {idea.status !== 'CONVERTED_TO_PROJECT' && (
                    <>
                      <input
                        value={decisionReason[idea.id] || ''}
                        onChange={(e) =>
                          setDecisionReason((prev) => ({ ...prev, [idea.id]: e.target.value }))
                        }
                        placeholder="Audit rationale for decision…"
                        className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-1.5 text-xs text-[#F5F7FA]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleIdeaDecision(idea.id, 'APPROVED')}
                          className="rounded-lg bg-[#39D5D6] px-3 py-1.5 text-xs font-semibold text-[#090B10]"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleIdeaDecision(idea.id, 'CHANGES_REQUESTED')}
                          className="rounded-lg border border-[#293548] px-3 py-1.5 text-xs text-[#F5F7FA]"
                        >
                          Request Info
                        </button>
                        <button
                          type="button"
                          onClick={() => handleIdeaDecision(idea.id, 'REJECTED')}
                          className="rounded-lg border border-[#EF4444]/50 px-3 py-1.5 text-xs text-[#EF4444]"
                        >
                          Reject
                        </button>
                      </div>
                    </>
                  )}

                  {idea.status === 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() => {
                        setConvertingIdea(idea);
                        setConvertLeadId(leadsList[0]?.id || '');
                      }}
                      className="rounded-lg bg-[#FF762E] px-3 py-2 text-xs font-semibold text-[#090B10]"
                    >
                      Convert Approved Idea to Project
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}

          {convertingIdea && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090B10]/80 p-4 backdrop-blur-sm">
              <form
                onSubmit={handleConvertToProject}
                className="w-full max-w-md space-y-4 rounded-xl border border-[#293548] bg-[#111722] p-6"
              >
                <h3 className="font-display text-lg font-bold text-[#F5F7FA]">
                  Convert Idea to Project
                </h3>
                <p className="text-xs text-[#A5B0C0]">{convertingIdea.title}</p>
                <div className="space-y-1.5">
                  <label htmlFor="conv-lead" className="text-xs font-medium text-[#F5F7FA]">
                    Assigned Project Lead
                  </label>
                  <select
                    id="conv-lead"
                    required
                    value={convertLeadId}
                    onChange={(e) => setConvertLeadId(e.target.value)}
                    className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA]"
                  >
                    {leadsList.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.fullName} ({ROLE_META[l.role].shortLabel})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="conv-date" className="text-xs font-medium text-[#F5F7FA]">
                    Target Launch Date
                  </label>
                  <input
                    id="conv-date"
                    type="date"
                    required
                    value={convertTargetDate}
                    onChange={(e) => setConvertTargetDate(e.target.value)}
                    className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 font-mono text-sm text-[#F5F7FA]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setConvertingIdea(null)}
                    className="rounded-lg border border-[#293548] px-4 py-2 text-xs text-[#A5B0C0]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#FF762E] px-4 py-2 text-xs font-semibold text-[#090B10]"
                  >
                    Create Project
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {tab === 'projects' && (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <div key={p.id} className="rounded-xl border border-[#293548] bg-[#111722] p-5">
              <p className="text-xs text-[#A5B0C0]">
                {p.category} · {statusLabel(p.status)}
              </p>
              <h3 className="mt-2 font-display text-base font-semibold text-[#F5F7FA]">{p.title}</h3>
              <p className="mt-1.5 line-clamp-2 text-xs text-[#A5B0C0]">{p.description}</p>
              <div className="mt-4 space-y-1.5 border-t border-[#293548] pt-3 text-xs">
                <div className="flex justify-between text-[#A5B0C0]">
                  <span>Lead: {p.projectLeadName}</span>
                  <span className="font-mono text-[#39D5D6] tabular-nums">{p.completionPercent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#192333]">
                  <div className="h-full bg-[#39D5D6]" style={{ width: `${p.completionPercent}%` }} />
                </div>
                <p className="font-mono text-[11px] text-[#7C8AA0] tabular-nums">
                  {p.completedTaskCount}/{p.taskCount} tasks · {p.completedMilestoneCount}/{p.milestoneCount} milestones
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-4">
          <input
            value={auditSearch}
            onChange={(e) => setAuditSearch(e.target.value)}
            placeholder="Filter audit trail by action, actor, request ID, or target…"
            className="w-full max-w-md rounded-lg border border-[#293548] bg-[#111722] px-3.5 py-2 text-sm text-[#F5F7FA]"
          />
          <div className="overflow-x-auto rounded-xl border border-[#293548] bg-[#111722]">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-[#293548] bg-[#0D1320] text-[#A5B0C0]">
                <tr>
                  <th className="px-5 py-3">Request ID</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Outcome</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-5 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#293548]">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-3 font-mono text-[#7C8AA0]">{l.requestId}</td>
                    <td className="px-4 py-3 font-mono text-[#F5F7FA]">{l.action}</td>
                    <td className="px-4 py-3 text-[#A5B0C0]">{l.actorName}</td>
                    <td className="px-4 py-3 font-medium" style={{ color: l.outcome === 'SUCCESS' ? '#39D5D6' : '#EF4444' }}>
                      {l.outcome}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#A5B0C0]">{l.ipAddress}</td>
                    <td className="px-5 py-3 text-right font-mono text-[#A5B0C0] tabular-nums">
                      {formatDateTime(l.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'security' && overview && (
        <div className="space-y-6">
          {/* Honest Infrastructure Readiness Matrix */}
          <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
            <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
              Security & Email Protocol Configuration Status
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              {[
                { label: 'Database Engine', value: overview.status.databaseEngine === 'mongodb' ? 'MongoDB Atlas connected' : 'Local atomic document store (./data)' },
                { label: 'SMTP TLS Mailer', value: overview.status.smtpConfigured ? 'Configured (TLS 1.2+)' : 'Not configured (dev preview outbox)' },
                { label: 'Rate Limit Backend', value: overview.status.redisConfigured ? 'Redis distributed' : 'Atomic in-process rolling window' },
                { label: 'Malware Scanner', value: overview.status.clamavConfigured ? 'ClamAV daemon + magic bytes' : 'EICAR / heuristic + magic bytes' },
                { label: 'Field Encryption', value: overview.status.fieldEncryptionConfigured ? 'AES-256-GCM (env key)' : 'AES-256-GCM (ephemeral runtime key)' },
                { label: 'Password Hashing', value: overview.status.passwordHashingAlgorithm },
              ].map((row) => (
                <div key={row.label} className="rounded-lg border border-[#293548] bg-[#0D1320] p-3.5">
                  <p className="text-[#A5B0C0]">{row.label}</p>
                  <p className="mt-1 font-medium text-[#F5F7FA]">{row.value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 border-t border-[#293548] pt-4 font-mono text-[11px] leading-relaxed text-[#A5B0C0]">
              SPF: v=spf1 include:_spf.your-provider.example ~all · DKIM: selector._domainkey (2048-bit RSA) · DMARC: v=DMARC1; p=reject; adkim=s; aspf=s
            </div>
          </div>

          {/* Security Events */}
          <div className="overflow-x-auto rounded-xl border border-[#293548] bg-[#111722]">
            <div className="border-b border-[#293548] px-6 py-4">
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                Security Event Monitor
              </h2>
            </div>
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#293548] bg-[#0D1320] text-[#A5B0C0]">
                <tr>
                  <th className="px-6 py-3">Severity</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Summary</th>
                  <th className="px-6 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#293548]">
                {securityEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td
                      className="px-6 py-3 font-semibold"
                      style={{
                        color:
                          ev.severity === 'CRITICAL' || ev.severity === 'HIGH'
                            ? '#EF4444'
                            : ev.severity === 'MEDIUM'
                            ? '#FF762E'
                            : '#A5B0C0',
                      }}
                    >
                      {ev.severity}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#F5F7FA]">{ev.eventType}</td>
                    <td className="px-4 py-3 text-[#A5B0C0]">{ev.summary}</td>
                    <td className="px-6 py-3 text-right font-mono text-[#A5B0C0] tabular-nums">
                      {formatDateTime(ev.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Upload Quarantine Audit */}
          <div className="overflow-x-auto rounded-xl border border-[#293548] bg-[#111722]">
            <div className="border-b border-[#293548] px-6 py-4">
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                File Upload Quarantine Log
              </h2>
            </div>
            {uploads.length === 0 ? (
              <p className="px-6 py-5 text-xs text-[#A5B0C0]">No uploaded files recorded yet.</p>
            ) : (
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-[#293548] bg-[#0D1320] text-[#A5B0C0]">
                  <tr>
                    <th className="px-6 py-3">File</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Scan Notes</th>
                    <th className="px-6 py-3 text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#293548]">
                  {uploads.map((f) => (
                    <tr key={f.id}>
                      <td className="px-6 py-3 font-mono text-[#F5F7FA]">{f.originalName}</td>
                      <td
                        className="px-4 py-3 font-semibold"
                        style={{ color: f.scanStatus === 'CLEAN' ? '#39D5D6' : '#EF4444' }}
                      >
                        {f.scanStatus}
                      </td>
                      <td className="px-4 py-3 text-[#A5B0C0]">{f.scanDetails}</td>
                      <td className="px-6 py-3 text-right font-mono text-[#A5B0C0] tabular-nums">
                        {formatBytes(f.sizeBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === 'mfa' && <AccountSecurityPanel />}
    </DashboardShell>
  );
}
