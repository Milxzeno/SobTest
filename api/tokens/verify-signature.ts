import { authorizePost, isSafeId, signHmacPayload } from '../_lib/auth.js';

export default async function handler(req: any, res: any) {
  const userId = await authorizePost(req, res);
  if (!userId) return;

    const { formId, tokenId, codeHash } = (req.body || {}) as Record<string, unknown>;
    if (!isSafeId(formId) || !isSafeId(tokenId) || !isSafeId(codeHash)) {
      res.status(400).json({ error: 'Invalid token verification parameters.' });
      return;
    }

    const issuedAt = Date.now();
    const uid = userId;
    const signature = signHmacPayload(`${formId}.${tokenId}.${codeHash}.${uid}.${issuedAt}`);

    res.json({
      verified: true,
      signature,
      issuedAt,
    });
}
