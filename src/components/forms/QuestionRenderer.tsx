import { useState } from 'react';
import { UploadCloud, FileText, X } from 'lucide-react';
import { uploadFormAsset } from '../../services/forms';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import type { AnswerValue, Question } from '../../types';

export function QuestionRenderer({
  question,
  index,
  value,
  onChange,
  disabled = false,
  isPreview = false,
  flagged,
  onToggleFlag,
}: {
  question: Question;
  index: number;
  value: AnswerValue | undefined;
  onChange: (val: AnswerValue) => void;
  disabled?: boolean;
  isPreview?: boolean;
  flagged?: boolean;
  onToggleFlag?: () => void;
}) {
  const { t, fmt } = useLanguage();
  const toast = useToast();
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const maxBytes = (question.maxFileSizeMb || 10) * 1024 * 1024;
    if (file.size > maxBytes) {
      toast.error('File too large', `Maximum allowed size is ${question.maxFileSizeMb || 10} MB.`);
      e.target.value = '';
      return;
    }

    if (isPreview) {
      onChange({ name: file.name, url: '#preview-file', size: file.size, type: file.type });
      e.target.value = '';
      return;
    }

    setUploading(true);
    try {
      const url = await uploadFormAsset(file, `submissions/${question.formId}`);
      onChange({ name: file.name, url, size: file.size, type: file.type });
      toast.success('File uploaded');
    } catch (err) {
      toast.error('File upload failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const scaleValues: number[] = [];
  const min = question.scaleMin ?? 1;
  const max = question.scaleMax ?? 5;
  for (let i = min; i <= max; i++) scaleValues.push(i);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{fmt(t.question.questionNum, { num: index + 1 })}</span>
            {question.points > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{question.points} {t.common.pts}</span>
              </>
            )}
            {question.required && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-red-600 dark:text-red-400 font-medium">{t.common.required}</span>
              </>
            )}
          </div>
          <h3 className="text-base font-medium text-slate-900 dark:text-slate-100">
            {question.title || t.question.untitled}
          </h3>
          {question.description && (
            <p className="text-sm text-slate-500 dark:text-slate-400">{question.description}</p>
          )}
        </div>

        {onToggleFlag && (
          <button
            type="button"
            onClick={onToggleFlag}
            className={`px-2.5 py-1 rounded-md border text-xs font-medium shrink-0 transition-colors cursor-pointer ${
              flagged
                ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {flagged ? t.question.flagged : t.question.flag}
          </button>
        )}
      </div>

      {question.imageUrl && (
        <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 max-w-lg bg-slate-50 dark:bg-slate-950">
          <img
            src={question.imageUrl}
            alt={question.title}
            referrerPolicy="no-referrer"
            className="w-full max-h-64 object-contain"
          />
        </div>
      )}

      {/* Input Area */}
      {question.type === 'short_answer' && (
        <input
          type="text"
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t.question.yourAnswer}
          className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />
      )}

      {question.type === 'paragraph' && (
        <textarea
          rows={4}
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t.question.detailedResponse}
          className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />
      )}

      {question.type === 'multiple_choice' && (
        <div className="space-y-2">
          {question.options.map((opt, idx) => {
            const selected = value === opt;
            return (
              <label
                key={idx}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                  selected
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <input
                  type="radio"
                  name={question.id}
                  disabled={disabled}
                  checked={selected}
                  onChange={() => onChange(opt)}
                  className="accent-blue-600 w-4 h-4"
                />
                <span className="text-sm text-slate-800 dark:text-slate-200">{opt}</span>
              </label>
            );
          })}
        </div>
      )}

      {question.type === 'checkboxes' && (
        <div className="space-y-2">
          {question.options.map((opt, idx) => {
            const arr = Array.isArray(value) ? value : [];
            const selected = arr.includes(opt);
            return (
              <label
                key={idx}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                  selected
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={selected}
                  onChange={() => {
                    const next = selected ? arr.filter((v) => v !== opt) : [...arr, opt];
                    onChange(next);
                  }}
                  className="accent-blue-600 w-4 h-4 rounded"
                />
                <span className="text-sm text-slate-800 dark:text-slate-200">{opt}</span>
              </label>
            );
          })}
        </div>
      )}

      {question.type === 'dropdown' && (
        <select
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className="w-full sm:w-72 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
        >
          <option value="">{t.question.chooseOption}</option>
          {question.options.map((opt, idx) => (
            <option key={idx} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      )}

      {question.type === 'linear_scale' && (
        <div className="pt-2">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {question.scaleMinLabel && (
              <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                {question.scaleMinLabel}
              </span>
            )}
            {scaleValues.map((num) => {
              const selected = Number(value) === num;
              return (
                <button
                  key={num}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(num)}
                  className={`w-10 h-10 rounded-lg border text-sm font-medium tabular-nums transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {num}
                </button>
              );
            })}
            {question.scaleMaxLabel && (
              <span className="text-xs text-slate-500 dark:text-slate-400 ml-1">
                {question.scaleMaxLabel}
              </span>
            )}
          </div>
        </div>
      )}

      {question.type === 'date' && (
        <input
          type="date"
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className="w-full sm:w-64 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
        />
      )}

      {question.type === 'time' && (
        <input
          type="time"
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className="w-full sm:w-48 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
        />
      )}

      {question.type === 'file_upload' && (
        <div>
          {value && typeof value === 'object' && 'name' in value ? (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-sm text-slate-800 dark:text-slate-200 truncate">{value.name}</span>
              </div>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onChange('')}
                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  aria-label="Remove file"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-4 py-6 cursor-pointer hover:border-blue-500 transition-colors">
              <UploadCloud className="w-5 h-5 text-slate-400 mb-2" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {uploading ? t.question.uploadingFile : t.question.uploadPrompt}
              </span>
              <span className="text-xs text-slate-400 mt-1">
                {fmt(t.question.allowedLabel, {
                  types: question.allowedFileTypes || 'Any',
                  size: question.maxFileSizeMb || 10,
                })}
              </span>
              <input
                type="file"
                disabled={disabled || uploading}
                accept={question.allowedFileTypes || undefined}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
