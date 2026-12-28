import { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useLanguage } from '../../contexts/LanguageContext';
import type { Form } from '../../types';

interface DeleteFormDialogProps {
  form: Form | null;
  open: boolean;
  deleting?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

export function DeleteFormDialog({
  form,
  open,
  deleting = false,
  onClose,
  onConfirm,
}: DeleteFormDialogProps) {
  const { t, fmt } = useLanguage();
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [typedTitle, setTypedTitle] = useState('');

  useEffect(() => {
    if (open) {
      setAcceptedTerms(false);
      setTypedTitle('');
    }
  }, [open, form?.id]);

  const expectedTitle = (form?.title || '').trim();
  const titleMatches = expectedTitle.length > 0 && typedTitle.trim() === expectedTitle;
  const canDelete = acceptedTerms && titleMatches && !deleting;

  return (
    <Dialog
      open={open}
      onClose={deleting ? () => {} : onClose}
      title={t.myForms.deleteConfirmTitle}
      description={fmt(t.myForms.deleteConfirmQuestion, { title: form?.title || '' })}
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" disabled={deleting} onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            variant="danger"
            loading={deleting}
            disabled={!canDelete}
            onClick={onConfirm}
          >
            {t.myForms.deleteForm}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>{t.myForms.deleteConfirmDesc}</p>
        </div>

        {/* Terms of Use & Disclaimer */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.myForms.deleteTermsTitle}</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {t.myForms.deleteTermsBody}
          </p>
          <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600 cursor-pointer"
            />
            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
              {t.myForms.deleteTermsCheckbox}
            </span>
          </label>
        </div>

        {/* Re-enter Form Title */}
        <div className="space-y-1.5">
          <Input
            label={fmt(t.myForms.deleteTypeTitleLabel, { title: expectedTitle })}
            value={typedTitle}
            onChange={(e) => setTypedTitle(e.target.value)}
            placeholder={t.myForms.deleteTypeTitlePlaceholder}
            autoComplete="off"
          />
          {typedTitle.length > 0 && !titleMatches && (
            <p className="text-xs text-red-600 dark:text-red-400">
              {t.myForms.deleteTypeTitleMismatch}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
