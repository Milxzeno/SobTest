import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  Maximize2,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Dialog } from '../components/ui/Dialog';
import { Input, Textarea } from '../components/ui/Input';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { LoadingSpinner } from '../components/ui/LoadingState';
import { QuestionRenderer } from '../components/forms/QuestionRenderer';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import { useExamSecurity } from '../hooks/useExamSecurity';
import {
  getFormAnswerKeys,
  getFormById,
  getFormQuestionsPublic,
} from '../services/forms';
import {
  getStudentExamSessionsForForm,
  saveExamDraftAnswers,
  startExamSession,
  subscribeExamSession,
} from '../services/exams';
import { gradeResponseAgainstKeys, submitFormResponse } from '../services/responses';
import { submitReentryRequest } from '../services/security';
import { verifyAndConsumeAccessCode } from '../services/tokens';
import type {
  AnswerKey,
  AnswerValue,
  CompletionStatus,
  ExamSession,
  Form,
  Question,
} from '../types';
import { formatTimer, shuffleArray, toDate } from '../utils/formatters';

export default function ExamPage() {
  const { formId } = useParams<{ formId: string }>();
  const navigate = useNavigate();
  const { user, profile, authReady } = useAuth();
  const { t, fmt } = useLanguage();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [pastSessions, setPastSessions] = useState<ExamSession[]>([]);
  const [activeSession, setActiveSession] = useState<ExamSession | null>(null);

  // Access code gate
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [verifiedTokenId, setVerifiedTokenId] = useState<string>('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [codeError, setCodeError] = useState('');

  // Exam state
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [warningBanner, setWarningBanner] = useState<string | null>(null);

  // Strict lock re-entry request state
  const [reentryReason, setReentryReason] = useState('');
  const [requestingReentry, setRequestingReentry] = useState(false);
  const [reentrySent, setReentrySent] = useState(false);

  // Post-submission state
  const [submittedResponseId, setSubmittedResponseId] = useState<string | null>(null);
  const [postAnswerKeys, setPostAnswerKeys] = useState<Record<string, AnswerKey>>({});

  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmittedRef = useRef(false);

  const storageKey = formId && user ? `sobtest_draft_${formId}_${user.uid}` : '';

  // Load form, questions, and student's prior sessions
  useEffect(() => {
    if (!authReady || !user || !formId) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const [f, qList, sessions] = await Promise.all([
          getFormById(formId!),
          getFormQuestionsPublic(formId!),
          getStudentExamSessionsForForm(user!.uid, formId!),
        ]);

        if (cancelled) return;
        setForm(f);

        if (f) {
          let ordered = [...qList];
          if (f.randomizeQuestions) {
            ordered = shuffleArray(ordered);
          }
          if (f.randomizeOptions) {
            ordered = ordered.map((q) =>
              q.options && q.options.length > 1 ? { ...q, options: shuffleArray(q.options) } : q
            );
          }
          setQuestions(ordered);
        }

        setPastSessions(sessions);

        // Resume any open active/locked session
        const openSession = sessions.find(
          (s) => s.status === 'active' || s.status === 'locked'
        );
        if (openSession) {
          setActiveSession(openSession);
          let restoredAnswers = openSession.draftAnswers || {};
          if (storageKey) {
            try {
              const raw = sessionStorage.getItem(storageKey);
              if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed?.sessionId === openSession.id && parsed.answers) {
                  restoredAnswers = { ...restoredAnswers, ...parsed.answers };
                }
              }
            } catch {
              // Ignore malformed sessionStorage
            }
          }
          setAnswers(restoredAnswers);
          setFlagged(openSession.flaggedQuestions || []);
        }
      } catch (err) {
        toast.error('Failed to load examination', err instanceof Error ? err.message : undefined);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, formId, storageKey, toast]);

  // Real-time subscription to active/locked session (so creator unlock immediately restores exam!)
  const activeSessionId = activeSession?.id;
  useEffect(() => {
    if (!activeSessionId) return;
    const unsub = subscribeExamSession(activeSessionId, (updated) => {
      if (updated) {
        setActiveSession(updated);
        if (updated.status === 'active') {
          setReentrySent(false);
        }
      }
    });
    return unsub;
  }, [activeSessionId]);

  const handleSecurityWarning = useCallback(
    (msg: string, locked: boolean) => {
      setWarningBanner(msg);
      if (locked) {
        toast.warning('Examination locked', msg);
      } else {
        toast.warning('Security notice', msg);
      }
    },
    [toast]
  );

  const { isFullscreen, enterFullscreen } = useExamSecurity({
    form,
    session: activeSession,
    studentName: profile?.displayName || user?.displayName || 'Student',
    studentEmail: profile?.email || user?.email || '',
    draftAnswers: answers,
    flaggedQuestions: flagged,
    onWarning: handleSecurityWarning,
  });

  // Persist crash-recovery buffer in sessionStorage + debounced Firestore auto-save
  const updateAnswer = (questionId: string, val: AnswerValue) => {
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: val };
      if (storageKey && activeSession) {
        try {
          sessionStorage.setItem(
            storageKey,
            JSON.stringify({ sessionId: activeSession.id, answers: next })
          );
        } catch {
          // Ignore storage quota issues
        }
      }
      return next;
    });
  };

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);

    autoSaveTimerRef.current = setTimeout(() => {
      void saveExamDraftAnswers(activeSession.id, answers, flagged).catch(() => {});
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [answers, flagged, activeSession]);

  const handleFinalSubmit = useCallback(
    async (completionStatus: CompletionStatus = 'completed') => {
      if (!form || !activeSession || !user || submitting) return;
      setSubmitting(true);
      try {
        const responseId = await submitFormResponse({
          form,
          sessionId: activeSession.id,
          attemptNumber: activeSession.attemptNumber,
          respondentId: user.uid,
          respondentName: profile?.displayName || user.displayName || 'Respondent',
          respondentEmail: profile?.email || user.email || '',
          answers,
          completionStatus,
        });

        if (storageKey) {
          sessionStorage.removeItem(storageKey);
        }

        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => {});
        }

        // Only after submittedReceipt exists can student read answerKeys if permitted
        if (form.isQuiz && form.showCorrectAnswersAfterSubmit) {
          try {
            const keys = await getFormAnswerKeys(form.id);
            setPostAnswerKeys(keys);
          } catch {
            // Answer keys hidden
          }
        }

        setSubmittedResponseId(responseId);
        setConfirmSubmitOpen(false);
        toast.success('Submission recorded');
      } catch (err) {
        toast.error('Submission failed', err instanceof Error ? err.message : undefined);
      } finally {
        setSubmitting(false);
      }
    },
    [form, activeSession, user, profile, answers, storageKey, submitting, toast]
  );

  // Countdown Timer
  useEffect(() => {
    if (!form || !activeSession || form.durationMinutes <= 0 || submittedResponseId) return;
    if (activeSession.status !== 'active' && activeSession.status !== 'locked') return;

    const startMs = toDate(activeSession.startedAt)?.getTime() || Date.now();
    const endMs = startMs + form.durationMinutes * 60 * 1000;

    const tick = () => {
      const rem = Math.max(0, Math.floor((endMs - Date.now()) / 1000));
      setRemainingSeconds(rem);
      if (rem === 0 && !autoSubmittedRef.current && activeSession.status === 'active') {
        autoSubmittedRef.current = true;
        toast.warning('Time expired', 'Submitting your saved answers automatically.');
        void handleFinalSubmit('timed_out');
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [form, activeSession, submittedResponseId, handleFinalSubmit, toast]);

  const completedAttempts = useMemo(
    () => pastSessions.filter((s) => s.status === 'submitted' || s.status === 'expired').length,
    [pastSessions]
  );

  const answeredCount = useMemo(
    () =>
      questions.filter((q) => {
        const val = answers[q.id];
        if (Array.isArray(val)) return val.length > 0;
        if (typeof val === 'number') return true;
        if (val && typeof val === 'object' && 'name' in val) return true;
        return typeof val === 'string' && val.trim().length > 0;
      }).length,
    [questions, answers]
  );

  const missingRequired = useMemo(
    () =>
      questions.filter((q) => {
        if (!q.required) return false;
        const val = answers[q.id];
        if (Array.isArray(val)) return val.length === 0;
        if (typeof val === 'number') return false;
        if (val && typeof val === 'object' && 'name' in val) return false;
        return typeof val !== 'string' || val.trim().length === 0;
      }),
    [questions, answers]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <LoadingSpinner label={t.exam.preparing} />
      </div>
    );
  }

  if (!form) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <Card className="max-w-md w-full text-center space-y-4">
          <h1 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
            {t.exam.notAvailable}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.exam.notAvailableDesc}
          </p>
          <Button variant="outline" onClick={() => navigate('/join')}>
            {t.exam.backToPortal}
          </Button>
        </Card>
      </div>
    );
  }

  const nowMs = Date.now();
  const beforeStart = form.startDate && new Date(form.startDate).getTime() > nowMs;
  const afterEnd = form.endDate && new Date(form.endDate).getTime() < nowMs;
  const responseLimitHit = form.maxResponses > 0 && form.responseCount >= form.maxResponses;
  const attemptLimitHit = form.maxAttempts > 0 && completedAttempts >= form.maxAttempts;

  // Post-Submission Summary Screen
  if (submittedResponseId) {
    const gradedPreview =
      form.isQuiz && form.showCorrectAnswersAfterSubmit && Object.keys(postAnswerKeys).length > 0
        ? gradeResponseAgainstKeys(questions, postAnswerKeys, answers)
        : null;

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4">
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="flex justify-end">
            <LanguageSwitcher compact />
          </div>
          <Card padding="lg" className="text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
              {t.exam.submissionConfirmed}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {fmt(t.exam.recordedDesc, { title: form.title })}
            </p>
            <p className="text-xs font-mono text-slate-400">{t.exam.receiptId} {submittedResponseId}</p>

            {form.isQuiz && form.showScoreAfterSubmit && gradedPreview && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.exam.autoGradedScore}</p>
                <p className="text-3xl font-display font-bold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
                  {gradedPreview.autoScore} / {form.totalPoints}
                </p>
                {gradedPreview.needsManualReview && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t.exam.manualReviewNote}
                  </p>
                )}
              </div>
            )}

            <div className="pt-2 flex justify-center gap-3">
              <Button variant="outline" onClick={() => navigate('/join')}>
                {t.exam.returnToPortal}
              </Button>
            </div>
          </Card>

          {gradedPreview && (
            <div className="space-y-4">
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                {t.exam.answerReview}
              </h2>
              {questions.map((q, idx) => {
                const key = postAnswerKeys[q.id];
                const earned = gradedPreview.questionScores[q.id] ?? 0;
                return (
                  <Card key={q.id} className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {idx + 1}. {q.title}
                      </p>
                      <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                        {earned}/{q.points} {t.common.pts}
                      </span>
                    </div>
                    {key?.correctAnswers?.length > 0 && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">
                        {t.exam.correctAnswer} {key.correctAnswers.join(', ')}
                      </p>
                    )}
                    {key?.feedback && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.exam.feedback} {key.feedback}
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Pre-exam Gate & Briefing Screen
  if (!activeSession) {
    const blockedReason =
      form.status !== 'published'
        ? t.exam.blockedNotAccepting
        : beforeStart
          ? t.exam.blockedNotOpen
          : afterEnd
            ? t.exam.blockedPastDeadline
            : responseLimitHit
              ? t.exam.blockedMaxResponses
              : attemptLimitHit
                ? fmt(t.exam.blockedMaxAttempts, { max: form.maxAttempts })
                : null;

    const needsCode = form.accessMode === 'restricted' && !verifiedTokenId;

    const handleVerifyCode = async () => {
      setCodeError('');
      setVerifyingCode(true);
      try {
        const res = await verifyAndConsumeAccessCode(form.id, accessCodeInput);
        if (!res.valid || !res.tokenId) {
          setCodeError(res.error || 'Invalid access code.');
        } else {
          setVerifiedTokenId(res.tokenId);
          toast.success('Access code verified');
        }
      } catch (err) {
        setCodeError(err instanceof Error ? err.message : 'Verification failed.');
      } finally {
        setVerifyingCode(false);
      }
    };

    const handleBeginExam = async () => {
      if (!user) return;
      setStarting(true);
      try {
        if (form.securityMode === 'strict') {
          await enterFullscreen();
        }
        const session = await startExamSession({
          form,
          studentId: user.uid,
          studentName: profile?.displayName || user.displayName || 'Student',
          studentEmail: profile?.email || user?.email || '',
          attemptNumber: completedAttempts + 1,
          accessTokenId: verifiedTokenId,
        });
        setActiveSession(session);
      } catch (err) {
        toast.error('Unable to start session', err instanceof Error ? err.message : undefined);
      } finally {
        setStarting(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4">
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={() => navigate('/join')}>
              {t.exam.backToPortal}
            </Button>
            <LanguageSwitcher compact />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="h-2.5 w-full" style={{ backgroundColor: form.themeColor || '#2563EB' }} />
            {form.coverImage && (
              <div className="aspect-[3/1] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-800">
                <img src={form.coverImage} alt={form.title} className="w-full h-full object-cover" />
              </div>
            )}
            <div className="p-6 space-y-4">
              <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
                {form.title}
              </h1>
              {form.description && (
                <p className="text-sm text-slate-600 dark:text-slate-400">{form.description}</p>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 tabular-nums">
                <span>{questions.length} {t.common.questions}</span>
                {form.isQuiz && <span>{fmt(t.preview.totalPoints, { pts: form.totalPoints })}</span>}
                <span>
                  {form.durationMinutes > 0
                    ? fmt(t.preview.minLimit, { min: form.durationMinutes })
                    : t.portal.untimed}
                </span>
                <span>
                  {fmt(t.exam.attemptOf, { current: completedAttempts + 1 })}
                  {form.maxAttempts > 0 ? ` / ${form.maxAttempts}` : ''}
                </span>
              </div>
            </div>
          </div>

          {form.instructions && (
            <Card>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                {t.exam.instructions}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 whitespace-pre-line">
                {form.instructions}
              </p>
            </Card>
          )}

          {form.securityMode !== 'disabled' && (
            <Card className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>
                  {t.exam.secureExamBadge} ({form.securityMode === 'strict' ? t.exam.strictMode : t.exam.basicMonitoring})
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {form.securityMode === 'strict'
                  ? fmt(t.exam.strictBriefing, { count: form.securityThreshold })
                  : t.exam.basicBriefing}
              </p>
            </Card>
          )}

          {blockedReason ? (
            <Card className="text-center space-y-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{blockedReason}</p>
              <Button variant="outline" onClick={() => navigate('/join')}>
                {t.exam.returnToPortal}
              </Button>
            </Card>
          ) : needsCode ? (
            <Card className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <KeyRound className="w-4 h-4 text-blue-600" />
                <span>{t.exam.accessCodeRequired}</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Input
                  placeholder={t.exam.enterAccessCode}
                  value={accessCodeInput}
                  onChange={(e) => setAccessCodeInput(e.target.value)}
                  error={codeError}
                  className="font-mono uppercase"
                />
                <Button
                  variant="primary"
                  loading={verifyingCode}
                  onClick={handleVerifyCode}
                >
                  {t.exam.verifyCode}
                </Button>
              </div>
            </Card>
          ) : (
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => navigate('/join')}>
                {t.common.cancel}
              </Button>
              <Button variant="primary" size="lg" loading={starting} onClick={handleBeginExam}>
                {form.isQuiz ? t.exam.beginExam : t.exam.startForm}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Strict Mode Lock Screen
  if (activeSession.status === 'locked') {
    const handleSendReentry = async () => {
      if (!user) return;
      setRequestingReentry(true);
      try {
        await submitReentryRequest({
          form,
          sessionId: activeSession.id,
          studentId: user.uid,
          studentName: profile?.displayName || user.displayName || 'Student',
          studentEmail: profile?.email || user?.email || '',
          reason: reentryReason,
        });
        setReentrySent(true);
        toast.success('Re-entry request sent', 'Waiting for creator authorization.');
      } catch (err) {
        toast.error('Request failed', err instanceof Error ? err.message : undefined);
      } finally {
        setRequestingReentry(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 gap-4">
        <div className="max-w-lg w-full flex justify-end">
          <LanguageSwitcher compact />
        </div>
        <Card padding="lg" className="max-w-lg w-full space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-display font-bold text-slate-900 dark:text-slate-100">
                {t.exam.examPaused}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {fmt(t.exam.pausedDesc, { count: activeSession.violationCount })}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs text-slate-600 dark:text-slate-300">
            {fmt(t.exam.pausedSaved, { answered: answeredCount, total: questions.length })}
          </div>

          {reentrySent ? (
            <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 p-4 text-sm text-blue-800 dark:text-blue-200">
              {t.exam.reentrySent}
            </div>
          ) : (
            <div className="space-y-3">
              <Textarea
                label={t.exam.explanationLabel}
                placeholder={t.exam.explanationPlaceholder}
                value={reentryReason}
                onChange={(e) => setReentryReason(e.target.value)}
              />
              <Button
                variant="primary"
                className="w-full"
                loading={requestingReentry}
                onClick={handleSendReentry}
              >
                {t.exam.requestReentryBtn}
              </Button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  // Active Distraction-Free Exam Workspace
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      {/* Sticky Exam Bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-30 flex items-center justify-between gap-4">
        <div className="min-w-0 flex items-center gap-3">
          <span className="font-display font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
            {form.title}
          </span>
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {fmt(t.exam.answeredCounter, { answered: answeredCount, total: questions.length })}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <LanguageSwitcher compact />
          {remainingSeconds !== null && (
            <div
              className={`h-8 px-3 rounded-lg border flex items-center gap-1.5 text-xs font-mono font-semibold tabular-nums ${
                remainingSeconds <= 120
                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>
          )}

          {form.securityMode !== 'disabled' && !isFullscreen && (
            <Button
              size="sm"
              variant="outline"
              onClick={enterFullscreen}
              icon={<Maximize2 className="w-3.5 h-3.5" />}
            >
              <span className="hidden sm:inline">{t.exam.fullscreen}</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="primary"
            onClick={() => setConfirmSubmitOpen(true)}
            icon={<Send className="w-3.5 h-3.5" />}
          >
            {t.common.submit}
          </Button>
        </div>
      </header>

      {/* Progress Line */}
      <div className="h-1 w-full bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full bg-blue-600 transition-all duration-200"
          style={{
            width: `${questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0}%`,
          }}
        />
      </div>

      {warningBanner && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{warningBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setWarningBanner(null)}
            className="text-xs font-medium underline cursor-pointer"
          >
            {t.exam.dismiss}
          </button>
        </div>
      )}

      <div className="max-w-6xl w-full mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Question List */}
        <div className="lg:col-span-9 space-y-5">
          {questions.map((q, idx) => (
            <div key={q.id} id={`question-${q.id}`}>
              <QuestionRenderer
                question={q}
                index={idx}
                value={answers[q.id]}
                onChange={(val) => updateAnswer(q.id, val)}
                flagged={flagged.includes(q.id)}
                onToggleFlag={() =>
                  setFlagged((prev) =>
                    prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                  )
                }
              />
            </div>
          ))}

          <div className="flex justify-end pt-2">
            <Button
              size="lg"
              variant="primary"
              onClick={() => setConfirmSubmitOpen(true)}
              icon={<Send className="w-4 h-4" />}
            >
              {t.exam.reviewSubmit}
            </Button>
          </div>
        </div>

        {/* Question Navigator Sidebar */}
        <aside className="lg:col-span-3 lg:sticky lg:top-20 space-y-4">
          <Card>
            <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-3">
              {t.exam.questionNavigator}
            </h2>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const val = answers[q.id];
                const isAnswered = Array.isArray(val)
                  ? val.length > 0
                  : typeof val === 'number' || (val && typeof val === 'object') || (typeof val === 'string' && val.trim().length > 0);
                const isFlagged = flagged.includes(q.id);

                return (
                  <a
                    key={q.id}
                    href={`#question-${q.id}`}
                    className={`h-9 rounded-lg border text-xs font-mono font-medium tabular-nums flex items-center justify-center transition-colors ${
                      isFlagged
                        ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                        : isAnswered
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {idx + 1}
                  </a>
                );
              })}
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <p>{fmt(t.exam.answeredSummary, { answered: answeredCount, total: questions.length })}</p>
              <p>{fmt(t.exam.flaggedSummary, { count: flagged.length })}</p>
              <p>{t.exam.autoSaveActive}</p>
            </div>
          </Card>
        </aside>
      </div>

      {/* Confirmation Dialog */}
      <Dialog
        open={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        title={t.exam.confirmSubmitTitle}
        description={t.exam.confirmSubmitDesc}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmSubmitOpen(false)}>
              {t.exam.continueEditing}
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              disabled={missingRequired.length > 0}
              onClick={() => handleFinalSubmit('completed')}
            >
              {t.exam.submitNow}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
          <p className="tabular-nums">
            {fmt(t.exam.answeredConfirm, { answered: answeredCount, total: questions.length })}
          </p>
          {missingRequired.length > 0 && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
              {fmt(t.exam.missingRequired, { count: missingRequired.length })}
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}
