import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Info,
  KeyRound,
  MailWarning,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { SecurityAlertPayload, SecurityAlertType } from '../../shared/types';

function getAlertVisual(type: SecurityAlertType, severity: SecurityAlertPayload['severity']) {
  switch (type) {
    case 'TOO_MANY_ATTEMPTS':
    case 'ACCOUNT_TEMPORARILY_RESTRICTED':
      return { Icon: Clock, color: '#FF762E', bg: 'rgba(255,118,46,0.12)', border: 'rgba(255,118,46,0.35)' };
    case 'EMAIL_NOT_VERIFIED':
    case 'VERIFICATION_LINK_EXPIRED':
      return { Icon: MailWarning, color: '#438BFF', bg: 'rgba(67,139,255,0.12)', border: 'rgba(67,139,255,0.35)' };
    case 'ACCOUNT_PENDING_APPROVAL':
      return { Icon: ShieldAlert, color: '#9B7BFF', bg: 'rgba(155,123,255,0.12)', border: 'rgba(155,123,255,0.35)' };
    case 'ACCOUNT_REJECTED':
    case 'ACCOUNT_SUSPENDED':
    case 'UNAUTHORIZED_ACCESS':
      return { Icon: Ban, color: '#EF4444', bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.35)' };
    case 'SESSION_EXPIRED':
      return { Icon: KeyRound, color: '#F59E0B', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)' };
    case 'PASSWORD_RESET_SUCCESSFUL':
    case 'INFO_SUCCESS':
      return { Icon: CheckCircle2, color: '#39D5D6', bg: 'rgba(57,213,214,0.12)', border: 'rgba(57,213,214,0.35)' };
    case 'INVALID_CREDENTIALS':
    case 'UNEXPECTED_SERVER_ERROR':
      return { Icon: AlertTriangle, color: '#EF4444', bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.35)' };
    default:
      return severity === 'success'
        ? { Icon: CheckCircle2, color: '#39D5D6', bg: 'rgba(57,213,214,0.12)', border: 'rgba(57,213,214,0.35)' }
        : { Icon: Info, color: '#438BFF', bg: 'rgba(67,139,255,0.12)', border: 'rgba(67,139,255,0.35)' };
  }
}

export function SecurityAlertModal({
  alert,
  onClose,
  onAction,
}: {
  alert: SecurityAlertPayload | null;
  onClose: () => void;
  onAction?: (path: string) => void;
}) {
  const [countdown, setCountdown] = useState<number>(0);

  useEffect(() => {
    if (!alert) {
      setCountdown(0);
      return;
    }
    setCountdown(alert.retryAfterSeconds ?? 0);
  }, [alert]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  useEffect(() => {
    if (!alert) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [alert, onClose]);

  const visual = alert ? getAlertVisual(alert.type, alert.severity) : null;
  const Icon = visual?.Icon ?? Info;

  return (
    <AnimatePresence>
      {alert && visual && (
        <motion.div
          key="sec-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090B10]/80 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={onClose}
        >
          <motion.div
            key="sec-modal-panel"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="security-alert-title"
            aria-describedby="security-alert-desc"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-md rounded-xl border border-[#293548] bg-[#111722] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close security notification"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-[#A5B0C0] transition-colors hover:bg-[#192333] hover:text-[#F5F7FA]"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-start gap-4">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border"
                style={{ backgroundColor: visual.bg, borderColor: visual.border }}
              >
                <Icon className="h-5 w-5" style={{ color: visual.color }} />
              </div>

              <div className="min-w-0 flex-1 pr-6">
                <h2
                  id="security-alert-title"
                  className="font-display text-lg font-semibold text-[#F5F7FA]"
                >
                  {alert.title}
                </h2>
                <p
                  id="security-alert-desc"
                  className="mt-1.5 text-sm leading-relaxed text-[#A5B0C0]"
                >
                  {alert.message}
                </p>

                {alert.retryAfterSeconds !== undefined && alert.retryAfterSeconds > 0 && (
                  <div className="mt-4 rounded-lg border border-[#293548] bg-[#0D1320] px-4 py-3">
                    <div className="flex items-center justify-between text-xs text-[#A5B0C0]">
                      <span>Server-enforced cooldown</span>
                      <span className="font-mono text-sm font-semibold text-[#FF762E] tabular-nums">
                        {countdown > 0 ? `${countdown}s remaining` : 'Ready to retry'}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#192333]">
                      <div
                        className="h-full bg-[#FF762E] transition-all duration-1000 ease-linear"
                        style={{
                          width: `${Math.max(0, Math.min(100, (countdown / alert.retryAfterSeconds) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {alert.code && (
                  <p className="mt-3 font-mono text-xs text-[#7C8AA0] tabular-nums">
                    Reference code: {alert.code}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              {alert.actionLabel && alert.actionPath && onAction && (
                <button
                  type="button"
                  onClick={() => {
                    const target = alert.actionPath!;
                    onClose();
                    onAction(target);
                  }}
                  className="rounded-lg border border-[#293548] bg-[#192333] px-4 py-2 text-sm font-medium text-[#F5F7FA] transition-colors hover:border-[#438BFF]"
                >
                  {alert.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#FF762E] px-4 py-2 text-sm font-semibold text-[#090B10] transition-colors hover:bg-[#ff8a4d]"
              >
                Acknowledge
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SecurityToast({
  toast,
  onDismiss,
}: {
  toast: { id: string; title: string; message: string; severity: 'success' | 'info' | 'warning' | 'error' } | null;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    if (toast.severity === 'error') return; // Manual dismiss for errors
    const timer = window.setTimeout(onDismiss, 4500);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  const color =
    toast?.severity === 'success'
      ? '#39D5D6'
      : toast?.severity === 'warning'
      ? '#FF762E'
      : toast?.severity === 'error'
      ? '#EF4444'
      : '#438BFF';

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.18 }}
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex w-full max-w-sm items-start gap-3 rounded-xl border border-[#293548] bg-[#111722] p-4 shadow-xl"
        >
          <div className="mt-0.5 shrink-0" style={{ color }}>
            {toast.severity === 'success' ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : toast.severity === 'error' || toast.severity === 'warning' ? (
              <AlertTriangle className="h-4 w-4" />
            ) : (
              <Info className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#F5F7FA]">{toast.title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-[#A5B0C0]">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="rounded p-1 text-[#A5B0C0] hover:bg-[#192333] hover:text-[#F5F7FA]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
