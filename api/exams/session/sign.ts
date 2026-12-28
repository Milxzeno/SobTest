import { authorizePost, isSafeId, signHmacPayload } from '../../_lib/auth.js';

export default async function handler(req: any, res: any) {
  const userId = await authorizePost(req, res);
  if (!userId) return;

    const { sessionId, formId, attemptNumber } = (req.body || {}) as Record<string, unknown>;
    if (!isSafeId(sessionId) || !isSafeId(formId) || typeof attemptNumber !== 'number') {
      res.status(400).json({ error: 'Invalid exam session parameters.' });
      return;
    }

    const issuedAt = Date.now();
    const uid = userId;
    const raw = `${sessionId}.${formId}.${uid}.${attemptNumber}.${issuedAt}`;
    const mac = signHmacPayload(raw);
    const signature = `${issuedAt}.${mac}`;

    res.json({
      signature,
      serverTimestamp: issuedAt,
    });
}
