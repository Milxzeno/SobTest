import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  CheckSquare,
  Eye,
  FilePlus2,
  Files,
  Inbox,
  PenSquare,
  Search,
  Share2,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { AppShell } from '../components/dashboard/AppShell';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonRows } from '../components/ui/LoadingState';
import { ShareDialog } from '../components/forms/ShareDialog';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import { createNewForm, listCreatorForms } from '../services/forms';
import { autoGradePendingResponses, listCreatorResponses } from '../services/responses';
import { listCreatorReentryRequests } from '../services/security';
import type { Form, FormResponse, FormStatus, ReentryRequest } from '../types';
import { formatRelativeTime, toDate } from '../utils/formatters';

export default function Dashboard() {
  const { profile, user, authReady } = useAuth();
  const { t, fmt } = useLanguage();
  const navigate = useNavigate();
  const toast = useToast();

  const statusFilters: Array<{ label: string; value: 'all' | FormStatus }> = [
    { label: t.common.all, value: 'all' },
    { label: t.common.draft, value: 'draft' },
    { label: t.common.published, value: 'published' },
    { label: t.common.closed, value: 'closed' },
    { label: t.common.archived, value: 'archived' },
  ];

  const statusLabel = (s: FormStatus) =>
    s === 'draft'
      ? t.common.draft
      : s === 'published'
        ? t.common.published
        : s === 'closed'
          ? t.common.closed
          : t.common.archived;

  const [forms, setForms] = useState<Form[]>([]);
  const [responses, setResponses] = useState<FormResponse[]>([]);
  const [reentryRequests, setReentryRequests] = useState<ReentryRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | FormStatus>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'responses' | 'title'>('updated');
  const [page, setPage] = useState(1);
  const [shareTarget, setShareTarget] = useState<Form | null>(null);

  const pageSize = 6;

  const sortLabel =
    sortBy === 'updated'
      ? t.dashboard.sortUpdated
      : sortBy === 'responses'
        ? t.dashboard.sortResponses
        : t.dashboard.sortTitle;

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const [fList, rList, reqList] = await Promise.all([
          listCreatorForms(user!.uid),
          listCreatorResponses(user!.uid),
          listCreatorReentryRequests(user!.uid),
        ]);
        const graded = await autoGradePendingResponses(rList);
        if (!cancelled) {
          setForms(fList);
          setResponses(graded);
          setReentryRequests(reqList);
        }
      } catch (err) {
        if (!cancelled) {
          toast.error('Failed to load dashboard', err instanceof Error ? err.message : undefined);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, toast]);

  const stats = useMemo(() => {
    const activeExams = forms.filter((f) => f.status === 'published' && f.isQuiz).length;
    const quizResponses = responses.filter((r) => r.maxScore > 0);
    const avgScorePct =
      quizResponses.length > 0
        ? Math.round(
            (quizResponses.reduce((acc, r) => acc + r.totalScore / r.maxScore, 0) /
              quizResponses.length) *
              100
          )
        : 0;
    const pendingReentry = reentryRequests.filter((r) => r.status === 'pending').length;
    const needsReviewCount = responses.filter((r) => r.gradingStatus === 'needs_review').length;
    return {
      totalForms: forms.length,
      publishedCount: forms.filter((f) => f.status === 'published').length,
      totalResponses: responses.length,
      activeExams,
      avgScorePct,
      pendingReentry,
      needsReviewCount,
    };
  }, [forms, responses, reentryRequests]);

  const filteredForms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = forms.filter((f) => {
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (q && !f.title.toLowerCase().includes(q) && !f.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'responses') return b.responseCount - a.responseCount;
      return (toDate(b.updatedAt)?.getTime() || 0) - (toDate(a.updatedAt)?.getTime() || 0);
    });
    return list;
  }, [forms, searchQuery, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredForms.length / pageSize));
  const paginatedForms = filteredForms.slice((page - 1) * pageSize, page * pageSize);

  const recentActivity = useMemo(() => {
    const events: Array<{ id: string; title: string; subtitle: string; time: unknown; link: string }> = [];
    responses.slice(0, 5).forEach((r) => {
      events.push({
        id: `rsp_${r.id}`,
        title: `${r.respondentName || r.respondentEmail} ${t.dashboard.submittedWord} "${r.formTitle}"`,
        subtitle:
          r.maxScore > 0
            ? `${t.dashboard.scoreLabel}: ${r.totalScore}/${r.maxScore}`
            : t.dashboard.formResponseRecorded,
        time: r.submittedAt,
        link: `/responses?formId=${r.formId}`,
      });
    });
    reentryRequests.slice(0, 3).forEach((req) => {
      const reqStatusLabel =
        req.status === 'approved'
          ? t.common.approved
          : req.status === 'denied'
            ? t.common.denied
            : t.common.pending;
      events.push({
        id: `req_${req.id}`,
        title: `${req.studentName} ${t.dashboard.requestedReentry}`,
        subtitle: `${req.formTitle} · ${reqStatusLabel}`,
        time: req.requestedAt,
        link: '/security',
      });
    });
    events.sort((a, b) => (toDate(b.time)?.getTime() || 0) - (toDate(a.time)?.getTime() || 0));
    return events.slice(0, 6);
  }, [responses, reentryRequests, t]);

  const handleCreate = async () => {
    if (!profile || creating) return;
    setCreating(true);
    try {
      const formId = await createNewForm(profile.uid, profile.displayName);
      navigate(`/forms/${formId}/edit`);
    } catch (err) {
      toast.error('Failed to create form', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppShell
      title={t.dashboard.title}
      actions={
        <Button
          variant="primary"
          size="sm"
          loading={creating}
          onClick={handleCreate}
          icon={<FilePlus2 className="w-4 h-4" />}
        >
          {t.dashboard.newForm}
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Personalized Greeting & Quick Links */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.dashboard.welcomeBack} {profile?.displayName?.split(' ')[0] || t.common.roleTeacher}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {t.dashboard.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/analytics')}
              icon={<BarChart3 className="w-4 h-4" />}
            >
              {t.dashboard.viewAnalytics}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/security')}
              icon={<ShieldAlert className="w-4 h-4" />}
            >
              {t.dashboard.securityCenter}
              {stats.pendingReentry > 0 ? ` (${stats.pendingReentry})` : ''}
            </Button>
          </div>
        </div>

        {/* Action-Required Alerts (only shown when attention needed) */}
        {!loading && (stats.needsReviewCount > 0 || stats.pendingReentry > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {stats.needsReviewCount > 0 && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <CheckSquare className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <p className="text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200 truncate tabular-nums">
                    {fmt(t.dashboard.needsReviewBanner, { count: stats.needsReviewCount })}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate('/responses')}
                  icon={<ArrowRight className="w-3.5 h-3.5" />}
                >
                  {t.dashboard.reviewResponses}
                </Button>
              </div>
            )}

            {stats.pendingReentry > 0 && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                  <p className="text-xs sm:text-sm font-medium text-red-900 dark:text-red-200 truncate tabular-nums">
                    {fmt(t.dashboard.reentryAlertBanner, { count: stats.pendingReentry })}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate('/security')}
                  icon={<ArrowRight className="w-3.5 h-3.5" />}
                >
                  {t.dashboard.securityCenter}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* KPI Strip (Clickable, clean single-surface metrics) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/forms"
            className="group rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-700 block"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.dashboard.totalForms}
              </p>
              <Files className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
            </div>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-2 tabular-nums">
              {stats.totalForms}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {stats.publishedCount} {t.dashboard.currentlyPublished}
            </p>
          </Link>

          <Link
            to="/responses"
            className="group rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-700 block"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.dashboard.totalResponses}
              </p>
              <Inbox className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
            </div>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-2 tabular-nums">
              {stats.totalResponses}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t.dashboard.acrossAllForms}
            </p>
          </Link>

          <Link
            to="/security"
            className="group rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-700 block"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.dashboard.activeExams}
              </p>
              <ShieldAlert className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
            </div>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-2 tabular-nums">
              {stats.activeExams}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {stats.pendingReentry} {t.dashboard.pendingReentry}
            </p>
          </Link>

          <Link
            to="/analytics"
            className="group rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-700 block"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.dashboard.avgQuizScore}
              </p>
              <TrendingUp className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
            </div>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-2 tabular-nums">
              {stats.avgScorePct}%
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t.dashboard.basedOnGraded}
            </p>
          </Link>
        </div>

        {/* 12-Col Asymmetric Workspace: Forms (8) + Activity Feed (4) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Recently Edited Forms */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                {t.dashboard.recentlyEdited}
              </h3>
              <Link
                to="/forms"
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>{t.dashboard.viewAllForms}</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {/* Search, Filter, Sort Bar */}
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  placeholder={t.dashboard.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
                  {statusFilters.map((sf) => (
                    <button
                      key={sf.value}
                      type="button"
                      onClick={() => {
                        setStatusFilter(sf.value);
                        setPage(1);
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        statusFilter === sf.value
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {sf.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setSortBy((s) =>
                      s === 'updated' ? 'responses' : s === 'responses' ? 'title' : 'updated'
                    )
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>{sortLabel}</span>
                </button>
              </div>
            </div>

            {loading ? (
              <SkeletonRows count={4} />
            ) : paginatedForms.length === 0 ? (
              <EmptyState
                icon={<Files className="w-5 h-5" />}
                title={forms.length === 0 ? t.dashboard.emptyFirstTitle : t.dashboard.emptyMatchTitle}
                description={
                  forms.length === 0 ? t.dashboard.emptyFirstDesc : t.dashboard.emptyMatchDesc
                }
                action={
                  forms.length === 0 ? (
                    <Button
                      variant="primary"
                      onClick={handleCreate}
                      loading={creating}
                      icon={<FilePlus2 className="w-4 h-4" />}
                    >
                      {t.nav.createForm}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="border border-slate-200/90 dark:border-slate-800/90 rounded-xl bg-white dark:bg-[#0F172A] divide-y divide-slate-200/80 dark:divide-slate-800/80 overflow-hidden">
                {paginatedForms.map((f) => (
                  <div
                    key={f.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="min-w-0 flex items-start gap-3">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0 mt-1.5"
                        style={{ backgroundColor: f.themeColor || '#2563EB' }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <Link
                          to={`/forms/${f.id}/edit`}
                          className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate block"
                        >
                          {f.title}
                        </Link>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          <span
                            className={
                              f.status === 'published'
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : f.status === 'closed'
                                  ? 'text-amber-600 dark:text-amber-400 font-medium'
                                  : ''
                            }
                          >
                            {statusLabel(f.status)}
                          </span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{f.isQuiz ? t.common.examination : t.common.form}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>
                            {f.responseCount} {t.common.responses}
                          </span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>
                            {t.dashboard.updatedLabel} {formatRelativeTime(f.updatedAt)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 pl-5 sm:pl-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate(`/forms/${f.id}/edit`)}
                        icon={<PenSquare className="w-3.5 h-3.5" />}
                      >
                        {t.common.edit}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate(`/forms/${f.id}/preview`)}
                        icon={<Eye className="w-3.5 h-3.5" />}
                      >
                        {t.common.preview}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setShareTarget(f)}
                        icon={<Share2 className="w-3.5 h-3.5" />}
                      >
                        {t.common.share}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                <span className="tabular-nums">
                  {fmt(t.dashboard.pageOf, { page, total: totalPages })}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page === 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    {t.common.previous}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page === totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {t.common.next}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Recent Activity Feed */}
          <div className="lg:col-span-4 space-y-4">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.recentActivity}
            </h3>
            <Card padding="none">
              {loading ? (
                <div className="p-4 text-xs text-slate-500">{t.dashboard.loadingActivity}</div>
              ) : recentActivity.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t.dashboard.noActivity}
                </div>
              ) : (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                  {recentActivity.map((act) => (
                    <Link
                      key={act.id}
                      to={act.link}
                      className="block px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {act.title}
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="truncate">{act.subtitle}</span>
                        <span className="shrink-0 tabular-nums">
                          {formatRelativeTime(act.time)}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>

      <ShareDialog
        form={shareTarget}
        open={Boolean(shareTarget)}
        onClose={() => setShareTarget(null)}
        onFormUpdated={(updates) => {
          if (!shareTarget) return;
          setForms((prev) =>
            prev.map((f) => (f.id === shareTarget.id ? { ...f, ...updates } : f))
          );
          setShareTarget((prev) => (prev ? { ...prev, ...updates } : null));
        }}
      />
    </AppShell>
  );
}
