import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createNotification } from './notifications';
import { getFormAnswerKeys, getFormQuestionsPublic } from './forms';
import {
  FIELD_LIMITS,
  type AnswerKey,
  type AnswerValue,
  type CompletionStatus,
  type Form,
  type FormResponse,
  type GradingStatus,
  type Question,
} from '../types';
import { formatDateTime, generateId, toDate, truncateString } from '../utils/formatters';

export function isObjectiveQuestion(type: Question['type']): boolean {
  return (
    type === 'multiple_choice' ||
    type === 'checkboxes' ||
    type === 'dropdown' ||
    type === 'short_answer'
  );
}

export function gradeResponseAgainstKeys(
  questions: Question[],
  answerKeys: Record<string, AnswerKey>,
  answers: Record<string, AnswerValue>
): {
  questionScores: Record<string, number>;
  autoScore: number;
  needsManualReview: boolean;
} {
  const questionScores: Record<string, number> = {};
  let autoScore = 0;
  let needsManualReview = false;

  for (const q of questions) {
    const ans = answers[q.id];
    const key = answerKeys[q.id];
    const maxPts = Number(q.points) || 0;

    if (!isObjectiveQuestion(q.type)) {
      if (q.type === 'paragraph' || q.type === 'file_upload') {
        if (maxPts > 0) needsManualReview = true;
      }
      questionScores[q.id] = 0;
      continue;
    }

    if (!key || !key.correctAnswers || key.correctAnswers.length === 0 || maxPts === 0) {
      questionScores[q.id] = 0;
      continue;
    }

    let isCorrect = false;
    if (q.type === 'checkboxes') {
      const selected = Array.isArray(ans) ? ans.map((s) => String(s).trim().toLowerCase()).sort() : [];
      const expected = key.correctAnswers.map((s) => s.trim().toLowerCase()).sort();
      isCorrect =
        selected.length === expected.length &&
        selected.every((val, idx) => val === expected[idx]);
    } else {
      const given = typeof ans === 'string' ? ans.trim().toLowerCase() : '';
      isCorrect = key.correctAnswers.some((c) => c.trim().toLowerCase() === given);
    }

    const earned = isCorrect ? maxPts : 0;
    questionScores[q.id] = earned;
    autoScore += earned;
  }

  return { questionScores, autoScore, needsManualReview };
}

