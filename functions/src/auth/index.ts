import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';

export const setUserRole = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const db = admin.firestore();
  const callerSnap = await db.collection('admins').doc(request.auth.uid).get();
  if (!callerSnap.exists) {
    throw new HttpsError('permission-denied', 'Administrator privileges required.');
  }

  const { targetUid, role } = request.data as { targetUid: string; role: 'teacher' | 'student' | 'admin' };
  if (!targetUid || !['teacher', 'student', 'admin'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Invalid targetUid or role.');
  }

  await db.collection('users').doc(targetUid).update({
    role,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  if (role === 'admin') {
    const userDoc = await db.collection('users').doc(targetUid).get();
    await db.collection('admins').doc(targetUid).set({
      uid: targetUid,
      email: userDoc.data()?.email || '',
      grantedBy: request.auth.uid,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  return { success: true };
});
