import { useEffect, useMemo, useState } from 'react';
import { BarChart3, X } from 'lucide-react';
import { AppShell } from '../components/dashboard/AppShell';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { SkeletonRows } from '../components/ui/LoadingState';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import { getFormQuestionsPublic, listCreatorForms } from '../services/forms';
import { autoGradePendingResponses, listCreatorResponses } from '../services/responses';
import type { Form, FormResponse, Question } from '../types';
import { toDate } from '../utils/formatters';

export default function Analytics() {
  const { user, authReady } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();

  const [forms, setForms] = useState<Form[]>([]);
  const [responses, setResponses] = useState<FormResponse[]>([]);
  const [selectedFormId, setSelectedFormId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    setLoading(true);
    Promise.all([listCreatorForms(user.uid), listCreatorResponses(user.uid)])
      .then(async ([fList, rList]) => {
        setForms(fList);
        const graded = await autoGradePendingResponses(rList);
        setResponses(graded);
        if (fList.length > 0 && !selectedFormId) {
          setSelectedFormId(fList[0].id);
        }
      })
      .catch((err) =>
        toast.error('Failed to load analytics', err instanceof Error ? err.message : undefined)
      )
      .finally(() => setLoading(false));
  }, [authReady, user, toast, selectedFormId]);

  useEffect(() => {
    if (!selectedFormId) {
      setQuestions([]);
      return;
    }
    getFormQuestionsPublic(selectedFormId)
      .then(setQuestions)
      .catch(() => setQuestions([]));
  }, [selectedFormId]);

  const filteredResponses = useMemo(() => {
    const fromMs = dateFrom ? new Date(dateFrom).getTime() : null;
    const toMs = dateTo ? new Date(dateTo + 'T23:59:59').getTime() : null;
    return responses.filter((r) => {
      if (selectedFormId && r.formId !== selectedFormId) return false;
      const ms = toDate(r.submittedAt)?.getTime() || 0;
      if (fromMs && ms < fromMs) return false;
      if (toMs && ms > toMs) return false;
      return true;
    });
  }, [responses, selectedFormId, dateFrom, dateTo]);

  const metrics = useMemo(() => {
    const total = filteredResponses.length;
    const scored = filteredResponses.filter((r) => r.maxScore > 0);
    const pcts = scored.map((r) => Math.round((r.totalScore / r.maxScore) * 100));
    const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0;
    const highest = pcts.length ? Math.max(...pcts) : 0;
    const lowest = pcts.length ? Math.min(...pcts) : 0;
    const completed = filteredResponses.filter((r) => r.completionStatus === 'completed').length;
    const completionRate = total ? Math.round((completed / total) * 100) : 0;

    return { total, avg, highest, lowest, completionRate, pcts };
  }, [filteredResponses]);

  const distribution = useMemo(() => {
    const buckets = [
      { label: '0–20%', count: 0 },
      { label: '21–40%', count: 0 },
      { label: '41–60%', count: 0 },
      { label: '61–80%', count: 0 },
      { label: '81–100%', count: 0 },
    ];
    for (const p of metrics.pcts) {
      if (p <= 20) buckets[0].count++;
      else if (p <= 40) buckets[1].count++;
      else if (p <= 60) buckets[2].count++;
      else if (p <= 80) buckets[3].count++;
      else buckets[4].count++;
    }
    const maxCount = Math.max(1, ...buckets.map((b) => b.count));
    return buckets.map((b) => ({ ...b, pctHeight: Math.round((b.count / maxCount) * 100) }));
  }, [metrics.pcts]);

  const dailyTimeline = useMemo(() => {
    const map: Record<string, number> = {};
    filteredResponses.forEach((r) => {
      const d = toDate(r.submittedAt);
      if (!d) return;
      const key = d.toISOString().slice(0, 10);
      map[key] = (map[key] || 0) + 1;
    });
    const entries = Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10);
    const max = Math.max(1, ...entries.map(([, c]) => c));
    return entries.map(([date, count]) => ({
      date: date.slice(5),
      count,
      pctHeight: Math.round((count / max) * 100),
    }));
  }, [filteredResponses]);

  const questionAnalysis = useMemo(() => {
    return questions.map((q, idx) => {
      let answered = 0;
      let correct = 0;
      let incorrect = 0;
      let sumPoints = 0;

      filteredResponses.forEach((r) => {
        const ans = r.answers?.[q.id];
        const hasAnswer = Array.isArray(ans)
          ? ans.length > 0
          : typeof ans === 'number' ||
            (ans && typeof ans === 'object') ||
            (typeof ans === 'string' && ans.trim().length > 0);
        if (hasAnswer) answered++;

        const pts = Number(r.questionScores?.[q.id]) || 0;
        sumPoints += pts;
        if (q.points > 0) {
          if (pts >= q.points) correct++;
          else if (hasAnswer) incorrect++;
        }
      });

      const total = filteredResponses.length || 1;
      const correctPct = q.points > 0 ? Math.round((correct / total) * 100) : 0;
      const incorrectPct = q.points > 0 ? Math.round((incorrect / total) * 100) : 0;
      const avgPts = filteredResponses.length
        ? (sumPoints / filteredResponses.length).toFixed(1)
        : '0.0';
      const difficultyLevel =
        q.points === 0
          ? 'Unscored'
          : correctPct >= 75
            ? 'Easy'
            : correctPct >= 40
              ? 'Medium'
              : 'Hard';
      const difficultyLabel =
        q.points === 0
          ? t.analytics.diffUnscored
          : correctPct >= 75
            ? t.analytics.diffEasy
            : correctPct >= 40
              ? t.analytics.diffMedium
              : t.analytics.diffHard;

      return {
        id: q.id,
        label: `Q${idx + 1}. ${q.title || t.question.untitled}`,
        type: t.question.types[q.type],
        answeredPct: Math.round((answered / total) * 100),
        correctPct,
        incorrectPct,
        avgPts,
        maxPts: q.points,
        difficultyLevel,
        difficultyLabel,
      };
    });
  }, [questions, filteredResponses, t]);

  return (
    <AppShell title={t.analytics.title}>
      <div className="space-y-6">
        {/* Filter Bar */}
        <Card className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t.analytics.selectForm}
            </label>
            <select
              value={selectedFormId}
              onChange={(e) => setSelectedFormId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="">{t.analytics.allForms}</option>
              {forms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <Input
              label={t.analytics.fromDate}
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div className="sm:col-span-3">
            <Input
              label={t.analytics.toDate}
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          <div className="sm:col-span-1 flex justify-end">
            {(dateFrom || dateTo) && (
              <Button
                type="button"
                variant="outline"
                size="md"
                aria-label={t.common.clearFilters}
                title={t.common.clearFilters}
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                icon={<X className="w-4 h-4" />}
              >
                {''}
              </Button>
            )}
          </div>
        </Card>

        {loading ? (
          <SkeletonRows count={4} />
        ) : filteredResponses.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="w-5 h-5" />}
            title={t.analytics.noDataTitle}
            description={t.analytics.noDataDesc}
          />
        ) : (
          <>
            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <Card>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.analytics.totalSubmissions}
                </p>
                <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums">
                  {metrics.total}
                </p>
              </Card>
              <Card>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.analytics.avgScore}
                </p>
                <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums">
                  {metrics.avg}%
                </p>
              </Card>
              <Card>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.analytics.highestScore}
                </p>
                <p className="text-2xl font-display font-bold mt-1.5 tabular-nums text-emerald-600 dark:text-emerald-400">
                  {metrics.highest}%
                </p>
              </Card>
              <Card>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.analytics.lowestScore}
                </p>
                <p className="text-2xl font-display font-bold mt-1.5 tabular-nums text-amber-600 dark:text-amber-400">
                  {metrics.lowest}%
                </p>
              </Card>
              <Card className="col-span-2 lg:col-span-1">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.analytics.completionRate}
                </p>
                <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums">
                  {metrics.completionRate}%
                </p>
              </Card>
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card padding="lg" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.analytics.scoreDistribution}
                  </h2>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {metrics.pcts.length} {t.common.responses}
                  </span>
                </div>
                <div className="h-52 flex items-end justify-between gap-3 pt-4 border-b border-slate-200 dark:border-slate-800 pb-2">
                  {distribution.map((bucket) => (
                    <div
                      key={bucket.label}
                      className="flex-1 flex flex-col items-center gap-2 h-full justify-end"
                    >
                      <span className="text-xs font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                        {bucket.count}
                      </span>
                      <div className="w-full max-w-[52px] bg-slate-100 dark:bg-slate-800/80 rounded-t-md h-32 flex items-end overflow-hidden">
                        <div
                          className="w-full bg-blue-600 dark:bg-blue-500 rounded-t-md transition-all duration-300"
                          style={{ height: `${bucket.count === 0 ? 0 : Math.max(6, bucket.pctHeight)}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {bucket.label}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card padding="lg" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.analytics.submissionsByDate}
                  </h2>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {filteredResponses.length} {t.common.responses}
                  </span>
                </div>
                {dailyTimeline.length === 0 ? (
                  <p className="text-xs text-slate-500 py-16 text-center">
                    {t.analytics.noDatedSubmissions}
                  </p>
                ) : (
                  <div className="h-52 flex items-end justify-between gap-2 pt-4 border-b border-slate-200 dark:border-slate-800 pb-2">
                    {dailyTimeline.map((pt) => (
                      <div
                        key={pt.date}
                        className="flex-1 flex flex-col items-center gap-2 h-full justify-end"
                      >
                        <span className="text-xs font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                          {pt.count}
                        </span>
                        <div className="w-full max-w-[42px] bg-slate-100 dark:bg-slate-800/80 rounded-t-md h-32 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-slate-800 dark:bg-slate-200 rounded-t-md transition-all duration-300"
                            style={{ height: `${Math.max(8, pt.pctHeight)}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {pt.date}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {/* Question Item Analysis */}
            {questionAnalysis.length > 0 && (
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] overflow-x-auto">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.analytics.itemAnalysisTitle}
                  </h2>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">{t.analytics.colQuestion}</th>
                      <th className="py-3 px-4">{t.analytics.colType}</th>
                      <th className="py-3 px-4 text-right">{t.analytics.colAnswered}</th>
                      <th className="py-3 px-4 text-right">{t.analytics.colCorrect}</th>
                      <th className="py-3 px-4 text-right">{t.analytics.colIncorrect}</th>
                      <th className="py-3 px-4 text-right">{t.analytics.colAvgPts}</th>
                      <th className="py-3 px-4">{t.analytics.colDifficulty}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80 text-sm">
                    {questionAnalysis.map((qa) => (
                      <tr
                        key={qa.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                          {qa.label}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {qa.type}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="w-14 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden hidden sm:block">
                              <div
                                className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                                style={{ width: `${qa.answeredPct}%` }}
                              />
                            </div>
                            <span>{qa.answeredPct}%</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-emerald-600 dark:text-emerald-400">
                          {qa.maxPts > 0 ? `${qa.correctPct}%` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-red-600 dark:text-red-400">
                          {qa.maxPts > 0 ? `${qa.incorrectPct}%` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                          {qa.maxPts > 0 ? `${qa.avgPts}/${qa.maxPts}` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              qa.difficultyLevel === 'Hard'
                                ? 'text-red-600 dark:text-red-400'
                                : qa.difficultyLevel === 'Medium'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : qa.difficultyLevel === 'Easy'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-400'
                            }
                          >
                            {qa.difficultyLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