export async function submitFormResponse(params: {
  form: Form;
  sessionId: string;
  attemptNumber: number;
  respondentId: string;
  respondentName: string;
  respondentEmail: string;
  answers: Record<string, AnswerValue>;
  completionStatus: CompletionStatus;
}): Promise<string> {
  const responseId = generateId('rsp');
  const receiptId = `${params.respondentId}_${params.form.id}`;
  const path = `responses/${responseId}`;

  try {
    const batch = writeBatch(db);

    // Scores start at 0 with gradingStatus 'pending' per Firestore Security Rules
    batch.set(doc(db, 'responses', responseId), {
      id: responseId,
      formId: params.form.id,
      formTitle: truncateString(params.form.title, FIELD_LIMITS.TITLE_MAX),
      creatorId: params.form.creatorId,
      respondentId: params.respondentId,
      respondentName: truncateString(params.respondentName || 'Respondent', FIELD_LIMITS.DISPLAY_NAME_MAX),
      respondentEmail: truncateString(params.respondentEmail || '', FIELD_LIMITS.EMAIL_MAX),
      sessionId: params.sessionId,
      attemptNumber: params.attemptNumber,
      answers: params.answers,
      questionScores: {},
      questionComments: {},
      autoScore: 0,
      manualScore: 0,
      totalScore: 0,
      maxScore: params.form.totalPoints || 0,
      gradingStatus: 'pending',
      overallComment: '',
      completionStatus: params.completionStatus,
      submittedAt: serverTimestamp(),
      gradedAt: serverTimestamp(),
    });

    const receiptRef = doc(db, 'submittedReceipts', receiptId);
    const existingReceipt = await getDoc(receiptRef);
    if (!existingReceipt.exists()) {
      batch.set(receiptRef, {
        id: receiptId,
        formId: params.form.id,
        respondentId: params.respondentId,
        responseId,
        submittedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'examSessions', params.sessionId), {
      status: params.completionStatus === 'timed_out' ? 'expired' : 'submitted',
      draftAnswers: params.answers,
      lastActivityAt: serverTimestamp(),
      endedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'forms', params.form.id), {
      responseCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    // Notify creator
    await createNotification({
      recipientId: params.form.creatorId,
      type: params.form.isQuiz ? 'exam_submission' : 'new_response',
      title: params.form.isQuiz ? 'New examination submission' : 'New form response',
      message: `${params.respondentName || params.respondentEmail} submitted "${params.form.title}".`,
      link: `/responses?formId=${params.form.id}`,
    });

    return responseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listCreatorResponses(creatorId: string, formIdFilter?: string): Promise<FormResponse[]> {
  const path = 'responses';
  try {
    const q = formIdFilter
      ? query(
          collection(db, path),
          where('creatorId', '==', creatorId),
          where('formId', '==', formIdFilter),
          limit(200)
        )
      : query(collection(db, path), where('creatorId', '==', creatorId), limit(200));

    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as FormResponse);
    items.sort((a, b) => (toDate(b.submittedAt)?.getTime() || 0) - (toDate(a.submittedAt)?.getTime() || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listStudentResponses(respondentId: string): Promise<FormResponse[]> {
  const path = 'responses';
  try {
    const q = query(collection(db, path), where('respondentId', '==', respondentId), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as FormResponse);
    items.sort((a, b) => (toDate(b.submittedAt)?.getTime() || 0) - (toDate(a.submittedAt)?.getTime() || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Automatically grades any pending responses for forms owned by the creator.
 */
export async function autoGradePendingResponses(
  responses: FormResponse[]
): Promise<FormResponse[]> {
  const pending = responses.filter((r) => r.gradingStatus === 'pending');
  if (pending.length === 0) return responses;

  const formIds = Array.from(new Set(pending.map((r) => r.formId)));
  const cache: Record<string, { questions: Question[]; keys: Record<string, AnswerKey> }> = {};

  await Promise.all(
    formIds.map(async (fId) => {
      const [questions, keys] = await Promise.all([
        getFormQuestionsPublic(fId),
        getFormAnswerKeys(fId),
      ]);
      cache[fId] = { questions, keys };
    })
  );

  const updatedMap: Record<string, Partial<FormResponse>> = {};

  for (const resp of pending) {
    const bundle = cache[resp.formId];
    if (!bundle) continue;
    const { questionScores, autoScore, needsManualReview } = gradeResponseAgainstKeys(
      bundle.questions,
      bundle.keys,
      resp.answers
    );
    const gradingStatus: GradingStatus = needsManualReview ? 'needs_review' : 'auto_graded';
    const path = `responses/${resp.id}`;
    try {
      await updateDoc(doc(db, 'responses', resp.id), {
        questionScores,
        autoScore,
        totalScore: autoScore + (resp.manualScore || 0),
        gradingStatus,
        gradedAt: serverTimestamp(),
      });
      updatedMap[resp.id] = {
        questionScores,
        autoScore,
        totalScore: autoScore + (resp.manualScore || 0),
        gradingStatus,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  return responses.map((r) => (updatedMap[r.id] ? { ...r, ...updatedMap[r.id] } : r));
}

export async function saveManualGrade(params: {
  response: FormResponse;
  questions: Question[];
  questionScores: Record<string, number>;
  questionComments: Record<string, string>;
  overallComment: string;
}): Promise<void> {
  const path = `responses/${params.response.id}`;
  let autoScore = 0;
  let manualScore = 0;

  for (const q of params.questions) {
    const s = Number(params.questionScores[q.id]) || 0;
    if (isObjectiveQuestion(q.type)) {
      autoScore += s;
    } else {
      manualScore += s;
    }
  }

  const totalScore = autoScore + manualScore;
  const cleanComments: Record<string, string> = {};
  Object.entries(params.questionComments).forEach(([k, v]) => {
    cleanComments[k] = truncateString(v || '', 500);
  });

  try {
    await updateDoc(doc(db, 'responses', params.response.id), {
      questionScores: params.questionScores,
      questionComments: cleanComments,
      autoScore,
      manualScore,
      totalScore,
      gradingStatus: 'graded',
      overallComment: truncateString(params.overallComment || '', FIELD_LIMITS.COMMENT_MAX),
      gradedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function exportResponsesToCSV(responses: FormResponse[], questions: Question[], filename: string) {
  const headers = [
    'Response ID',
    'Form Title',
    'Respondent Name',
    'Respondent Email',
    'Submitted At',
    'Completion Status',
    'Grading Status',
    'Total Score',
    'Max Score',
    ...questions.map((q, idx) => `Q${idx + 1}: ${q.title || 'Untitled'}`),
  ];

  const escapeCsv = (val: unknown): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = responses.map((r) => [
    r.id,
    r.formTitle,
    r.respondentName,
    r.respondentEmail,
    formatDateTime(r.submittedAt),
    r.completionStatus,
    r.gradingStatus,
    r.totalScore,
    r.maxScore,
    ...questions.map((q) => {
      const ans = r.answers?.[q.id];
      if (Array.isArray(ans)) return ans.join('; ');
      if (ans && typeof ans === 'object' && 'name' in ans) return `${ans.name} (${ans.url})`;
      return ans ?? '';
    }),
  ]);

  const csvContent =
    '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows.map((row) => row.map(escapeCsv).join(','))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportResponsesToExcel(responses: FormResponse[], questions: Question[], filename: string) {
  const escapeHtml = (str: unknown) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const headerCells = [
    'Response ID',
    'Form Title',
    'Respondent Name',
    'Respondent Email',
    'Submitted At',
    'Completion Status',
    'Grading Status',
    'Total Score',
    'Max Score',
    ...questions.map((q, idx) => `Q${idx + 1}: ${q.title || 'Untitled'}`),
  ]
    .map((h) => `<th>${escapeHtml(h)}</th>`)
    .join('');

  const bodyRows = responses
    .map((r) => {
      const cells = [
        r.id,
        r.formTitle,
        r.respondentName,
        r.respondentEmail,
        formatDateTime(r.submittedAt),
        r.completionStatus,
        r.gradingStatus,
        r.totalScore,
        r.maxScore,
        ...questions.map((q) => {
          const ans = r.answers?.[q.id];
          if (Array.isArray(ans)) return ans.join('; ');
          if (ans && typeof ans === 'object' && 'name' in ans) return `${ans.name} (${ans.url})`;
          return ans ?? '';
        }),
      ]
        .map((c) => `<td>${escapeHtml(c)}</td>`)
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const htmlTable = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8" /></head><body><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></body></html>`;

  const blob = new Blob([htmlTable], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
