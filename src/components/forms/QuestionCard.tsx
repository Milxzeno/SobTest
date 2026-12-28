import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  GripVertical,
  ImagePlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Switch } from '../ui/Input';
import { uploadFormAsset } from '../../services/forms';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import type { QuestionType, QuestionWithKey } from '../../types';

export const QUESTION_TYPE_LABELS: Array<{ value: QuestionType; label: string }> = [
  { value: 'short_answer', label: 'Short Answer' },
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'checkboxes', label: 'Checkboxes' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'linear_scale', label: 'Linear Scale' },
  { value: 'date', label: 'Date' },
  { value: 'time', label: 'Time' },
  { value: 'file_upload', label: 'File Upload' },
];

export function QuestionCard({
  question,
  index,
  total,
  isQuiz,
  isSelected,
  onSelect,
  onChange,
  onDuplicate,
  onDelete,
  onMove,
  onDragStart,
  onDragOver,
  onDrop,
}: {
  question: QuestionWithKey;
  index: number;
  total: number;
  isQuiz: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onChange: (updated: QuestionWithKey) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (direction: 'up' | 'down') => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
}) {
  const { t, fmt } = useLanguage();
  const toast = useToast();
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const questionRef = useRef(question);
  questionRef.current = question;

  const hasOptions =
    question.type === 'multiple_choice' ||
    question.type === 'checkboxes' ||
    question.type === 'dropdown';

  const handleTypeChange = (nextType: QuestionType) => {
    const needsOptions =
      nextType === 'multiple_choice' ||
      nextType === 'checkboxes' ||
      nextType === 'dropdown';
    onChange({
      ...question,
      type: nextType,
      options:
        needsOptions && (!question.options || question.options.length === 0)
          ? ['Option 1', 'Option 2']
          : question.options,
      correctAnswers: [],
    });
  };

  const handleOptionChange = (optIdx: number, val: string) => {
    const oldVal = question.options[optIdx];
    const nextOptions = [...question.options];
    nextOptions[optIdx] = val;
    const nextCorrect = question.correctAnswers.map((c) => (c === oldVal ? val : c));
    onChange({ ...question, options: nextOptions, correctAnswers: nextCorrect });
  };

  const handleAddOption = () => {
    onChange({
      ...question,
      options: [...question.options, `Option ${question.options.length + 1}`],
    });
  };

  const handleRemoveOption = (optIdx: number) => {
    if (question.options.length <= 1) return;
    const removed = question.options[optIdx];
    onChange({
      ...question,
      options: question.options.filter((_, i) => i !== optIdx),
      correctAnswers: question.correctAnswers.filter((c) => c !== removed),
    });
  };

  const toggleCorrectOption = (optValue: string) => {
    if (question.type === 'checkboxes') {
      const exists = question.correctAnswers.includes(optValue);
      onChange({
        ...question,
        correctAnswers: exists
          ? question.correctAnswers.filter((c) => c !== optValue)
          : [...question.correctAnswers, optValue],
      });
    } else {
      onChange({
        ...question,
        correctAnswers: question.correctAnswers.includes(optValue) ? [] : [optValue],
      });
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image too large', 'Please select an image under 5 MB.');
      e.target.value = '';
      return;
    }
    setUploadingImg(true);
    try {
      const url = await uploadFormAsset(file, `questions/${question.formId}`);
      onChange({ ...questionRef.current, imageUrl: url });
      toast.success('Image uploaded');
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={onSelect}
      className={`rounded-xl border bg-white dark:bg-slate-900 transition-colors ${
        isSelected
          ? 'border-blue-600 dark:border-blue-500 ring-2 ring-blue-600/10'
          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
      }`}
    >
      {/* Drag Handle Strip */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 text-xs text-slate-400">
        <div className="flex items-center gap-2 cursor-grab active:cursor-grabbing">
          <GripVertical className="w-4 h-4" />
          <span className="font-medium tabular-nums text-slate-500 dark:text-slate-400">
            {fmt(t.question.questionNum, { num: index + 1 })}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={(e) => {
              e.stopPropagation();
              onMove('up');
            }}
            aria-label="Move question up"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={(e) => {
              e.stopPropagation();
              onMove('down');
            }}
            aria-label="Move question down"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Title & Type Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
          <div className="md:col-span-8 space-y-2">
            <input
              type="text"
              value={question.title}
              onChange={(e) => onChange({ ...question, title: e.target.value })}
              placeholder={t.question.titlePlaceholder}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <input
              type="text"
              value={question.description}
              onChange={(e) => onChange({ ...question, description: e.target.value })}
              placeholder={t.question.descPlaceholder}
              className="w-full h-8 px-3 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-800 focus:border-blue-600 bg-transparent text-xs text-slate-600 dark:text-slate-400 focus:outline-none"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={question.type}
              onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
              aria-label="Question type"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              {QUESTION_TYPE_LABELS.map((qt) => (
                <option key={qt.value} value={qt.value}>
                  {t.question.types[qt.value]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Optional Question Image */}
        {question.imageUrl && (
          <div className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 max-w-md bg-slate-50 dark:bg-slate-950">
            <img
              src={question.imageUrl}
              alt="Question attachment"
              referrerPolicy="no-referrer"
              className="w-full max-h-56 object-contain"
            />
            <button
              type="button"
              onClick={() => onChange({ ...question, imageUrl: '' })}
              aria-label="Remove image"
              className="absolute top-2 right-2 h-7 w-7 rounded-md bg-slate-900/75 text-white flex items-center justify-center hover:bg-slate-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Type-Specific Body */}
        {hasOptions && (
          <div className="space-y-2">
            {question.options.map((opt, oIdx) => (
              <div key={oIdx} className="flex items-center gap-2.5">
                <span className="w-4 h-4 shrink-0 flex items-center justify-center text-xs text-slate-400 tabular-nums">
                  {question.type === 'multiple_choice' && (
                    <span className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 block" />
                  )}
                  {question.type === 'checkboxes' && (
                    <span className="w-3.5 h-3.5 rounded border border-slate-300 dark:border-slate-600 block" />
                  )}
                  {question.type === 'dropdown' && `${oIdx + 1}.`}
                </span>
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => handleOptionChange(oIdx, e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                />
                {question.options.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(oIdx)}
                    aria-label="Remove option"
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={handleAddOption}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline pt-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.question.addOption}
            </button>
          </div>
        )}

        {question.type === 'short_answer' && (
          <div className="h-9 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center text-xs text-slate-400">
            {t.question.shortAnswerPlaceholder}
          </div>
        )}

        {question.type === 'paragraph' && (
          <div className="h-16 px-3 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
            {t.question.paragraphPlaceholder}
          </div>
        )}

        {question.type === 'linear_scale' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-xs text-slate-500 mb-1">{t.question.minValue}</label>
              <select
                value={question.scaleMin}
                onChange={(e) => onChange({ ...question, scaleMin: Number(e.target.value) })}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
              >
                <option value={0}>0</option>
                <option value={1}>1</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">{t.question.maxValue}</label>
              <select
                value={question.scaleMax}
                onChange={(e) => onChange({ ...question, scaleMax: Number(e.target.value) })}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
              >
                {[3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">{t.question.minLabel}</label>
              <input
                type="text"
                value={question.scaleMinLabel}
                onChange={(e) => onChange({ ...question, scaleMinLabel: e.target.value })}
                placeholder="e.g. Strongly disagree"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">{t.question.maxLabel}</label>
              <input
                type="text"
                value={question.scaleMaxLabel}
                onChange={(e) => onChange({ ...question, scaleMaxLabel: e.target.value })}
                placeholder="e.g. Strongly agree"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          </div>
        )}

        {(question.type === 'date' || question.type === 'time') && (
          <div className="h-9 w-48 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center text-xs text-slate-400">
            {question.type === 'date' ? t.question.datePlaceholder : t.question.timePlaceholder}
          </div>
        )}

        {question.type === 'file_upload' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs text-slate-500 mb-1">{t.question.allowedExt}</label>
              <input
                type="text"
                value={question.allowedFileTypes}
                onChange={(e) => onChange({ ...question, allowedFileTypes: e.target.value })}
                placeholder=".pdf,.docx,.png,.jpg"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">{t.question.maxFileSize}</label>
              <input
                type="number"
                min={1}
                max={50}
                value={question.maxFileSizeMb}
                onChange={(e) => onChange({ ...question, maxFileSizeMb: Number(e.target.value) || 10 })}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          </div>
        )}

        {/* Answer Key Drawer when Quiz Mode Active */}
        {isQuiz && showAnswerKey && (
          <div className="rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                {t.question.answerKeyHeading}
              </span>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-600 dark:text-slate-300">{t.question.pointsLabel}</label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={question.points}
                  onChange={(e) =>
                    onChange({ ...question, points: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-20 h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            {hasOptions && (
              <div className="space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {question.type === 'checkboxes' ? t.question.selectCorrectMulti : t.question.selectCorrectSingle}
                </p>
                <div className="flex flex-wrap gap-2">
                  {question.options.map((opt, idx) => {
                    const checked = question.correctAnswers.includes(opt);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggleCorrectOption(opt)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          checked
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {question.type === 'short_answer' && (
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  {t.question.exactAnswersLabel}
                </label>
                <input
                  type="text"
                  value={question.correctAnswers.join(', ')}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      correctAnswers: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="e.g. photosynthesis, light reaction"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            )}

            {(question.type === 'paragraph' || question.type === 'file_upload') && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.question.manualGradeNote}
              </p>
            )}

            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                {t.question.feedbackLabel}
              </label>
              <input
                type="text"
                value={question.feedback}
                onChange={(e) => onChange({ ...question, feedback: e.target.value })}
                placeholder={t.question.feedbackPlaceholder}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          </div>
        )}

        {/* Footer Controls */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {isQuiz && (
              <button
                type="button"
                onClick={() => setShowAnswerKey((s) => !s)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {showAnswerKey ? t.question.hideAnswerKey : t.question.answerKey} ({question.points} {t.common.pts})
                </span>
              </button>
            )}

            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{uploadingImg ? t.question.uploading : t.question.addImage}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageUpload}
              />
            </label>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-600 dark:text-slate-400">{t.common.required}</span>
              <Switch
                checked={question.required}
                onChange={(req) => onChange({ ...question, required: req })}
              />
            </div>

            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800" />

            <button
              type="button"
              onClick={onDuplicate}
              aria-label="Duplicate question"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onDelete}
              disabled={total <= 1}
              aria-label="Delete question"
              className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
