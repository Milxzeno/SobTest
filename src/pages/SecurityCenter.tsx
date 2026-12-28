import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Info,
  Lock,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/dashboard/AppShell';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Dialog } from '../components/ui/Dialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Textarea } from '../components/ui/Input';
import { SkeletonRows } from '../components/ui/LoadingState';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import { listCreatorActiveSessions } from '../services/exams';
import {
  listCreatorIncidents,
  resolveReentryRequest,
  reviewSecurityIncident,
  subscribeCreatorReentryRequests,
} from '../services/security';
import type { ExamIncident, ExamSession, ReentryRequest } from '../types';
import { formatDateTime } from '../utils/formatters';

export default function SecurityCenter() {
  const { user, authReady } = useAuth();
  const { t, fmt } = useLanguage();
  const toast = useToast();

  const [requests, setRequests] = useState<ReentryRequest[]>([]);
  const [incidents, setIncidents] = useState<ExamIncident[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'reentry' | 'incidents' | 'sessions'>('reentry');
  const [incidentFilter, setIncidentFilter] = useState<'all' | 'unreviewed' | 'critical'>('all');

  const [resolveTarget, setResolveTarget] = useState<{
    req: ReentryRequest;
    decision: 'approved' | 'denied';
  } | null>(null);
  const [reviewerComment, setReviewerComment] = useState('');
  const [resolving, setResolving] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<ExamIncident | null>(null);
  const [incidentNote, setIncidentNote] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    setLoading(true);

    const unsubReentry = subscribeCreatorReentryRequests(user.uid, setRequests);
    Promise.all([listCreatorIncidents(user.uid), listCreatorActiveSessions(user.uid)])
      .then(([inc, ses]) => {
        setIncidents(inc);
        setSessions(ses);
      })
      .catch((err) =>
        toast.error('Failed to load security data', err instanceof Error ? err.message : undefined)
      )
      .finally(() => setLoading(false));

    return unsubReentry;
  }, [authReady, user, toast]);

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests]
  );

  const unreviewedCount = useMemo(
    () => incidents.filter((inc) => !inc.reviewed).length,
    [incidents]
  );

  const activeSessionsCount = useMemo(
    () => sessions.filter((s) => s.status === 'active' || s.status === 'locked').length,
    [sessions]
  );

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (incidentFilter === 'unreviewed') return !inc.reviewed;
      if (incidentFilter === 'critical') return inc.severity === 'critical';
      return true;
    });
  }, [incidents, incidentFilter]);

  const handleResolveReentry = async () => {
    if (!resolveTarget || !user) return;
    setResolving(true);
    try {
      await resolveReentryRequest({
        request: resolveTarget.req,
        decision: resolveTarget.decision,
        reviewerId: user.uid,
        reviewerComment,
      });
      const updatedIncidents = await listCreatorIncidents(user.uid);
      setIncidents(updatedIncidents);
      toast.success(
        resolveTarget.decision === 'approved' ? 'Re-entry approved' : 'Re-entry denied'
      );
      setResolveTarget(null);
      setReviewerComment('');
    } catch (err) {
      toast.error('Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setResolving(false);
    }
  };

  const handleSaveIncidentReview = async () => {
    if (!reviewTarget) return;
    setSavingReview(true);
    try {
      await reviewSecurityIncident(reviewTarget.id, true, incidentNote);
      setIncidents((prev) =>
        prev.map((item) =>
          item.id === reviewTarget.id
            ? { ...item, reviewed: true, reviewerNote: incidentNote }
            : item
        )
      );
      toast.success('Incident marked as reviewed');
      setReviewTarget(null);
      setIncidentNote('');
    } catch (err) {
      toast.error('Failed to update incident', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <AppShell title={t.security.title}>
      <div className="space-y-6">
        {/* Compact 3-Metric Security Overview */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('reentry')}
            className={`text-left rounded-xl border p-5 transition-colors cursor-pointer bg-white dark:bg-[#0F172A] ${
              activeTab === 'reentry'
                ? 'border-blue-600/70 ring-1 ring-blue-600/15'
                : 'border-slate-200/90 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.security.pendingReentry}
              </p>
              <Lock
                className={`w-4 h-4 ${
                  pendingRequests.length > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-400'
                }`}
              />
            </div>
            <p
              className={`text-2xl font-display font-bold mt-1.5 tabular-nums ${
                pendingRequests.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {pendingRequests.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('incidents')}
            className={`text-left rounded-xl border p-5 transition-colors cursor-pointer bg-white dark:bg-[#0F172A] ${
              activeTab === 'incidents'
                ? 'border-blue-600/70 ring-1 ring-blue-600/15'
                : 'border-slate-200/90 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.security.unreviewedIncidents}
              </p>
              <ShieldAlert
                className={`w-4 h-4 ${
                  unreviewedCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-400'
                }`}
              />
            </div>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums">
              {unreviewedCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sessions')}
            className={`text-left rounded-xl border p-5 transition-colors cursor-pointer bg-white dark:bg-[#0F172A] ${
              activeTab === 'sessions'
                ? 'border-blue-600/70 ring-1 ring-blue-600/15'
                : 'border-slate-200/90 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.security.activeSessionsCount}
              </p>
              <Activity className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums">
              {activeSessionsCount}
            </p>
          </button>
        </div>

        {/* Quiet Policy Notice */}
        <Card className="flex items-start gap-3 py-4">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.security.policyTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.security.policyDesc}
            </p>
          </div>
        </Card>

        {/* Segmented Queue Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('reentry')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeTab === 'reentry'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t.security.tabReentry} ({requests.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('incidents')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeTab === 'incidents'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t.security.tabIncidents} ({incidents.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sessions')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeTab === 'sessions'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t.security.tabSessions} ({sessions.length})
            </button>
          </div>

          {activeTab === 'incidents' && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 self-start sm:self-auto">
              {(['all', 'unreviewed', 'critical'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setIncidentFilter(f)}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                    incidentFilter === f
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {f === 'all'
                    ? t.security.filterAll
                    : f === 'unreviewed'
                      ? t.security.filterUnreviewed
                      : t.security.filterCritical}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tab 1: Re-entry Requests */}
        {activeTab === 'reentry' && (
          <div className="space-y-4">
            {loading ? (
              <SkeletonRows count={2} />
            ) : requests.length === 0 ? (
              <EmptyState
                icon={<Lock className="w-5 h-5" />}
                title={t.security.noReentryTitle}
                description={t.security.noReentryDesc}
              />
            ) : (
              <div className="border border-slate-200/90 dark:border-slate-800/90 rounded-xl bg-white dark:bg-[#0F172A] divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {requests.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {req.studentName}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          ({req.studentEmail})
                        </span>
                        <span className="text-xs text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            req.status === 'approved'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : req.status === 'denied'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {req.status === 'approved'
                            ? t.common.approved
                            : req.status === 'denied'
                              ? t.common.denied
                              : t.common.pending}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {t.security.examLabel} <strong>{req.formTitle}</strong> ·{' '}
                        {t.security.requestedLabel} {formatDateTime(req.requestedAt)}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.security.studentNote} &ldquo;{req.reason}&rdquo;
                      </p>
                      {req.authorizationCode && (
                        <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                          {t.security.authToken} {req.authorizationCode}
                        </p>
                      )}
                    </div>

                    {req.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => setResolveTarget({ req, decision: 'approved' })}
                          icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                        >
                          {t.security.approveReentry}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setResolveTarget({ req, decision: 'denied' })}
                          icon={<XCircle className="w-3.5 h-3.5" />}
                        >
                          {t.security.deny}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Security Incident Log */}
        {activeTab === 'incidents' && (
          <div className="space-y-4">
            {loading ? (
              <SkeletonRows count={4} />
            ) : filteredIncidents.length === 0 ? (
              <EmptyState
                icon={<ShieldAlert className="w-5 h-5" />}
                title={t.security.noIncidentsTitle}
                description={t.security.noIncidentsDesc}
              />
            ) : (
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">{t.security.colStudent}</th>
                      <th className="py-3 px-4">{t.security.colEvent}</th>
                      <th className="py-3 px-4">{t.security.colSeverity}</th>
                      <th className="py-3 px-4">{t.security.colTimestamp}</th>
                      <th className="py-3 px-4 text-right">{t.security.colReview}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80 text-sm">
                    {filteredIncidents.map((inc) => (
                      <tr
                        key={inc.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {inc.studentName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {inc.studentEmail}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 capitalize">
                            {inc.eventType.replace('_', ' ')}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-md">
                            {inc.description}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs capitalize whitespace-nowrap">
                          <span
                            className={
                              inc.severity === 'critical'
                                ? 'text-red-600 dark:text-red-400 font-medium'
                                : inc.severity === 'warning'
                                  ? 'text-amber-600 dark:text-amber-400 font-medium'
                                  : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {inc.severity}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDateTime(inc.occurredAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {inc.reviewed ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                              <Check className="w-3.5 h-3.5" />
                              {t.security.reviewed}
                            </span>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setReviewTarget(inc);
                                setIncidentNote(inc.reviewerNote || '');
                              }}
                            >
                              {t.security.review}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Live Exam Sessions Summary */}
        {activeTab === 'sessions' && (
          <div className="space-y-4">
            {loading ? (
              <SkeletonRows count={4} />
            ) : sessions.length === 0 ? (
              <EmptyState
                icon={<Activity className="w-5 h-5" />}
                title={fmt(t.security.recentSessionsTitle, { count: 0 })}
                description={t.security.noIncidentsDesc}
              />
            ) : (
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">{t.security.colStudent}</th>
                      <th className="py-3 px-4">{t.security.colMode}</th>
                      <th className="py-3 px-4">{t.security.colStatus}</th>
                      <th className="py-3 px-4 text-right">{t.security.colFocusEvents}</th>
                      <th className="py-3 px-4">{t.security.colStarted}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80 text-sm">
                    {sessions.slice(0, 25).map((s) => (
                      <tr
                        key={s.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {s.studentName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {s.studentEmail}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {s.securityMode === 'strict'
                            ? t.common.strict
                            : s.securityMode === 'basic'
                              ? t.common.basic
                              : t.common.disabled}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              s.status === 'locked'
                                ? 'text-red-600 dark:text-red-400'
                                : s.status === 'active'
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : s.status === 'submitted'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {s.status === 'active'
                              ? t.common.active
                              : s.status === 'locked'
                                ? t.common.locked
                                : s.status === 'submitted'
                                  ? t.common.submitted
                                  : t.common.expired}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                          {s.violationCount}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDateTime(s.startedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Resolve Re-entry Dialog */}
      <Dialog
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title={
          resolveTarget?.decision === 'approved'
            ? t.security.approveTitle
            : t.security.denyTitle
        }
        description={
          resolveTarget
            ? `${resolveTarget.req.studentName} · ${resolveTarget.req.formTitle}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setResolveTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button
              variant={resolveTarget?.decision === 'approved' ? 'primary' : 'danger'}
              loading={resolving}
              onClick={handleResolveReentry}
            >
              {resolveTarget?.decision === 'approved'
                ? t.security.authorizeUnlock
                : t.security.confirmDenial}
            </Button>
          </>
        }
      >
        <Textarea
          label={t.security.reviewerNoteLabel}
          placeholder={t.security.reviewerNotePlaceholder}
          value={reviewerComment}
          onChange={(e) => setReviewerComment(e.target.value)}
        />
      </Dialog>

      {/* Review Incident Dialog */}
      <Dialog
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={t.security.reviewIncidentTitle}
        description={reviewTarget?.description}
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" loading={savingReview} onClick={handleSaveIncidentReview}>
              {t.security.markReviewed}
            </Button>
          </>
        }
      >
        <Textarea
          label={t.security.reviewNotesLabel}
          placeholder={t.security.reviewNotesPlaceholder}
          value={incidentNote}
          onChange={(e) => setIncidentNote(e.target.value)}
        />
      </Dialog>
    </AppShell>
  );
}
