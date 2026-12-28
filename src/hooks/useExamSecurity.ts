import { useEffect, useRef, useState } from 'react';
import { recordSecurityIncident } from '../services/security';
import type { AnswerValue, ExamSession, Form, IncidentEventType } from '../types';

export function useExamSecurity({
  form,
  session,
  studentName,
  studentEmail,
  draftAnswers,
  flaggedQuestions,
  onWarning,
}: {
  form: Form | null;
  session: ExamSession | null;
  studentName: string;
  studentEmail: string;
  draftAnswers: Record<string, AnswerValue>;
  flaggedQuestions: string[];
  onWarning: (message: string, locked: boolean) => void;
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const lastEventTsRef = useRef<number>(0);
  const wasFullscreenRef = useRef(false);
  const latestAnswersRef = useRef(draftAnswers);
  const latestFlaggedRef = useRef(flaggedQuestions);

  latestAnswersRef.current = draftAnswers;
  latestFlaggedRef.current = flaggedQuestions;

  const enterFullscreen = async () => {
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        wasFullscreenRef.current = true;
        setIsFullscreen(true);
      }
    } catch {
      // Fullscreen may be blocked in embedded frames or certain browsers
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(activeFs);
      if (activeFs) wasFullscreenRef.current = true;
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!form || !session) return;
    if (form.securityMode === 'disabled') return;
    if (session.status !== 'active') return;

    const triggerEvent = async (eventType: IncidentEventType, description: string) => {
      const now = Date.now();
      // Cooldown prevents simultaneous blur + visibilitychange from double-counting
      if (now - lastEventTsRef.current < 1800) return;
      lastEventTsRef.current = now;

      const nextCount = (session.violationCount || 0) + 1;
      const shouldLock =
        form.securityMode === 'strict' && nextCount >= (form.securityThreshold || 1);

      onWarning(
        shouldLock
          ? 'Examination paused: focus change threshold reached. Request creator authorization to continue.'
          : 'Focus or visibility change recorded. Please keep this examination window active.',
        shouldLock
      );

      try {
        await recordSecurityIncident({
          form,
          sessionId: session.id,
          studentId: session.studentId,
          studentName,
          studentEmail,
          eventType,
          description,
          severity: shouldLock ? 'critical' : 'warning',
          nextViolationCount: nextCount,
          shouldLock,
          draftAnswers: latestAnswersRef.current,
          flaggedQuestions: latestFlaggedRef.current,
        });
      } catch (err) {
        console.error('Failed to record security incident:', err);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void triggerEvent(
          'visibility_hidden',
          'Browser tab or window became hidden while examination was active.'
        );
      }
    };

    const handleBlur = () => {
      void triggerEvent(
        'window_blur',
        'Examination browser window lost focus.'
      );
    };

    const handleFullscreenExit = () => {
      if (wasFullscreenRef.current && !document.fullscreenElement) {
        void triggerEvent(
          'fullscreen_exit',
          'Exited fullscreen mode during monitored examination.'
        );
      }
    };

    const handlePageHide = () => {
      void triggerEvent(
        'page_hide',
        'Page lifecycle hide/navigation event occurred during examination.'
      );
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreenExit);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenExit);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [form, session, studentName, studentEmail, onWarning]);

  return { isFullscreen, enterFullscreen };
}
