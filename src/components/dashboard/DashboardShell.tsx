import { useState, type ReactNode } from 'react';
import { Bell, LogOut, Menu, X, type LucideIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_META } from '../../shared/types';
import { BrandMark } from '../ui/BrandMark';

export interface NavItem {
  id: string;
  label: string;
  Icon: LucideIcon;
  badge?: number;
}

export function DashboardShell({
  navItems,
  activeTab,
  onSelectTab,
  pageTitle,
  pageSubtitle,
  headerAction,
  unreadNotifications = 0,
  onOpenNotifications,
  children,
}: {
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  pageTitle: string;
  pageSubtitle?: string;
  headerAction?: ReactNode;
  unreadNotifications?: number;
  onOpenNotifications?: () => void;
  children: ReactNode;
}) {
  const { user, logout, navigate } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!user) return null;
  const meta = ROLE_META[user.role];

  return (
    <div className="flex min-h-screen bg-[#090B10] text-[#F5F7FA]">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#090B10]/80 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#293548] bg-[#0D1320] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#293548] px-5">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 text-left"
          >
            <BrandMark size={24} />
            <span className="font-display text-base font-bold tracking-tight text-[#F5F7FA]">
              IDEORA
            </span>
          </button>
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
            className="rounded p-1 text-[#A5B0C0] hover:text-[#F5F7FA] lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-[#293548] px-5 py-3.5">
          <p className="text-xs font-semibold" style={{ color: meta.accent }}>
            {meta.label} Workspace
          </p>
          <p className="mt-0.5 truncate text-xs text-[#A5B0C0]">
            {user.profile.department || 'Tech Dastak'}
          </p>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#192333] text-[#F5F7FA]'
                    : 'text-[#A5B0C0] hover:bg-[#111722] hover:text-[#F5F7FA]'
                }`}
                style={active ? { boxShadow: `inset 2px 0 0 ${meta.accent}` } : undefined}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <item.Icon
                    className="h-4 w-4 shrink-0"
                    style={active ? { color: meta.accent } : undefined}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className="ml-2 font-mono text-xs font-semibold tabular-nums"
                    style={{ color: meta.accent }}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#293548] p-4">
          <div className="mb-3 min-w-0">
            <p className="truncate text-sm font-semibold text-[#F5F7FA]">{user.fullName}</p>
            <p className="truncate font-mono text-xs text-[#A5B0C0]">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#293548] bg-[#111722] px-3 py-2 text-xs font-medium text-[#A5B0C0] transition-colors hover:border-[#EF4444]/60 hover:text-[#F5F7FA]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#293548] bg-[#090B10]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-[#293548] p-2 text-[#A5B0C0] hover:text-[#F5F7FA] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-bold text-[#F5F7FA]">
                {pageTitle}
              </h1>
              {pageSubtitle && (
                <p className="hidden truncate text-xs text-[#A5B0C0] sm:block">{pageSubtitle}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="View notifications"
                className="relative rounded-lg border border-[#293548] bg-[#111722] p-2 text-[#A5B0C0] transition-colors hover:text-[#F5F7FA]"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span
                    className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-[#090B10] tabular-nums"
                    style={{ backgroundColor: meta.accent }}
                  >
                    {unreadNotifications}
                  </span>
                )}
              </button>
            )}
            {headerAction}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
