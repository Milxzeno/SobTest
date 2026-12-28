import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckSquare,
  Download,
  FileSpreadsheet,
  Inbox,
  Search,
  SlidersHorizontal,
  TrendingUp,
  X,
} from 'lucide-react';
import { AppShell } from '../components/dashboard/AppShell';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Dialog } from '../components/ui/Dialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Input, Textarea } from '../components/ui/Input';
import { SkeletonRows } from '../components/ui/LoadingState';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import { getFormQuestionsPublic, listCreatorForms } from '../services/forms';
import {
  autoGradePendingResponses,
  exportResponsesToCSV,
  exportResponsesToExcel,
  listCreatorResponses,
  saveManualGrade,
} from '../services/responses';
import type { Form, FormResponse, GradingStatus, Question } from '../types';
import { formatDateTime, toDate } from '../utils/formatters';

export default function Responses() {
  const { user, authReady } = useAuth();
  const { t, fmt } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();

  const initialFormId = searchParams.get('formId') || '';

  const [forms, setForms] = useState<Form[]>([]);
  const [responses, setResponses] = useState<FormResponse[]>([]);
  const [selectedFormId, setSelectedFormId] = useState(initialFormId);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | GradingStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [minScore, setMinScore] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Detail & Manual Grading Modal
  const [activeResponse, setActiveResponse] = useState<FormResponse | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<Question[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [editScores, setEditScores] = useState<Record<string, number>>({});
  const [editComments, setEditComments] = useState<Record<string, string>>({});
  const [overallComment, setOverallComment] = useState('');
  const [savingGrade, setSavingGrade] = useState(false);

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    setLoading(true);
    Promise.all([
      listCreatorForms(user.uid),
      listCreatorResponses(user.uid, selectedFormId || undefined),
    ])
      .then(async ([fList, rList]) => {
        setForms(fList);
        const graded = await autoGradePendingResponses(rList);
        setResponses(graded);
      })
      .catch((err) =>
        toast.error('Failed to load responses', err instanceof Error ? err.message : undefined)
      )
      .finally(() => setLoading(false));
  }, [authReady, user, selectedFormId, toast]);

  const hasAdvancedFilters = Boolean(dateFrom || dateTo || minScore);
  const hasAnyFilter = Boolean(
    selectedFormId || search || statusFilter !== 'all' || hasAdvancedFilters
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = minScore !== '' ? Number(minScore) : null;
    const fromMs = dateFrom ? new Date(dateFrom).getTime() : null;
    const toMs = dateTo ? new Date(dateTo + 'T23:59:59').getTime() : null;

    return responses.filter((r) => {
      if (selectedFormId && r.formId !== selectedFormId) return false;
      if (statusFilter !== 'all' && r.gradingStatus !== statusFilter) return false;
      if (
        q &&
        !r.respondentName.toLowerCase().includes(q) &&
        !r.respondentEmail.toLowerCase().includes(q) &&
        !r.formTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (min !== null && r.totalScore < min) return false;
      const subMs = toDate(r.submittedAt)?.getTime() || 0;
      if (fromMs && subMs < fromMs) return false;
      if (toMs && subMs > toMs) return false;
      return true;
    });
  }, [responses, selectedFormId, statusFilter, search, minScore, dateFrom, dateTo]);

  const summary = useMemo(() => {
    const scored = filtered.filter((r) => r.maxScore > 0);
    const avgPct =
      scored.length > 0
        ? Math.round(
            (scored.reduce((acc, r) => acc + r.totalScore / r.maxScore, 0) / scored.length) * 100
          )
        : 0;
    const needsReview = filtered.filter((r) => r.gradingStatus === 'needs_review').length;
    return { total: filtered.length, avgPct, needsReview };
  }, [filtered]);

  const liveGradingTotal = useMemo(() => {
    if (!activeResponse) return { total: 0, max: 0 };
    const total = activeQuestions.reduce(
      (sum, q) => sum + (Number(editScores[q.id]) || 0),
      0
    );
    const maxFromQuestions = activeQuestions.reduce((sum, q) => sum + (q.points || 0), 0);
    return {
      total,
      max: maxFromQuestions > 0 ? maxFromQuestions : activeResponse.maxScore,
    };
  }, [activeResponse, activeQuestions, editScores]);

  const openResponseDetail = async (resp: FormResponse) => {
    setActiveResponse(resp);
    setEditScores({ ...(resp.questionScores || {}) });
    setEditComments({ ...(resp.questionComments || {}) });
    setOverallComment(resp.overallComment || '');
    setLoadingQuestions(true);
    try {
      const qs = await getFormQuestionsPublic(resp.formId);
      setActiveQuestions(qs);
    } catch {
      setActiveQuestions([]);
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleSaveGrade = async () => {
    if (!activeResponse) return;
    setSavingGrade(true);
    try {
      await saveManualGrade({
        response: activeResponse,
        questions: activeQuestions,
        questionScores: editScores,
        questionComments: editComments,
        overallComment,
      });
      const updatedTotal = Object.values(editScores).reduce((a, b) => a + (Number(b) || 0), 0);
      setResponses((prev) =>
        prev.map((r) =>
          r.id === activeResponse.id
            ? {
                ...r,
                questionScores: editScores,
                questionComments: editComments,
                overallComment,
                totalScore: updatedTotal,
                gradingStatus: 'graded',
              }
            : r
        )
      );
      toast.success('Grades and comments saved');
      setActiveResponse(null);
    } catch (err) {
      toast.error('Failed to save grade', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingGrade(false);
    }
  };

  const handleExport = async (format: 'csv' | 'excel') => {
    if (filtered.length === 0) {
      toast.info('No responses to export');
      return;
    }
    const targetFormId = selectedFormId || filtered[0].formId;
    const qs = await getFormQuestionsPublic(targetFormId);
    const exportList = selectedFormId
      ? filtered
      : filtered.filter((r) => r.formId === targetFormId);
    const baseName = `sobtest-responses-${targetFormId}`;
    if (format === 'csv') {
      exportResponsesToCSV(exportList, qs, baseName);
    } else {
      exportResponsesToExcel(exportList, qs, baseName);
    }
    toast.success(`Exported ${exportList.length} responses`);
  };

  const handleClearFilters = () => {
    setSelectedFormId('');
    setSearchParams({});
    setSearch('');
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
    setMinScore('');
  };

  const gradingLabel = (gs: GradingStatus) =>
    gs === 'needs_review'
      ? t.responses.needsReview
      : gs === 'auto_graded'
        ? t.responses.autoGraded
        : gs === 'graded'
          ? t.responses.graded
          : t.responses.pending;

  return (
    <AppShell
      title={t.responses.title}
      actions={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleExport('csv')}
            icon={<Download className="w-3.5 h-3.5" />}
          >
            {t.responses.exportCsv}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleExport('excel')}
            icon={<FileSpreadsheet className="w-3.5 h-3.5" />}
          >
            {t.responses.exportExcel}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Interactive Summary Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`text-left rounded-xl border p-5 transition-colors cursor-pointer bg-white dark:bg-[#0F172A] ${
              statusFilter === 'all'
                ? 'border-slate-300 dark:border-slate-700'
                : 'border-slate-200/90 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.responses.matchingSubmissions}
              </p>
              <Inbox className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums">
              {summary.total}
            </p>
          </button>

          <Card>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.responses.avgScore}
              </p>
              <TrendingUp className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums">
              {summary.avgPct}%
            </p>
          </Card>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'needs_review' ? 'all' : 'needs_review'))
            }
            className={`text-left rounded-xl border p-5 transition-colors cursor-pointer bg-white dark:bg-[#0F172A] ${
              statusFilter === 'needs_review'
                ? 'border-amber-500 ring-1 ring-amber-500/20'
                : 'border-slate-200/90 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.responses.awaitingReview}
              </p>
              <CheckSquare
                className={`w-4 h-4 ${
                  summary.needsReview > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-400'
                }`}
              />
            </div>
            <p
              className={`text-2xl font-display font-bold mt-1.5 tabular-nums ${
                summary.needsReview > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {summary.needsReview}
            </p>
          </button>
        </div>

        {/* Clean Filter Bar + Collapsible Date & Score Filters */}
        <Card className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-4">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.responses.formExam}
              </label>
              <select
                value={selectedFormId}
                onChange={(e) => {
                  setSelectedFormId(e.target.value);
                  if (e.target.value) setSearchParams({ formId: e.target.value });
                  else setSearchParams({});
                }}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">{t.responses.allForms}</option>
                {forms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.responses.searchRespondent}
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  placeholder={t.responses.nameOrEmail}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full h-10 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div className="lg:col-span-3">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.responses.gradingStatus}
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | GradingStatus)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">{t.responses.allStatuses}</option>
                <option value="needs_review">{t.responses.needsReview}</option>
                <option value="auto_graded">{t.responses.autoGraded}</option>
                <option value="graded">{t.responses.graded}</option>
                <option value="pending">{t.responses.pending}</option>
              </select>
            </div>

            <div className="lg:col-span-2 flex items-center gap-2">
              <Button
                type="button"
                variant={showAdvanced || hasAdvancedFilters ? 'secondary' : 'outline'}
                size="md"
                className="flex-1"
                onClick={() => setShowAdvanced((v) => !v)}
                icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              >
                {t.common.filters}
              </Button>
              {hasAnyFilter && (
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  aria-label={t.common.clearFilters}
                  title={t.common.clearFilters}
                  onClick={handleClearFilters}
                  icon={<X className="w-3.5 h-3.5" />}
                >
                  {''}
                </Button>
              )}
            </div>
          </div>

          {(showAdvanced || hasAdvancedFilters) && (
            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label={t.responses.fromDate}
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
              <Input
                label={t.responses.toDate}
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
              <Input
                label={t.responses.minScore}
                type="number"
                placeholder="0"
                value={minScore}
                onChange={(e) => setMinScore(e.target.value)}
              />
            </div>
          )}
        </Card>

        {/* Responses Table */}
        {loading ? (
          <SkeletonRows count={5} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Inbox className="w-5 h-5" />}
            title={t.responses.noResponsesTitle}
            description={t.responses.noResponsesDesc}
            action={
              hasAnyFilter ? (
                <Button variant="outline" size="sm" onClick={handleClearFilters}>
                  {t.common.clearFilters}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">{t.responses.colRespondent}</th>
                  <th className="py-3 px-4">{t.responses.colForm}</th>
                  <th className="py-3 px-4">{t.responses.colSubmitted}</th>
                  <th className="py-3 px-4">{t.responses.colCompletion}</th>
                  <th className="py-3 px-4">{t.responses.colGrading}</th>
                  <th className="py-3 px-4 text-right">{t.responses.colScore}</th>
                  <th className="py-3 px-4 text-right">{t.responses.colReview}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80 text-sm">
                {filtered.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {r.respondentName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {r.respondentEmail}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 max-w-[220px] truncate">
                      {r.formTitle}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDateTime(r.submittedAt)}
                    </td>
                    <td className="py-3.5 px-4 text-xs capitalize text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {r.completionStatus.replace('_', ' ')}
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          r.gradingStatus === 'needs_review'
                            ? 'text-amber-600 dark:text-amber-400 font-medium'
                            : r.gradingStatus === 'graded' || r.gradingStatus === 'auto_graded'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {gradingLabel(r.gradingStatus)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {r.maxScore > 0 ? `${r.totalScore}/${r.maxScore}` : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <Button
                        size="sm"
                        variant={r.gradingStatus === 'needs_review' ? 'primary' : 'outline'}
                        onClick={() => openResponseDetail(r)}
                      >
                        {t.responses.viewAndGrade}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Individual Response & Manual Grading Dialog */}
      <Dialog
        open={Boolean(activeResponse)}
        onClose={() => setActiveResponse(null)}
        title={activeResponse?.respondentName || t.responses.title}
        description={
          activeResponse
            ? `${activeResponse.respondentEmail} · ${activeResponse.formTitle} · ${t.common.submitted} ${formatDateTime(activeResponse.submittedAt)}`
            : undefined
        }
        maxWidth="2xl"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            {liveGradingTotal.max > 0 ? (
              <div className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {t.responses.liveTotal}:{' '}
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {liveGradingTotal.total} / {liveGradingTotal.max}
                </span>{' '}
                {t.common.pts}
              </div>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2.5 ml-auto">
              <Button variant="outline" onClick={() => setActiveResponse(null)}>
                {t.common.close}
              </Button>
              <Button variant="primary" loading={savingGrade} onClick={handleSaveGrade}>
                {t.responses.saveGrade}
              </Button>
            </div>
          </div>
        }
      >
        {loadingQuestions ? (
          <p className="text-sm text-slate-500 py-8 text-center">{t.responses.loadingAnswers}</p>
        ) : (
          <div className="space-y-4">
            {activeQuestions.map((q, idx) => {
              const ans = activeResponse?.answers?.[q.id];
              const displayAnswer = Array.isArray(ans)
                ? ans.join(', ')
                : ans && typeof ans === 'object' && 'name' in ans
                  ? `${ans.name}`
                  : ans !== undefined && ans !== ''
                    ? String(ans)
                    : t.responses.noAnswerProvided;

              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {idx + 1}. {q.title || t.question.untitled}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {t.question.types[q.type]}
                      </p>
                    </div>
                    {q.points > 0 && (
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="text-xs text-slate-500">{t.responses.scoreColon}</label>
                        <input
                          type="number"
                          min={0}
                          max={q.points}
                          value={editScores[q.id] ?? 0}
                          onChange={(e) =>
                            setEditScores((prev) => ({
                              ...prev,
                              [q.id]: Math.max(
                                0,
                                Math.min(q.points, Number(e.target.value) || 0)
                              ),
                            }))
                          }
                          className="w-16 h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                        />
                        <span className="text-xs text-slate-400 tabular-nums">/ {q.points}</span>
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                    {ans && typeof ans === 'object' && 'url' in ans && ans.url !== '#preview-file' ? (
                      <a
                        href={ans.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 dark:text-blue-400 underline"
                      >
                        {fmt(t.responses.downloadUploadedFile, { name: ans.name })}
                      </a>
                    ) : (
                      displayAnswer
                    )}
                  </div>

                  <input
                    type="text"
                    placeholder={t.responses.optionalComment}
                    value={editComments[q.id] || ''}
                    onChange={(e) =>
                      setEditComments((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              );
            })}

            <Textarea
              label={t.responses.overallFeedback}
              placeholder={t.responses.overallFeedbackPlaceholder}
              value={overallComment}
              onChange={(e) => setOverallComment(e.target.value)}
            />
          </div>
        )}
      </Dialog>
    </AppShell>
  );
}
