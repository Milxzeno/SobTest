import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getAuthToken } from './auth';
import { FIELD_LIMITS, type AnswerValue, type ExamSession, type Form } from '../types';
import { generateId, toDate, truncateString } from '../utils/formatters';

export async function getStudentExamSessionsForForm(
  studentId: string,
  formId: string
): Promise<ExamSession[]> {
  const path = 'examSessions';
  try {
    const q = query(
      collection(db, path),
      where('studentId', '==', studentId),
      where('formId', '==', formId),
      limit(25)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as ExamSession);
    items.sort((a, b) => (toDate(b.startedAt)?.getTime() || 0) - (toDate(a.startedAt)?.getTime() || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function startExamSession(params: {
  form: Form;
  studentId: string;
  studentName: string;
  studentEmail: string;
  attemptNumber: number;
  accessTokenId?: string;
}): Promise<ExamSession> {
  const sessionId = generateId('ses');
  const path = `examSessions/${sessionId}`;

  let serverSignature = '';
  try {
    const idToken = await getAuthToken();
    if (idToken) {
      const res = await fetch('/api/exams/session/sign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          sessionId,
          formId: params.form.id,
          attemptNumber: params.attemptNumber,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        serverSignature = truncateString(data.signature || '', 256);
      }
    }
  } catch {
    // Fallback signature remains empty if backend signer unavailable
  }

  try {
    await setDoc(doc(db, 'examSessions', sessionId), {
      id: sessionId,
      formId: params.form.id,
      creatorId: params.form.creatorId,
      studentId: params.studentId,
      studentName: truncateString(params.studentName || 'Student', FIELD_LIMITS.DISPLAY_NAME_MAX),
      studentEmail: truncateString(params.studentEmail || '', FIELD_LIMITS.EMAIL_MAX),
      status: 'active',
      securityMode: params.form.securityMode,
      violationCount: 0,
      attemptNumber: params.attemptNumber,
      draftAnswers: {},
      flaggedQuestions: [],
      serverSignature,
      accessTokenId: truncateString(params.accessTokenId || '', 128),
      startedAt: serverTimestamp(),
      lastActivityAt: serverTimestamp(),
      endedAt: serverTimestamp(),
    });
    const created = await getDoc(doc(db, 'examSessions', sessionId));
    return created.data() as ExamSession;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveExamDraftAnswers(
  sessionId: string,
  draftAnswers: Record<string, AnswerValue>,
  flaggedQuestions: string[]
): Promise<void> {
  const path = `examSessions/${sessionId}`;
  try {
    await updateDoc(doc(db, 'examSessions', sessionId), {
      draftAnswers,
      flaggedQuestions: flaggedQuestions.slice(0, 200),
      lastActivityAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeExamSession(
  sessionId: string,
  onChange: (session: ExamSession | null) => void
): () => void {
  const path = `examSessions/${sessionId}`;
  return onSnapshot(
    doc(db, 'examSessions', sessionId),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as ExamSession) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function listCreatorActiveSessions(creatorId: string): Promise<ExamSession[]> {
  const path = 'examSessions';
  try {
    const q = query(collection(db, path), where('creatorId', '==', creatorId), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as ExamSession);
    items.sort((a, b) => (toDate(b.lastActivityAt)?.getTime() || 0) - (toDate(a.lastActivityAt)?.getTime() || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
