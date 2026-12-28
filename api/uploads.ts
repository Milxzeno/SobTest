import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { isRateLimited, isSafeId, verifyFirebaseIdToken } from './_lib/auth.js';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const DOC_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/zip',
];

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  try {
    const result = await handleUpload({
      request: req,
      body: req.body as HandleUploadBody,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const user = await verifyFirebaseIdToken(clientPayload || '');
        if (!user.emailVerified) throw new Error('Verified email required.');
        if (isRateLimited(user.uid)) throw new Error('Too many requests.');

        const [category, entityId, fileName, ...rest] = pathname.split('/');
        const isSubmission = category === 'submissions';
        if (
          rest.length > 0 ||
          !['headers', 'questions', 'submissions'].includes(category) ||
          !isSafeId(entityId) ||
          !/^[a-zA-Z0-9._-]{1,160}$/.test(fileName || '')
        ) {
          throw new Error('Invalid upload path.');
        }

        return {
          allowedContentTypes: isSubmission ? [...IMAGE_TYPES, ...DOC_TYPES] : IMAGE_TYPES,
          maximumSizeInBytes: 50 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
    });
    res.status(200).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
  }
}
