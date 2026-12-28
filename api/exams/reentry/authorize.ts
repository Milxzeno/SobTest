import { authorizePost, isSafeId, signHmacPayload } from '../../_lib/auth.js';

export default async function handler(req: any, res: any) {
  const userId = await authorizePost(req, res);
  if (!userId) return;

    const { requestId, sessionId, formId, studentId } = (req.body || {}) as Record<string, unknown>;
    if (!isSafeId(requestId) || !isSafeId(sessionId) || !isSafeId(formId) || !isSafeId(studentId)) {
      res.status(400).json({ error: 'Invalid re-entry authorization parameters.' });
      return;
    }

    const issuedAt = Date.now();
    const reviewerId = userId;
    const raw = `${requestId}.${sessionId}.${formId}.${studentId}.${reviewerId}.${issuedAt}`;
    const mac = signHmacPayload(raw).slice(0, 24).toUpperCase();
    const authorizationCode = `RE-${mac}`;

    res.json({
      authorizationCode,
      issuedAt,
    });
}
