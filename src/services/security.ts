import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getAuthToken } from './auth';
import { createNotification } from './notifications';
import {
  FIELD_LIMITS,
  type AnswerValue,
  type ExamIncident,
  type Form,
  type IncidentEventType,
  type IncidentSeverity,
  type ReentryRequest,
} from '../types';
import { generateId, toDate, truncateString } from '../utils/formatters';

export async function recordSecurityIncident(params: {
  form: Form;
  sessionId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  eventType: IncidentEventType;
  description: string;
  severity: IncidentSeverity;
  nextViolationCount: number;
  shouldLock: boolean;
  draftAnswers: Record<string, AnswerValue>;
  flaggedQuestions: string[];
}): Promise<void> {
  const incidentId = generateId('inc');
  const path = `examIncidents/${incidentId}`;

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'examIncidents', incidentId), {
      id: incidentId,
      sessionId: params.sessionId,
      formId: params.form.id,
      creatorId: params.form.creatorId,
      studentId: params.studentId,
      studentName: truncateString(params.studentName || 'Student', FIELD_LIMITS.DISPLAY_NAME_MAX),
      studentEmail: truncateString(params.studentEmail || '', FIELD_LIMITS.EMAIL_MAX),
      eventType: params.eventType,
      description: truncateString(params.description, 500),
      severity: params.severity,
      reviewed: false,
      reviewerNote: '',
      occurredAt: serverTimestamp(),
    });

    batch.update(doc(db, 'examSessions', params.sessionId), {
      status: params.shouldLock ? 'locked' : 'active',
      violationCount: params.nextViolationCount,
      draftAnswers: params.draftAnswers,
      flaggedQuestions: params.flaggedQuestions.slice(0, 200),
      lastActivityAt: serverTimestamp(),
    });

    await batch.commit();

    if (params.shouldLock || params.severity === 'critical') {
      await createNotification({
        recipientId: params.form.creatorId,
        type: 'security_incident',
        title: 'Strict exam session locked',
        message: `${params.studentName || params.studentEmail} triggered a focus event in "${params.form.title}".`,
        link: '/security',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitReentryRequest(params: {
  form: Form;
  sessionId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  reason: string;
}): Promise<string> {
  const requestId = generateId('req');
  const path = `reentryRequests/${requestId}`;

  try {
    await writeBatch(db)
      .set(doc(db, 'reentryRequests', requestId), {
        id: requestId,
        sessionId: params.sessionId,
        formId: params.form.id,
        formTitle: truncateString(params.form.title, FIELD_LIMITS.TITLE_MAX),
        creatorId: params.form.creatorId,
        studentId: params.studentId,
        studentName: truncateString(params.studentName || 'Student', FIELD_LIMITS.DISPLAY_NAME_MAX),
        studentEmail: truncateString(params.studentEmail || '', FIELD_LIMITS.EMAIL_MAX),
        reason: truncateString(params.reason.trim() || 'Requesting authorization to resume examination.', FIELD_LIMITS.REASON_MAX),
        status: 'pending',
        reviewerId: '',
        reviewerComment: '',
        authorizationCode: '',
        requestedAt: serverTimestamp(),
        resolvedAt: serverTimestamp(),
      })
      .commit();

    await createNotification({
      recipientId: params.form.creatorId,
      type: 'reentry_request',
      title: 'Exam re-entry request',
      message: `${params.studentName || params.studentEmail} requested re-entry for "${params.form.title}".`,
      link: '/security',
    });

    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveReentryRequest(params: {
  request: ReentryRequest;
  decision: 'approved' | 'denied';
  reviewerId: string;
  reviewerComment: string;
}): Promise<void> {
  const path = `reentryRequests/${params.request.id}`;
  let authorizationCode = '';

  if (params.decision === 'approved') {
    try {
      const idToken = await getAuthToken();
      if (idToken) {
        const res = await fetch('/api/exams/reentry/authorize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            requestId: params.request.id,
            sessionId: params.request.sessionId,
            formId: params.request.formId,
            studentId: params.request.studentId,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          authorizationCode = truncateString(data.authorizationCode || '', 256);
        }
      }
    } catch {
      // Fallback code generated locally if offline from server route
    }
    if (!authorizationCode) {
      authorizationCode = `AUTH-${generateId('re').toUpperCase()}`;
    }
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reentryRequests', params.request.id), {
      status: params.decision,
      reviewerId: params.reviewerId,
      reviewerComment: truncateString(params.reviewerComment || '', FIELD_LIMITS.REVIEWER_NOTE_MAX),
      authorizationCode,
      resolvedAt: serverTimestamp(),
    });

    if (params.decision === 'approved') {
      batch.update(doc(db, 'examSessions', params.request.sessionId), {
        status: 'active',
        serverSignature: authorizationCode,
        lastActivityAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'examSessions', params.request.sessionId), {
        status: 'expired',
        lastActivityAt: serverTimestamp(),
        endedAt: serverTimestamp(),
      });
    }

    const incId = generateId('inc');
    batch.set(doc(db, 'examIncidents', incId), {
      id: incId,
      sessionId: params.request.sessionId,
      formId: params.request.formId,
      creatorId: params.request.creatorId,
      studentId: params.request.studentId,
      studentName: params.request.studentName,
      studentEmail: params.request.studentEmail,
      eventType: params.decision === 'approved' ? 'reentry_approved' : 'reentry_denied',
      description:
        params.decision === 'approved'
          ? `Creator authorized session re-entry.${params.reviewerComment ? ` Note: ${params.reviewerComment}` : ''}`
          : `Creator denied session re-entry.${params.reviewerComment ? ` Note: ${params.reviewerComment}` : ''}`,
      severity: params.decision === 'approved' ? 'info' : 'critical',
      reviewed: true,
      reviewerNote: truncateString(params.reviewerComment || '', FIELD_LIMITS.REVIEWER_NOTE_MAX),
      occurredAt: serverTimestamp(),
    });

    await batch.commit();

    await createNotification({
      recipientId: params.request.studentId,
      type: 'reentry_decision',
      title: params.decision === 'approved' ? 'Exam re-entry approved' : 'Exam re-entry denied',
      message:
        params.decision === 'approved'
          ? `Your request to resume "${params.request.formTitle}" was approved.`
          : `Your request to resume "${params.request.formTitle}" was denied.`,
      link: `/exam/${params.request.formId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reviewSecurityIncident(
  incidentId: string,
  reviewed: boolean,
  reviewerNote: string
): Promise<void> {
  const path = `examIncidents/${incidentId}`;
  try {
    await updateDoc(doc(db, 'examIncidents', incidentId), {
      reviewed,
      reviewerNote: truncateString(reviewerNote || '', FIELD_LIMITS.REVIEWER_NOTE_MAX),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listCreatorIncidents(creatorId: string): Promise<ExamIncident[]> {
  const path = 'examIncidents';
  try {
    const q = query(collection(db, path), where('creatorId', '==', creatorId), limit(200));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as ExamIncident);
    items.sort((a, b) => (toDate(b.occurredAt)?.getTime() || 0) - (toDate(a.occurredAt)?.getTime() || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listCreatorReentryRequests(creatorId: string): Promise<ReentryRequest[]> {
  const path = 'reentryRequests';
  try {
    const q = query(collection(db, path), where('creatorId', '==', creatorId), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as ReentryRequest);
    items.sort((a, b) => (toDate(b.requestedAt)?.getTime() || 0) - (toDate(a.requestedAt)?.getTime() || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeCreatorReentryRequests(
  creatorId: string,
  onData: (items: ReentryRequest[]) => void
): () => void {
  const path = 'reentryRequests';
  const q = query(collection(db, path), where('creatorId', '==', creatorId), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as ReentryRequest);
      items.sort((a, b) => (toDate(b.requestedAt)?.getTime() || 0) - (toDate(a.requestedAt)?.getTime() || 0));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
