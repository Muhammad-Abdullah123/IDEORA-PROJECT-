import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type {
  InfrastructureStatus,
  PublicUser,
  SecurityAlertPayload,
} from '../shared/types';
import { apiRequest } from '../lib/api';
import { SecurityAlertModal, SecurityToast } from '../components/ui/SecurityAlertSystem';

interface ToastState {
  id: string;
  title: string;
  message: string;
  severity: 'success' | 'info' | 'warning' | 'error';
}

interface AuthContextValue {
  user: PublicUser | null;
  loading: boolean;
  systemStatus: InfrastructureStatus | null;
  currentPath: string;
  sseVersion: number;
  navigate: (path: string) => void;
  refreshUser: () => Promise<PublicUser | null>;
  refreshSystemStatus: () => Promise<void>;
  logout: () => Promise<void>;
  showAlert: (payload: SecurityAlertPayload) => void;
  showToast: (title: string, message: string, severity?: ToastState['severity']) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [systemStatus, setSystemStatus] = useState<InfrastructureStatus | null>(null);
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname + window.location.search);
  const [alert, setAlert] = useState<SecurityAlertPayload | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [sseVersion, setSseVersion] = useState(0);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const refreshSystemStatus = useCallback(async () => {
    const res = await apiRequest<{ status: InfrastructureStatus }>('/api/system/status');
    if (res.ok && res.data.status) {
      setSystemStatus(res.data.status);
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<PublicUser | null> => {
    const res = await apiRequest<{ user: PublicUser | null }>('/api/auth/me');
    if (res.ok && res.data.user) {
      setUser(res.data.user);
      return res.data.user;
    }
    setUser(null);
    return null;
  }, []);

  useEffect(() => {
    const onPop = () => {
      setCurrentPath(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    Promise.all([refreshUser(), refreshSystemStatus()]).finally(() => setLoading(false));
  }, [refreshUser, refreshSystemStatus]);

  // Authenticated SSE real-time subscription
  useEffect(() => {
    if (!user) return;
    let source: EventSource | null = null;
    try {
      source = new EventSource('/api/events', { withCredentials: true });
      const bump = () => setSseVersion((v) => v + 1);
      source.addEventListener('idea:updated', bump);
      source.addEventListener('project:updated', bump);
      source.addEventListener('approval:updated', bump);
    } catch {
      // Ignore SSE errors when offline
    }
    return () => {
      source?.close();
    };
  }, [user]);

  const showAlert = useCallback((payload: SecurityAlertPayload) => {
    setAlert(payload);
  }, []);

  const showToast = useCallback(
    (title: string, message: string, severity: ToastState['severity'] = 'info') => {
      setToast({ id: `${Date.now()}-${Math.random()}`, title, message, severity });
    },
    []
  );

  const logout = useCallback(async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
    showToast('Signed out', 'Your server-side session was terminated securely.', 'info');
    navigate('/');
  }, [navigate, showToast]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        systemStatus,
        currentPath,
        sseVersion,
        navigate,
        refreshUser,
        refreshSystemStatus,
        logout,
        showAlert,
        showToast,
      }}
    >
      {children}
      <SecurityAlertModal alert={alert} onClose={() => setAlert(null)} onAction={navigate} />
      <SecurityToast toast={toast} onDismiss={() => setToast(null)} />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
