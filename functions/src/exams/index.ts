import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import * as crypto from 'crypto';

export const startServerExamSession = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign-in required.');
  }

  const { formId, attemptNumber } = request.data as { formId: string; attemptNumber: number };
  if (!formId) {
    throw new HttpsError('invalid-argument', 'formId is required.');
  }

  const db = admin.firestore();
  const formSnap = await db.collection('forms').doc(formId).get();
  if (!formSnap.exists) {
    throw new HttpsError('not-found', 'Form not found.');
  }

  const form = formSnap.data()!;
  if (form.status !== 'published') {
    throw new HttpsError('failed-precondition', 'Form is not published.');
  }

  const sessionId = `ses_${crypto.randomBytes(8).toString('hex')}`;
  const signature = crypto.randomBytes(16).toString('hex');

  await db.collection('examSessions').doc(sessionId).set({
    id: sessionId,
    formId,
    creatorId: form.creatorId,
    studentId: request.auth.uid,
    studentName: request.auth.token.name || 'Student',
    studentEmail: request.auth.token.email || '',
    status: 'active',
    securityMode: form.securityMode || 'disabled',
    violationCount: 0,
    attemptNumber: attemptNumber || 1,
    draftAnswers: {},
    flaggedQuestions: [],
    serverSignature: signature,
    accessTokenId: '',
    startedAt: admin.firestore.FieldValue.serverTimestamp(),
    lastActivityAt: admin.firestore.FieldValue.serverTimestamp(),
    endedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { sessionId, signature };
});
