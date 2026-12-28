import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import * as crypto from 'crypto';

export const verifyAccessToken = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign-in required.');
  }

  const { formId, code } = request.data as { formId: string; code: string };
  if (!formId || !code) {
    throw new HttpsError('invalid-argument', 'formId and code are required.');
  }

  const codeHash = crypto
    .createHash('sha256')
    .update(`${formId}:${code.trim().toUpperCase()}`)
    .digest('hex');

  const db = admin.firestore();
  const hashRef = db.collection('accessTokenHashes').doc(codeHash);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(hashRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Invalid access code.');
    }
    const data = snap.data()!;
    if (!data.active) {
      throw new HttpsError('permission-denied', 'Access code revoked.');
    }
    if (data.expiresAt && new Date(data.expiresAt).getTime() < Date.now()) {
      throw new HttpsError('deadline-exceeded', 'Access code expired.');
    }
    if (data.maxUses > 0 && data.usedCount >= data.maxUses) {
      throw new HttpsError('resource-exhausted', 'Access code usage limit reached.');
    }
    tx.update(hashRef, { usedCount: admin.firestore.FieldValue.increment(1) });
    return { valid: true, tokenId: data.tokenId };
  });
});
