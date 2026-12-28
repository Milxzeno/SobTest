import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { updateFormStatus } from '../../services/forms';
import {
  createAccessToken,
  listFormAccessTokens,
  regenerateAccessToken,
  revokeAndDeleteAccessToken,
  toggleAccessTokenActive,
} from '../../services/tokens';
import type { AccessMode, AccessToken, Form, FormStatus } from '../../types';
import { formatShortDate } from '../../utils/formatters';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../services/firebase';

export function ShareDialog({
  form,
  open,
  onClose,
  onFormUpdated,
}: {
  form: Form | null;
  open: boolean;
  onClose: () => void;
  onFormUpdated?: (updated: Partial<Form>) => void;
}) {
  const { user } = useAuth();
  const { t, fmt } = useLanguage();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [tokens, setTokens] = useState<AccessToken[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newMaxUses, setNewMaxUses] = useState('0');
  const [newExpires, setNewExpires] = useState('');
  const [creatingToken, setCreatingToken] = useState(false);
  const qrWrapperRef = useRef<HTMLDivElement>(null);

  const shareUrl = form ? `${window.location.origin}/exam/${form.id}` : '';

  useEffect(() => {
    if (!open || !form || !user) return;
    setLoadingTokens(true);
    listFormAccessTokens(form.id, user.uid)
      .then(setTokens)
      .catch(() => {})
      .finally(() => setLoadingTokens(false));
  }, [open, form, user]);

  if (!form) return null;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    toast.success('Link copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadQr = () => {
    const svg = qrWrapperRef.current?.querySelector('svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sobtest-${form.id}-qr.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStatusChange = async (status: FormStatus) => {
    try {
      await updateFormStatus(form.id, status);
      onFormUpdated?.({ status });
      toast.success(`Form status updated to ${status}`);
    } catch (err) {
      toast.error('Failed to update status', err instanceof Error ? err.message : undefined);
    }
  };

  const handleAccessModeChange = async (accessMode: AccessMode) => {
    try {
      await updateDoc(doc(db, 'forms', form.id), {
        accessMode,
        updatedAt: serverTimestamp(),
      });
      onFormUpdated?.({ accessMode });
      toast.success(
        accessMode === 'restricted'
          ? 'Access restricted to valid exam codes'
          : 'Form set to public access'
      );
    } catch (err) {
      toast.error('Failed to update access mode', err instanceof Error ? err.message : undefined);
    }
  };

  const handleCreateToken = async () => {
    if (!user) return;
    setCreatingToken(true);
    try {
      const created = await createAccessToken({
        formId: form.id,
        creatorId: user.uid,
        label: newLabel || 'Batch Access Code',
        maxUses: Number(newMaxUses) || 0,
        expiresAt: newExpires,
      });
      setTokens((prev) => [created, ...prev]);
      setNewLabel('');
      setNewMaxUses('0');
      setNewExpires('');
      toast.success('Access code generated', `Code: ${created.code}`);
    } catch (err) {
      toast.error('Failed to generate access code', err instanceof Error ? err.message : undefined);
    } finally {
      setCreatingToken(false);
    }
  };

  const handleRegenerate = async (token: AccessToken) => {
    try {
      const updated = await regenerateAccessToken(token);
      setTokens((prev) => prev.map((t) => (t.id === token.id ? updated : t)));
      toast.success('Access code regenerated', `New code: ${updated.code}`);
    } catch (err) {
      toast.error('Regeneration failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleToggleActive = async (token: AccessToken) => {
    try {
      await toggleAccessTokenActive(token, !token.active);
      setTokens((prev) =>
        prev.map((t) => (t.id === token.id ? { ...t, active: !t.active } : t))
      );
      toast.success(token.active ? 'Access code paused' : 'Access code activated');
    } catch (err) {
      toast.error('Update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleDeleteToken = async (token: AccessToken) => {
    try {
      await revokeAndDeleteAccessToken(token);
      setTokens((prev) => prev.filter((t) => t.id !== token.id));
      toast.success('Access code deleted');
    } catch (err) {
      toast.error('Delete failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.share.title}
      description={form.title}
      maxWidth="xl"
      footer={
        <Button variant="outline" onClick={onClose}>
          {t.common.done}
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Share Link & QR */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
          <div className="md:col-span-2 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t.share.shareableUrl}
              </label>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="flex-1 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-700 dark:text-slate-300"
                />
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleCopy}
                  icon={copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                >
                  {copied ? t.common.copied : t.common.copy}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label={t.share.availabilityStatus}
                value={form.status}
                onChange={(e) => handleStatusChange(e.target.value as FormStatus)}
              >
                <option value="draft">{t.share.statusDraft}</option>
                <option value="published">{t.share.statusPublished}</option>
                <option value="closed">{t.share.statusClosed}</option>
                <option value="archived">{t.share.statusArchived}</option>
              </Select>

              <Select
                label={t.share.accessPermission}
                value={form.accessMode}
                onChange={(e) => handleAccessModeChange(e.target.value as AccessMode)}
              >
                <option value="public">{t.share.accessPublic}</option>
                <option value="restricted">{t.share.accessRestricted}</option>
              </Select>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-950">
            <div ref={qrWrapperRef} className="p-2 bg-white rounded-lg">
              <QRCodeSVG value={shareUrl} size={120} level="M" />
            </div>
            <button
              type="button"
              onClick={handleDownloadQr}
              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {t.share.downloadQr}
            </button>
          </div>
        </div>

        {/* Access Codes Section */}
        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                {t.share.accessCodesTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {form.accessMode === 'restricted'
                  ? t.share.accessCodesRestrictedHint
                  : t.share.accessCodesPublicHint}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <Input
              label={t.share.codeLabel}
              placeholder={t.share.codeLabelPlaceholder}
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
            />
            <Input
              label={t.share.maxUses}
              type="number"
              min={0}
              value={newMaxUses}
              onChange={(e) => setNewMaxUses(e.target.value)}
            />
            <Input
              label={t.share.expiresAt}
              type="datetime-local"
              value={newExpires}
              onChange={(e) => setNewExpires(e.target.value)}
            />
            <Button
              variant="outline"
              loading={creatingToken}
              onClick={handleCreateToken}
              icon={<Plus className="w-4 h-4" />}
            >
              {t.share.generateCode}
            </Button>
          </div>

          {loadingTokens ? (
            <p className="text-xs text-slate-500 py-4">{t.share.loadingCodes}</p>
          ) : tokens.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              {t.share.noCodes}
            </p>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800">
              {tokens.map((tok) => (
                <div
                  key={tok.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <code className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {tok.code}
                      </code>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {tok.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {tok.active ? t.common.active : t.common.revoked} · {fmt(t.share.usedLabel, { used: tok.usedCount })}
                      {tok.maxUses > 0 ? ` / ${tok.maxUses}` : ` ${t.share.unlimited}`}
                      {tok.expiresAt ? ` · ${t.share.expiresLabel} ${formatShortDate(tok.expiresAt)}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        navigator.clipboard.writeText(tok.code);
                        toast.success(t.common.copied);
                      }}
                      icon={<Copy className="w-3.5 h-3.5" />}
                    >
                      {t.common.copy}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleRegenerate(tok)}
                      icon={<RefreshCw className="w-3.5 h-3.5" />}
                    >
                      {t.share.regenerate}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleToggleActive(tok)}
                      icon={tok.active ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    >
                      {tok.active ? t.share.revoke : t.share.enable}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteToken(tok)}
                      className="text-red-600 dark:text-red-400"
                      icon={<Trash2 className="w-3.5 h-3.5" />}
                    >
                      {t.common.delete}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
