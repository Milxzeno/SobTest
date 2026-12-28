import { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Check, Languages, LogOut, Monitor, Moon, Search, Shield, Sun } from 'lucide-react';
import { AppShell } from '../components/dashboard/AppShell';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input, Select, Switch } from '../components/ui/Input';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { listAllUsersAdmin, updateUserRoleAdmin } from '../services/auth';
import { db } from '../services/firebase';
import type {
  PlatformSettings,
  SecurityMode,
  ThemePreference,
  UserProfile,
  UserRole,
} from '../types';
import { formatDateTime } from '../utils/formatters';

export default function Settings() {
  const { profile, user, updateProfile, logout } = useAuth();
  const { language, setLanguage, t, fmt } = useLanguage();
  const { theme, setTheme } = useTheme();
  const toast = useToast();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    profile?.notificationsEnabled ?? true
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Admin state
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>({
    allowRegistrations: true,
    defaultSecurityMode: 'basic',
    defaultMaxFileSizeMb: 10,
    maintenanceMode: false,
    updatedAt: null,
  });
  const [savingAdmin, setSavingAdmin] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setNotificationsEnabled(profile.notificationsEnabled);
    }
  }, [profile]);

  useEffect(() => {
    if (profile?.role !== 'admin') return;
    listAllUsersAdmin().then(setUsers).catch(() => {});
    getDoc(doc(db, 'platformSettings', 'global'))
      .then((snap) => {
        if (snap.exists()) setPlatformSettings(snap.data() as PlatformSettings);
      })
      .catch(() => {});
  }, [profile?.role]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        displayName,
        themePreference: theme,
        notificationsEnabled,
      });
      toast.success('Profile preferences saved');
    } catch (err) {
      toast.error('Failed to save profile', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleThemeChange = async (next: ThemePreference) => {
    setTheme(next);
    try {
      await updateProfile({ themePreference: next });
    } catch {
      // Local theme still applied
    }
  };

  const handleRoleUpdate = async (target: UserProfile, newRole: UserRole) => {
    if (!user) return;
    try {
      await updateUserRoleAdmin(target.uid, newRole, target.email, user.uid);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: newRole } : u))
      );
      toast.success(`Updated ${target.displayName} to ${newRole}`);
    } catch (err) {
      toast.error('Role update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleSavePlatformSettings = async () => {
    setSavingAdmin(true);
    try {
      const clampedMaxMb = Math.max(
        1,
        Math.min(500, Math.round(Number(platformSettings.defaultMaxFileSizeMb) || 10))
      );
      await setDoc(doc(db, 'platformSettings', 'global'), {
        allowRegistrations: Boolean(platformSettings.allowRegistrations),
        defaultSecurityMode: platformSettings.defaultSecurityMode,
        defaultMaxFileSizeMb: clampedMaxMb,
        maintenanceMode: Boolean(platformSettings.maintenanceMode),
        updatedAt: serverTimestamp(),
      });
      setPlatformSettings((s) => ({ ...s, defaultMaxFileSizeMb: clampedMaxMb }));
      toast.success('Platform settings saved');
    } catch (err) {
      toast.error('Failed to update settings', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingAdmin(false);
    }
  };

  const roleLabel =
    profile?.role === 'admin'
      ? t.common.roleAdmin
      : profile?.role === 'student'
        ? t.common.roleStudent
        : t.common.roleTeacher;

  return (
    <AppShell title={t.settings.title}>
      <div className="max-w-4xl space-y-6">
        {/* Account & Profile */}
        <Card padding="lg">
          <form onSubmit={handleSaveProfile} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
              <div className="flex items-center gap-3.5">
                {profile?.photoURL ? (
                  <img
                    src={profile.photoURL}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-display font-bold flex items-center justify-center">
                    {profile?.displayName?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                )}
                <div>
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    {profile?.displayName}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {profile?.email} · {roleLabel}
                  </p>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={logout}
                icon={<LogOut className="w-3.5 h-3.5" />}
              >
                {t.nav.signOut}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={t.settings.displayName}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
              <Input
                label={t.settings.accountCreated}
                value={formatDateTime(profile?.createdAt)}
                disabled
              />
            </div>

            <Switch
              label={t.settings.inAppNotif}
              description={t.settings.inAppNotifDesc}
              checked={notificationsEnabled}
              onChange={setNotificationsEnabled}
            />

            <div className="flex justify-end pt-1">
              <Button type="submit" variant="primary" loading={savingProfile}>
                {t.settings.saveChanges}
              </Button>
            </div>
          </form>
        </Card>

        {/* Language & Appearance Side-by-Side */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Language Preferences */}
          <Card padding="lg" className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                <Languages className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  {t.settings.languageTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.languageDesc}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {(
                [
                  { value: 'th', label: 'ภาษาไทย', sub: 'TH' },
                  { value: 'en', label: 'English', sub: 'EN' },
                ] as const
              ).map((opt) => {
                const active = language === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLanguage(opt.value)}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-600/20'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-semibold ${
                          active
                            ? 'text-blue-700 dark:text-blue-300'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </span>
                      {active && (
                        <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {opt.sub}
                    </p>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Theme Preferences */}
          <Card padding="lg" className="space-y-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                {t.settings.appearanceTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.settings.appearanceDesc}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {(
                [
                  { value: 'light', label: t.settings.themeLight, Icon: Sun },
                  { value: 'dark', label: t.settings.themeDark, Icon: Moon },
                  { value: 'system', label: t.settings.themeSystem, Icon: Monitor },
                ] as const
              ).map(({ value, label, Icon }) => {
                const active = theme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => handleThemeChange(value)}
                    className={`rounded-xl border p-3 flex flex-col items-center justify-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 ring-1 ring-blue-600/20'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="whitespace-nowrap">{label}</span>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Admin Console */}
        {profile?.role === 'admin' && (
          <Card padding="lg" className="space-y-6">
            <div className="flex items-center gap-2.5">
              <Shield className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  {t.settings.adminTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.settings.adminDesc}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label={t.settings.defaultSecurityMode}
                value={platformSettings.defaultSecurityMode}
                onChange={(e) =>
                  setPlatformSettings((s) => ({
                    ...s,
                    defaultSecurityMode: e.target.value as SecurityMode,
                  }))
                }
              >
                <option value="disabled">{t.common.disabled}</option>
                <option value="basic">{t.common.basic}</option>
                <option value="strict">{t.common.strict}</option>
              </Select>

              <Input
                label={t.settings.defaultMaxUpload}
                type="number"
                min={1}
                max={500}
                value={platformSettings.defaultMaxFileSizeMb}
                onChange={(e) =>
                  setPlatformSettings((s) => ({
                    ...s,
                    defaultMaxFileSizeMb: e.target.value === '' ? 1 : Number(e.target.value),
                  }))
                }
              />
            </div>

            <div className="space-y-3">
              <Switch
                label={t.settings.allowRegistrations}
                checked={platformSettings.allowRegistrations}
                onChange={(val) =>
                  setPlatformSettings((s) => ({ ...s, allowRegistrations: val }))
                }
              />
              <Switch
                label={t.settings.maintenanceMode}
                checked={platformSettings.maintenanceMode}
                onChange={(val) =>
                  setPlatformSettings((s) => ({ ...s, maintenanceMode: val }))
                }
              />
            </div>

            <div className="flex justify-end">
              <Button variant="primary" loading={savingAdmin} onClick={handleSavePlatformSettings}>
                {t.settings.updatePlatformSettings}
              </Button>
            </div>

            {users.length > 0 && (
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {fmt(t.settings.registeredUsers, { count: users.length })}
                  </h3>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      placeholder={t.responses.nameOrEmail}
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                </div>
                <div className="border border-slate-200/90 dark:border-slate-800/90 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">{t.settings.colUser}</th>
                        <th className="py-2.5 px-4">{t.settings.colJoined}</th>
                        <th className="py-2.5 px-4 text-right">{t.settings.colRole}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                      {filteredUsers.map((u) => (
                        <tr
                          key={u.uid}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {u.displayName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatDateTime(u.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <select
                              value={u.role}
                              disabled={u.uid === user?.uid}
                              onChange={(e) =>
                                handleRoleUpdate(u, e.target.value as UserRole)
                              }
                              className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                            >
                              <option value="teacher">{t.common.roleTeacher}</option>
                              <option value="student">{t.common.roleStudent}</option>
                              <option value="admin">{t.common.roleAdmin}</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>
    </AppShell>
  );
}
