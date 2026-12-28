import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  Check,
  GraduationCap,
  Layers,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { isFirebaseConfigured } from '../services/firebase';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { LoadingSpinner } from '../components/ui/LoadingState';

export default function Login() {
  const {
    user,
    profile,
    authReady,
    needsRoleSelection,
    loadingAction,
    authError,
    loginWithGoogle,
    completeOnboarding,
    logout,
  } = useAuth();
  const { t } = useLanguage();
  const { resolvedTheme, toggleTheme } = useTheme();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [selectedRole, setSelectedRole] = useState<'teacher' | 'student'>('teacher');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const displayError = errorMsg || authError;

  const redirectTo = searchParams.get('redirect');

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120]">
        <LoadingSpinner label={t.login.loadingApp} />
      </div>
    );
  }

  if (user && profile && !needsRoleSelection) {
    const defaultRoute = profile.role === 'student' ? '/join' : '/dashboard';
    const target = redirectTo && redirectTo.startsWith('/') ? redirectTo : defaultRoute;
    return <Navigate to={target} replace />;
  }

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    try {
      await loginWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setErrorMsg(msg);
      toast.error('Sign-in failed', msg);
    }
  };

  const handleCompleteOnboarding = async () => {
    setErrorMsg(null);
    try {
      await completeOnboarding(selectedRole);
      toast.success(
        'Workspace ready',
        `Signed in as ${selectedRole === 'teacher' ? 'Teacher / Creator' : 'Student / Respondent'}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to finish account setup.';
      setErrorMsg(msg);
      toast.error('Setup failed', msg);
    }
  };

  const capabilities = [
    {
      icon: Layers,
      title: t.login.feature1Title,
      desc: t.login.feature1Desc,
    },
    {
      icon: ShieldCheck,
      title: t.login.feature2Title,
      desc: t.login.feature2Desc,
    },
    {
      icon: BarChart3,
      title: t.login.feature3Title,
      desc: t.login.feature3Desc,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] bg-subtle-grid flex flex-col">
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-5 flex items-center justify-between gap-6">
        <div className="inline-flex items-center rounded-xl bg-white px-3 py-1.5 border border-slate-200/80 dark:border-slate-700/80 shadow-xs shrink-0">
          <img
            src="/assets/aistudio/file_00000000f4709207973c12caa8e1e49c_c9b4f277.png"
            alt="SobTest"
            className="h-9 sm:h-10 w-auto object-contain"
          />
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle light or dark theme"
            className="h-9 px-3 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {resolvedTheme === 'dark' ? t.common.lightMode : t.common.darkMode}
            </span>
          </button>
        </div>
      </header>

      {/* Main Split Viewport */}
      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left Column: Editorial Headline + Unboxed Capabilities */}
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4">
              <p className="text-sm font-semibold tracking-wide text-blue-600 dark:text-blue-400">
                {t.common.tagline}
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-[40px] font-display font-bold tracking-tight leading-[1.15] text-slate-900 dark:text-slate-100 text-balance">
                {t.login.heroTitle}
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
                {t.login.heroDesc}
              </p>
            </div>

            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 divide-y divide-slate-200/70 dark:divide-slate-800/70 max-w-xl">
              {capabilities.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div key={cap.title} className="py-4 first:pt-4 last:pb-0 flex items-start gap-4">
                    <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {cap.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {cap.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Elevated Sign-In / Onboarding Card */}
          <div className="lg:col-span-5">
            <Card
              padding="lg"
              className="shadow-lg shadow-slate-200/60 dark:shadow-none border-slate-200/90 dark:border-slate-800"
            >
              {!isFirebaseConfigured ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                      <AlertCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {t.login.configRequiredTitle}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        {t.login.configRequiredDesc}
                      </p>
                    </div>
                  </div>
                </div>
              ) : needsRoleSelection && user ? (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      {t.login.chooseRoleTitle}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                      {t.login.signedInAs}{' '}
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {user.email}
                      </span>
                    </p>
                  </div>

                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setSelectedRole('teacher')}
                      className={`w-full text-left rounded-xl border p-4 transition-all cursor-pointer ${
                        selectedRole === 'teacher'
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-600/20'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              selectedRole === 'teacher'
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <UserCheck className="w-4 h-4" />
                          </div>
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {t.login.teacherTitle}
                          </span>
                        </div>
                        {selectedRole === 'teacher' && (
                          <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 pl-11 leading-relaxed">
                        {t.login.teacherDesc}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedRole('student')}
                      className={`w-full text-left rounded-xl border p-4 transition-all cursor-pointer ${
                        selectedRole === 'student'
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-600/20'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              selectedRole === 'student'
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <GraduationCap className="w-4 h-4" />
                          </div>
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {t.login.studentTitle}
                          </span>
                        </div>
                        {selectedRole === 'student' && (
                          <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 pl-11 leading-relaxed">
                        {t.login.studentDesc}
                      </p>
                    </button>
                  </div>

                  {errorMsg && (
                    <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                      {errorMsg}
                    </p>
                  )}

                  <div className="flex items-center gap-2.5 pt-1">
                    <Button
                      variant="primary"
                      size="lg"
                      className="flex-1"
                      loading={loadingAction}
                      onClick={handleCompleteOnboarding}
                    >
                      {t.login.continueBtn}
                    </Button>
                    <Button variant="ghost" onClick={logout}>
                      {t.login.switchAccount}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6 py-1">
                  <div className="space-y-1.5">
                    <h2 className="text-xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      {t.login.signInTitle}
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      {t.login.signInDesc}
                    </p>
                  </div>

                  {displayError && (
                    <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 break-words">
                      {displayError}
                    </div>
                  )}

                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full justify-center h-11 font-medium shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800/80"
                    loading={loadingAction}
                    onClick={handleGoogleSignIn}
                    icon={
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                    }
                  >
                    {t.login.continueGoogle}
                  </Button>

                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                    <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{t.login.securityFooter}</span>
                  </div>
                </div>
              )}
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
