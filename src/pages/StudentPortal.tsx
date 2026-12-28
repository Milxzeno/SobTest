import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, FileCheck2, GraduationCap, Link2, Lock, Search } from 'lucide-react';
import { AppShell } from '../components/dashboard/AppShell';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonRows } from '../components/ui/LoadingState';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import { listPublishedForms } from '../services/forms';
import { listStudentResponses } from '../services/responses';
import type { Form, FormResponse } from '../types';
import { formatShortDate } from '../utils/formatters';

export default function StudentPortal() {
  const { user, authReady } = useAuth();
  const { t, fmt } = useLanguage();
  const navigate = useNavigate();
  const toast = useToast();

  const [joinInput, setJoinInput] = useState('');
  const [examSearch, setExamSearch] = useState('');
  const [publishedForms, setPublishedForms] = useState<Form[]>([]);
  const [myResponses, setMyResponses] = useState<FormResponse[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    Promise.all([listPublishedForms(), listStudentResponses(user.uid)])
      .then(([forms, responses]) => {
        setPublishedForms(forms);
        setMyResponses(responses);
      })
      .catch((err) =>
        toast.error('Failed to load portal', err instanceof Error ? err.message : undefined)
      )
      .finally(() => setLoading(false));
  }, [authReady, user, toast]);

  const filteredPublished = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    if (!q) return publishedForms;
    return publishedForms.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        (f.description && f.description.toLowerCase().includes(q))
    );
  }, [publishedForms, examSearch]);

  const handleJoinByLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) return;
    const match = raw.match(/\/exam\/([a-zA-Z0-9_-]+)/);
    const id = match ? match[1] : raw;
    navigate(`/exam/${id}`);
  };

  return (
    <AppShell title={t.portal.title}>
      <div className="space-y-8">
        {/* Focused Join by Link / Code Strip */}
        <Card padding="lg" className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t.portal.openTitle}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {t.portal.openDesc}
              </p>
            </div>
          </div>

          <form onSubmit={handleJoinByLink} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder={t.portal.placeholder}
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                className="w-full h-10 pl-10 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
              />
            </div>
            <Button type="submit" variant="primary" icon={<ArrowRight className="w-4 h-4" />}>
              {t.portal.openExam}
            </Button>
          </form>
        </Card>

        {/* Two-column Workspace: Available Exams & Submission History */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Published Forms Available */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  {t.portal.publishedTitle}
                </h3>
                {!loading && publishedForms.length > 0 && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {fmt(t.portal.availableCount, { count: filteredPublished.length })}
                  </span>
                )}
              </div>

              {publishedForms.length > 0 && (
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    placeholder={t.portal.searchExamsPlaceholder}
                    value={examSearch}
                    onChange={(e) => setExamSearch(e.target.value)}
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              )}
            </div>

            {loading ? (
              <SkeletonRows count={3} />
            ) : filteredPublished.length === 0 ? (
              <EmptyState
                icon={<GraduationCap className="w-5 h-5" />}
                title={t.portal.noPublishedTitle}
                description={t.portal.noPublishedDesc}
                action={
                  examSearch ? (
                    <Button variant="outline" size="sm" onClick={() => setExamSearch('')}>
                      {t.common.clearFilters}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="border border-slate-200/90 dark:border-slate-800/90 rounded-xl bg-white dark:bg-[#0F172A] divide-y divide-slate-200/80 dark:divide-slate-800/80 overflow-hidden">
                {filteredPublished.map((f) => (
                  <div
                    key={f.id}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {f.title}
                        </p>
                        {f.accessMode === 'restricted' && (
                          <Lock
                            className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                            aria-label={t.portal.codeRequired}
                          />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                        <span>{f.isQuiz ? `${f.totalPoints} ${t.common.pts}` : t.common.form}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>
                          {f.durationMinutes > 0 ? `${f.durationMinutes} min` : t.portal.untimed}
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>
                          {f.accessMode === 'restricted' ? t.portal.codeRequired : t.portal.openBtn}
                        </span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/exam/${f.id}`)}
                      icon={<ArrowRight className="w-3.5 h-3.5" />}
                    >
                      {t.portal.openBtn}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Past Submissions */}
          <div className="lg:col-span-5 space-y-4">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              {t.portal.mySubmissions}
            </h3>
            {loading ? (
              <SkeletonRows count={3} />
            ) : myResponses.length === 0 ? (
              <EmptyState
                icon={<FileCheck2 className="w-5 h-5" />}
                title={t.portal.noSubmissionsTitle}
                description={t.portal.noSubmissionsDesc}
              />
            ) : (
              <div className="border border-slate-200/90 dark:border-slate-800/90 rounded-xl bg-white dark:bg-[#0F172A] divide-y divide-slate-200/80 dark:divide-slate-800/80 overflow-hidden">
                {myResponses.map((r) => (
                  <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {r.formTitle}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                        <span>
                          {t.common.submitted} {formatShortDate(r.submittedAt)}
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{fmt(t.portal.attemptLabel, { num: r.attemptNumber })}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span
                          className={
                            r.gradingStatus === 'needs_review'
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : r.gradingStatus === 'graded' || r.gradingStatus === 'auto_graded'
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : ''
                          }
                        >
                          {r.gradingStatus === 'needs_review'
                            ? t.responses.needsReview
                            : r.gradingStatus === 'auto_graded'
                              ? t.responses.autoGraded
                              : r.gradingStatus === 'graded'
                                ? t.responses.graded
                                : t.responses.pending}
                        </span>
                      </p>
                    </div>
                    {r.maxScore > 0 && (
                      <div className="text-right shrink-0">
                        <p className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {r.totalScore}/{r.maxScore}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
