import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Laptop, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import type { SessionSummary } from '../../shared/types';
import { PasswordInput } from '../ui/PasswordInput';

export function AccountSecurityPanel() {
  const { user, refreshUser, logout, showToast, showAlert } = useAuth();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [mfaSetup, setMfaSetup] = useState<{ secretBase32: string; otpAuthUri: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const loadSessions = useCallback(async () => {
    const res = await apiRequest<{ sessions: SessionSummary[] }>('/api/auth/sessions');
    if (res.ok && res.data.sessions) setSessions(res.data.sessions);
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const startMfaEnroll = async () => {
    const res = await apiRequest<{ secretBase32: string; otpAuthUri: string }>(
      '/api/auth/mfa/enroll',
      { method: 'POST' }
    );
    if (res.ok && res.data.secretBase32) {
      setMfaSetup({
        secretBase32: res.data.secretBase32,
        otpAuthUri: res.data.otpAuthUri,
      });
    }
  };

  const confirmMfa = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ recoveryCodes: string[] }>('/api/auth/mfa/verify', {
      method: 'POST',
      body: { code: mfaCode },
    });
    if (res.ok && res.data.success) {
      setRecoveryCodes(res.data.recoveryCodes || []);
      setMfaSetup(null);
      setMfaCode('');
      await refreshUser();
      showToast('MFA Enabled', 'Store your single-use recovery codes safely.', 'success');
    } else {
      showToast('Verification Failed', res.data.message || 'Invalid 6-digit code.', 'error');
    }
  };

  const disableMfa = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/auth/mfa/disable', {
      method: 'POST',
      body: { password: disablePassword },
    });
    if (res.ok && res.data.success) {
      setDisablePassword('');
      setRecoveryCodes(null);
      await refreshUser();
      showToast('MFA Disabled', 'Two-factor authentication has been turned off.', 'warning');
    } else {
      showToast('Action Denied', res.data.message || 'Password check failed.', 'error');
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword, confirmPassword },
    });
    if (res.ok && res.data.success) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await loadSessions();
      showAlert({
        type: 'PASSWORD_RESET_SUCCESSFUL',
        title: 'Password Updated',
        message: 'Your passphrase was changed and other active sessions were revoked.',
        severity: 'success',
      });
    } else {
      showToast('Update Failed', res.data.message || 'Review password requirements.', 'error');
    }
  };

  const revokeSession = async (id: string, isCurrent: boolean) => {
    await apiRequest(`/api/auth/sessions/${id}`, { method: 'DELETE' });
    if (isCurrent) {
      await logout();
      return;
    }
    showToast('Session Revoked', 'That device session was terminated.', 'info');
    await loadSessions();
  };

  const logoutAllDevices = async () => {
    await apiRequest('/api/auth/logout-all', { method: 'POST' });
    showToast('All Sessions Revoked', 'Every active session has been signed out.', 'info');
    await logout();
  };

  return (
    <div className="space-y-6">
      {/* MFA Card */}
      <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <KeyRound className="mt-0.5 h-5 w-5 text-[#FF762E]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                Multi-Factor Authentication (RFC 6238 TOTP)
              </h2>
              <p className="mt-1 text-xs text-[#A5B0C0]">
                Status:{' '}
                <strong className={user?.mfaEnabled ? 'text-[#39D5D6]' : 'text-[#F59E0B]'}>
                  {user?.mfaEnabled ? 'Enabled (AES-256-GCM encrypted secret)' : 'Not enabled'}
                </strong>
              </p>
            </div>
          </div>

          {!user?.mfaEnabled && !mfaSetup && (
            <button
              type="button"
              onClick={startMfaEnroll}
              className="rounded-lg bg-[#FF762E] px-4 py-2 text-xs font-semibold text-[#090B10]"
            >
              Enroll Authenticator App
            </button>
          )}
        </div>

        {mfaSetup && (
          <form onSubmit={confirmMfa} className="mt-5 space-y-4 border-t border-[#293548] pt-5">
            <div className="rounded-lg border border-[#293548] bg-[#0D1320] p-4 text-xs">
              <p className="text-[#A5B0C0]">
                Add this Base32 key to Google Authenticator, 1Password, or Authy:
              </p>
              <p className="mt-2 select-all font-mono text-sm font-semibold tracking-wider text-[#39D5D6]">
                {mfaSetup.secretBase32}
              </p>
              <p className="mt-2 break-all font-mono text-[11px] text-[#7C8AA0]">
                {mfaSetup.otpAuthUri}
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-48 space-y-1">
                <label htmlFor="enroll-totp" className="text-xs font-medium text-[#F5F7FA]">
                  6-Digit Code
                </label>
                <input
                  id="enroll-totp"
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456"
                  className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 font-mono text-sm text-[#F5F7FA]"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#39D5D6] px-4 py-2 text-xs font-semibold text-[#090B10]"
              >
                Verify & Activate MFA
              </button>
            </div>
          </form>
        )}

        {recoveryCodes && (
          <div className="mt-5 rounded-lg border border-[#39D5D6]/40 bg-[#39D5D6]/10 p-4">
            <p className="text-xs font-semibold text-[#F5F7FA]">
              Save your single-use recovery codes (shown only once):
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-xs text-[#F5F7FA] sm:grid-cols-4">
              {recoveryCodes.map((c) => (
                <div key={c} className="rounded border border-[#293548] bg-[#090B10] px-2.5 py-1.5 text-center">
                  {c}
                </div>
              ))}
            </div>
          </div>
        )}

        {user?.mfaEnabled && (
          <form onSubmit={disableMfa} className="mt-5 flex flex-wrap items-end gap-3 border-t border-[#293548] pt-5">
            <div className="w-64">
              <PasswordInput
                id="mfa-disable-pw"
                label="Confirm password to disable MFA"
                value={disablePassword}
                onChange={setDisablePassword}
                placeholder="Current password"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg border border-[#EF4444]/50 px-4 py-2.5 text-xs font-semibold text-[#EF4444] hover:bg-[#EF4444]/10"
            >
              Disable MFA
            </button>
          </form>
        )}
      </div>

      {/* Active Sessions */}
      <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Laptop className="h-5 w-5 text-[#438BFF]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
                Active Device Sessions
              </h2>
              <p className="text-xs text-[#A5B0C0]">Server-managed HttpOnly cookie sessions</p>
            </div>
          </div>
          <button
            type="button"
            onClick={logoutAllDevices}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#293548] bg-[#192333] px-3 py-1.5 text-xs font-medium text-[#F5F7FA] hover:border-[#EF4444]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout All Devices
          </button>
        </div>

        <div className="mt-4 divide-y divide-[#293548]">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-4 py-3 text-xs">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-[#F5F7FA]">
                  {s.isCurrent ? 'Current session · ' : ''}
                  {s.userAgent}
                </p>
                <p className="mt-0.5 font-mono text-[#A5B0C0] tabular-nums">
                  IP {s.ipAddress} · Last active {formatDateTime(s.lastActiveAt)} · Expires {formatDateTime(s.expiresAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => revokeSession(s.id, s.isCurrent)}
                className="inline-flex items-center gap-1 rounded border border-[#293548] px-2.5 py-1 text-xs text-[#A5B0C0] hover:border-[#EF4444] hover:text-[#EF4444]"
              >
                <Trash2 className="h-3 w-3" />
                Revoke
              </button>
            </div>
          ))}
          {sessions.length === 0 && (
            <p className="py-4 text-xs text-[#A5B0C0]">No active sessions loaded.</p>
          )}
        </div>
      </div>

      {/* Change Password */}
      <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#39D5D6]" />
          <h2 className="font-display text-base font-semibold text-[#F5F7FA]">
            Change Passphrase
          </h2>
        </div>
        <form onSubmit={changePassword} className="mt-4 grid gap-4 md:grid-cols-3">
          <PasswordInput
            id="chg-curr"
            label="Current Password"
            value={currentPassword}
            onChange={setCurrentPassword}
          />
          <PasswordInput
            id="chg-new"
            label="New Passphrase"
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
            showStrength
          />
          <PasswordInput
            id="chg-conf"
            label="Confirm New Passphrase"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
          />
          <div className="md:col-span-3">
            <button
              type="submit"
              className="rounded-lg bg-[#39D5D6] px-4 py-2 text-xs font-semibold text-[#090B10]"
            >
              Update Passphrase & Revoke Other Sessions
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
