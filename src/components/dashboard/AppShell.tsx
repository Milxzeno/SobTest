import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChevronRight,
  FilePlus2,
  Files,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldAlert,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { createNewForm } from '../../services/forms';
import { NotificationCenter } from './NotificationCenter';
import { Dropdown } from '../ui/Dropdown';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';

interface NavItem {
  label: string;
  path: string;
  icon: ReactNode;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

export function AppShell({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { profile, logout } = useAuth();
  const { t } = useLanguage();
  const { resolvedTheme, toggleTheme } = useTheme();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const isCreator = profile?.role === 'teacher' || profile?.role === 'admin';

  const roleLabel =
    profile?.role === 'admin'
      ? t.common.roleAdmin
      : profile?.role === 'student'
        ? t.common.roleStudent
        : t.common.roleTeacher;

  const navGroups: NavGroup[] = isCreator
    ? [
        {
          heading: t.nav.workspaceGroup,
          items: [
            { label: t.nav.overview, path: '/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
            { label: t.nav.myForms, path: '/forms', icon: <Files className="w-4 h-4" /> },
            { label: t.nav.responses, path: '/responses', icon: <Inbox className="w-4 h-4" /> },
            { label: t.nav.analytics, path: '/analytics', icon: <BarChart3 className="w-4 h-4" /> },
          ],
        },
        {
          heading: t.nav.examGroup,
          items: [
            { label: t.nav.securityCenter, path: '/security', icon: <ShieldAlert className="w-4 h-4" /> },
            { label: t.nav.takeExam, path: '/join', icon: <GraduationCap className="w-4 h-4" /> },
          ],
        },
        {
          heading: t.nav.accountGroup,
          items: [{ label: t.nav.settings, path: '/settings', icon: <Settings className="w-4 h-4" /> }],
        },
      ]
    : [
        {
          heading: t.nav.examGroup,
          items: [{ label: t.nav.examPortal, path: '/join', icon: <GraduationCap className="w-4 h-4" /> }],
        },
        {
          heading: t.nav.accountGroup,
          items: [{ label: t.nav.settings, path: '/settings', icon: <Settings className="w-4 h-4" /> }],
        },
      ];

  const handleCreateForm = async () => {
    if (!profile || creating) return;
    setCreating(true);
    try {
      const formId = await createNewForm(profile.uid, profile.displayName);
      setMobileOpen(false);
      navigate(`/forms/${formId}/edit`);
    } catch (err) {
      toast.error('Failed to create form', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F172A] border-r border-slate-200/90 dark:border-slate-800/90">
      {/* Brand Lockup */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 shrink-0">
        <Link
          to={isCreator ? '/dashboard' : '/join'}
          onClick={() => setMobileOpen(false)}
          className="inline-flex items-center rounded-lg bg-white px-2 py-0.5 dark:ring-1 dark:ring-slate-700/80"
          aria-label="SobTest"
        >
          <img
            src="/assets/aistudio/file_00000000f4709207973c12caa8e1e49c_c9b4f277.png"
            alt="SobTest"
            className="h-9 w-auto object-contain"
          />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Sidebar Actions & Navigation */}
      <div className="px-3.5 py-5 flex-1 overflow-y-auto space-y-6">
        {isCreator && (
          <button
            type="button"
            disabled={creating}
            onClick={handleCreateForm}
            className="w-full h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-sm font-medium inline-flex items-center justify-center gap-2 shadow-xs transition-[background-color,transform] duration-150 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4 shrink-0" />
            <span>{creating ? t.nav.creating : t.nav.createForm}</span>
          </button>
        )}

        <nav className="space-y-5" aria-label="Main navigation">
          {navGroups.map((group) => (
            <div key={group.heading} className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {group.heading}
              </p>
              {group.items.map((item) => {
                const active =
                  location.pathname === item.path ||
                  (item.path !== '/dashboard' && location.pathname.startsWith(item.path));
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileOpen(false)}
                    className={`group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-blue-50/90 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span
                      className={`shrink-0 transition-colors ${
                        active
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* User Account Footer */}
      <div className="p-3.5 border-t border-slate-200/80 dark:border-slate-800/80 shrink-0">
        <Link
          to="/settings"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-semibold shrink-0">
              {profile?.displayName?.charAt(0)?.toUpperCase() || 'U'}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {profile?.displayName}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {roleLabel}
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-8 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-sm sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden sm:inline text-xs font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                {t.common.appName}
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <h1 className="text-base sm:text-lg font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actions}
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <NotificationCenter />
            <Dropdown
              trigger={
                <button
                  type="button"
                  className="h-9 pl-1.5 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                >
                  {profile?.photoURL ? (
                    <img
                      src={profile.photoURL}
                      alt={profile.displayName}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center">
                      {profile?.displayName?.charAt(0)?.toUpperCase() || 'U'}
                    </div>
                  )}
                  <span className="hidden sm:inline text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[120px] truncate">
                    {profile?.displayName}
                  </span>
                </button>
              }
              items={[
                {
                  label: t.nav.settings,
                  icon: <Settings className="w-4 h-4" />,
                  onClick: () => navigate('/settings'),
                },
                {
                  label: t.nav.signOut,
                  icon: <LogOut className="w-4 h-4" />,
                  danger: true,
                  onClick: handleLogout,
                },
              ]}
            />
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
