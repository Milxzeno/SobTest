import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import * as admin from 'firebase-admin';

export const autoGradeSubmission = onDocumentCreated('responses/{responseId}', async (event) => {
  const snap = event.data;
  if (!snap) return;

  const response = snap.data();
  const db = admin.firestore();

  const [questionsSnap, keysSnap] = await Promise.all([
    db.collection('forms').doc(response.formId).collection('questions').get(),
    db.collection('forms').doc(response.formId).collection('answerKeys').get(),
  ]);

  const keysMap: Record<string, { correctAnswers?: string[] }> = {};
  keysSnap.forEach((doc) => {
    keysMap[doc.id] = doc.data();
  });

  const questionScores: Record<string, number> = {};
  let autoScore = 0;
  let needsManualReview = false;

  questionsSnap.forEach((qDoc) => {
    const q = qDoc.data();
    const pts = Number(q.points) || 0;
    const ans = response.answers?.[q.id];
    const key = keysMap[q.id];

    if (q.type === 'paragraph' || q.type === 'file_upload') {
      if (pts > 0) needsManualReview = true;
      questionScores[q.id] = 0;
      return;
    }

    if (!key?.correctAnswers?.length || pts === 0) {
      questionScores[q.id] = 0;
      return;
    }

    let correct = false;
    if (q.type === 'checkboxes' && Array.isArray(ans)) {
      const a = ans.map((s: string) => String(s).trim().toLowerCase()).sort();
      const b = key.correctAnswers.map((s: string) => s.trim().toLowerCase()).sort();
      correct = a.length === b.length && a.every((v: string, i: number) => v === b[i]);
    } else if (typeof ans === 'string') {
      const given = ans.trim().toLowerCase();
      correct = key.correctAnswers.some((c: string) => c.trim().toLowerCase() === given);
    }

    const earned = correct ? pts : 0;
    questionScores[q.id] = earned;
    autoScore += earned;
  });

  await snap.ref.update({
    questionScores,
    autoScore,
    totalScore: autoScore,
    gradingStatus: needsManualReview ? 'needs_review' : 'auto_graded',
    gradedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
});
