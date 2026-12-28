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
import { getAuthToken } from './auth';
import type { AccessToken, AccessTokenHash } from '../types';
import { generateId, sha256Hex, toDate, truncateString } from '../utils/formatters';

function generateReadableCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < 8; i++) {
    if (i === 4) out += '-';
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export async function createAccessToken(params: {
  formId: string;
  creatorId: string;
  label: string;
  maxUses: number;
  expiresAt: string;
}): Promise<AccessToken> {
  const tokenId = generateId('tok');
  const code = generateReadableCode();
  const codeHash = await sha256Hex(`${params.formId}:${code.toUpperCase()}`);
  const path = `accessTokens/${tokenId}`;

  const tokenPayload = {
    id: tokenId,
    formId: params.formId,
    creatorId: params.creatorId,
    code,
    codeHash,
    label: truncateString(params.label.trim() || 'Exam Access Code', 100),
    active: true,
    maxUses: Math.max(0, Math.min(100000, Number(params.maxUses) || 0)),
    usedCount: 0,
    expiresAt: truncateString(params.expiresAt || '', 40),
    createdAt: serverTimestamp(),
  };

  const hashPayload = {
    codeHash,
    tokenId,
    formId: params.formId,
    creatorId: params.creatorId,
    active: true,
    maxUses: tokenPayload.maxUses,
    usedCount: 0,
    expiresAt: tokenPayload.expiresAt,
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'accessTokens', tokenId), tokenPayload);
    batch.set(doc(db, 'accessTokenHashes', codeHash), hashPayload);
    await batch.commit();
    const saved = await getDoc(doc(db, 'accessTokens', tokenId));
    return saved.data() as AccessToken;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listFormAccessTokens(formId: string, creatorId: string): Promise<AccessToken[]> {
  const path = 'accessTokens';
  try {
    const q = query(
      collection(db, path),
      where('creatorId', '==', creatorId),
      where('formId', '==', formId),
      limit(100)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as AccessToken);
    items.sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleAccessTokenActive(token: AccessToken, active: boolean): Promise<void> {
  const path = `accessTokens/${token.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'accessTokens', token.id), { active });
    batch.update(doc(db, 'accessTokenHashes', token.codeHash), { active });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function regenerateAccessToken(token: AccessToken): Promise<AccessToken> {
  const newCode = generateReadableCode();
  const newHash = await sha256Hex(`${token.formId}:${newCode.toUpperCase()}`);
  const path = `accessTokens/${token.id}`;

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'accessTokenHashes', token.codeHash));
    batch.update(doc(db, 'accessTokens', token.id), {
      code: newCode,
      codeHash: newHash,
      active: true,
      usedCount: 0,
    });
    batch.set(doc(db, 'accessTokenHashes', newHash), {
      codeHash: newHash,
      tokenId: token.id,
      formId: token.formId,
      creatorId: token.creatorId,
      active: true,
      maxUses: token.maxUses,
      usedCount: 0,
      expiresAt: token.expiresAt,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    const updated = await getDoc(doc(db, 'accessTokens', token.id));
    return updated.data() as AccessToken;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeAndDeleteAccessToken(token: AccessToken): Promise<void> {
  const path = `accessTokens/${token.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'accessTokens', token.id));
    batch.delete(doc(db, 'accessTokenHashes', token.codeHash));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function verifyAndConsumeAccessCode(
  formId: string,
  rawCode: string
): Promise<{ valid: boolean; tokenId?: string; signature?: string; error?: string }> {
  const cleanCode = rawCode.trim().toUpperCase();
  if (!cleanCode) return { valid: false, error: 'Please enter an access code.' };

  const codeHash = await sha256Hex(`${formId}:${cleanCode}`);
  const path = `accessTokenHashes/${codeHash}`;
  try {
    const snap = await getDoc(doc(db, 'accessTokenHashes', codeHash));
    if (!snap.exists()) {
      return { valid: false, error: 'Invalid access code for this examination.' };
    }
    const record = snap.data() as AccessTokenHash;
    if (!record.active) {
      return { valid: false, error: 'This access code has been revoked.' };
    }
    if (record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
      return { valid: false, error: 'This access code has expired.' };
    }
    if (record.maxUses > 0 && record.usedCount >= record.maxUses) {
      return { valid: false, error: 'This access code has reached its maximum usage limit.' };
    }

    await updateDoc(doc(db, 'accessTokenHashes', codeHash), {
      usedCount: increment(1),
    });

    // Request server-signed verification receipt when available
    let signature = '';
    try {
      const idToken = await getAuthToken();
      if (idToken) {
        const res = await fetch('/api/tokens/verify-signature', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ formId, tokenId: record.tokenId, codeHash }),
        });
        if (res.ok) {
          const data = await res.json();
          signature = data.signature || '';
        }
      }
    } catch {
      // Non-fatal if preview backend signature check is bypassed
    }

    return { valid: true, tokenId: record.tokenId, signature };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
