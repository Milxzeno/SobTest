import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import * as crypto from 'crypto';

export const authorizeReentry = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign-in required.');
  }

  const { requestId, decision, comment } = request.data as {
    requestId: string;
    decision: 'approved' | 'denied';
    comment?: string;
  };

  const db = admin.firestore();
  const reqRef = db.collection('reentryRequests').doc(requestId);
  const reqSnap = await reqRef.get();
  if (!reqSnap.exists) {
    throw new HttpsError('not-found', 'Re-entry request not found.');
  }

  const reqData = reqSnap.data()!;
  if (reqData.creatorId !== request.auth.uid) {
    throw new HttpsError('permission-denied', 'Only the exam creator may authorize re-entry.');
  }

  const authCode =
    decision === 'approved' ? `AUTH-${crypto.randomBytes(6).toString('hex').toUpperCase()}` : '';

  const batch = db.batch();
  batch.update(reqRef, {
    status: decision,
    reviewerId: request.auth.uid,
    reviewerComment: comment || '',
    authorizationCode: authCode,
    resolvedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  batch.update(db.collection('examSessions').doc(reqData.sessionId), {
    status: decision === 'approved' ? 'active' : 'expired',
    serverSignature: authCode,
    lastActivityAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  await batch.commit();
  return { success: true, authorizationCode: authCode };
});
