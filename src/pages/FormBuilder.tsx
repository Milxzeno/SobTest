import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Cloud,
  Crop,
  Eye,
  Loader2,
  Plus,
  Redo2,
  Share2,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input, Select, Switch, Textarea } from '../components/ui/Input';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { LoadingSpinner } from '../components/ui/LoadingState';
import { QuestionCard, QUESTION_TYPE_LABELS } from '../components/forms/QuestionCard';
import { ShareDialog } from '../components/forms/ShareDialog';
import { HeaderImageCropDialog } from '../components/forms/HeaderImageCropDialog';
import { DeleteFormDialog } from '../components/forms/DeleteFormDialog';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import {
  createDefaultQuestion,
  deleteForm,
  getFormWithQuestionsForEditor,
  PRESET_HEADER_IMAGES,
  saveFormAndQuestions,
  THEME_COLORS,
  uploadFormAsset,
} from '../services/forms';
import type { Form, FormStatus, QuestionType, QuestionWithKey, SecurityMode } from '../types';
import { generateId } from '../utils/formatters';

interface BuilderSnapshot {
  form: Form;
  questions: QuestionWithKey[];
}

export default function FormBuilder() {
  const { formId } = useParams<{ formId: string }>();
  const navigate = useNavigate();
  const { user, authReady } = useAuth();
  const { t, fmt } = useLanguage();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [questions, setQuestions] = useState<QuestionWithKey[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [selectedQId, setSelectedQId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'questions' | 'exam' | 'settings'>('questions');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'unsaved' | 'error'>('saved');
  const [shareOpen, setShareOpen] = useState(false);
  const [cropSource, setCropSource] = useState<{
    src: string;
    fileName: string;
    revokeOnClose: boolean;
  } | null>(null);
  const [uploadingCroppedHeader, setUploadingCroppedHeader] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingForm, setDeletingForm] = useState(false);

  // Undo / Redo history
  const [past, setPast] = useState<BuilderSnapshot[]>([]);
  const [future, setFuture] = useState<BuilderSnapshot[]>([]);
  const dragIndexRef = useRef<number | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedRef = useRef(false);
  const formRef = useRef<Form | null>(null);
  const questionsRef = useRef<QuestionWithKey[]>([]);
  const deletedIdsRef = useRef<string[]>([]);

  formRef.current = form;
  questionsRef.current = questions;
  deletedIdsRef.current = deletedIds;

  const userId = user?.uid;

  useEffect(() => {
    if (!authReady || !userId || !formId) return;
    let cancelled = false;
    initializedRef.current = false;
    setLoading(true);
    getFormWithQuestionsForEditor(formId)
      .then((bundle) => {
        if (cancelled) return;
        if (!bundle) {
          toast.error('Form not found');
          navigate('/forms');
          return;
        }
        setForm(bundle.form);
        setQuestions(bundle.questions);
        if (bundle.questions[0]) setSelectedQId(bundle.questions[0].id);
        initializedRef.current = true;
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error('Failed to load form', err instanceof Error ? err.message : undefined);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, userId, formId, navigate, toast]);

  const commitChange = useCallback(
    (nextForm: Form, nextQuestions: QuestionWithKey[], recordHistory = true) => {
      if (recordHistory && form) {
        setPast((p) => [...p.slice(-24), { form, questions }]);
        setFuture([]);
      }
      const computedPoints = nextForm.isQuiz
        ? nextQuestions.reduce((acc, q) => acc + (Number(q.points) || 0), 0)
        : 0;
      setForm({ ...nextForm, totalPoints: computedPoints, questionCount: nextQuestions.length });
      setQuestions(nextQuestions);
      setSaveState('unsaved');
    },
    [form, questions]
  );

  const performSave = useCallback(
    async (targetForm: Form, targetQuestions: QuestionWithKey[], toDelete: string[]) => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      setSaveState('saving');
      try {
        await saveFormAndQuestions(targetForm, targetQuestions, toDelete);
        setDeletedIds([]);
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    },
    []
  );

  // Debounced auto-save (>= 1.2s)
  useEffect(() => {
    if (!initializedRef.current || !form || saveState !== 'unsaved') return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    saveTimerRef.current = setTimeout(() => {
      void performSave(form, questions, deletedIds);
    }, 1200);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [form, questions, deletedIds, saveState, performSave]);

  const handleUndo = useCallback(() => {
    if (past.length === 0 || !form) return;
    const prev = past[past.length - 1];
    setFuture((f) => [{ form, questions }, ...f.slice(0, 24)]);
    setPast((p) => p.slice(0, -1));
    setForm(prev.form);
    setQuestions(prev.questions);
    setSaveState('unsaved');
  }, [past, form, questions]);

  const handleRedo = useCallback(() => {
    if (future.length === 0 || !form) return;
    const next = future[0];
    setPast((p) => [...p.slice(-24), { form, questions }]);
    setFuture((f) => f.slice(1));
    setForm(next.form);
    setQuestions(next.questions);
    setSaveState('unsaved');
  }, [future, form, questions]);

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  if (loading || !form) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <LoadingSpinner label={t.builder.opening} />
      </div>
    );
  }

  const handleAddQuestion = (type: QuestionType = 'multiple_choice') => {
    if (!user) return;
    const q = createDefaultQuestion(form.id, user.uid, questions.length);
    q.type = type;
    if (type !== 'multiple_choice' && type !== 'checkboxes' && type !== 'dropdown') {
      q.options = [];
    }
    commitChange(form, [...questions, q]);
    setSelectedQId(q.id);
  };

  const handleDuplicateQuestion = (q: QuestionWithKey, idx: number) => {
    const clone: QuestionWithKey = {
      ...q,
      id: generateId('q'),
      title: `${q.title} (Copy)`,
      order: idx + 1,
    };
    const next = [...questions.slice(0, idx + 1), clone, ...questions.slice(idx + 1)];
    commitChange(form, next);
    setSelectedQId(clone.id);
  };

  const handleDeleteQuestion = (qId: string) => {
    if (questions.length <= 1) return;
    setDeletedIds((d) => [...d, qId]);
    const next = questions.filter((q) => q.id !== qId);
    commitChange(form, next);
  };

  const handleMoveQuestion = (idx: number, dir: 'up' | 'down') => {
    const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    const next = [...questions];
    [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
    commitChange(form, next);
  };

  const handleDropReorder = (dropIndex: number) => {
    const startIndex = dragIndexRef.current;
    dragIndexRef.current = null;
    if (startIndex === null || startIndex === dropIndex) return;
    const next = [...questions];
    const [moved] = next.splice(startIndex, 1);
    next.splice(dropIndex, 0, moved);
    commitChange(form, next);
  };

  const closeCropDialog = () => {
    if (cropSource?.revokeOnClose) {
      URL.revokeObjectURL(cropSource.src);
    }
    setCropSource(null);
  };

  const handleHeaderUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Image too large', 'Please select an image under 10 MB.');
      e.target.value = '';
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setCropSource({ src: objectUrl, fileName: file.name, revokeOnClose: true });
    e.target.value = '';
  };

  const handleConfirmCroppedHeader = async (croppedFile: File) => {
    setUploadingCroppedHeader(true);
    try {
      const url = await uploadFormAsset(croppedFile, `headers/${form.id}`);
      const latestForm = formRef.current || form;
      const latestQuestions = questionsRef.current;
      const nextForm = { ...latestForm, coverImage: url };
      commitChange(nextForm, latestQuestions);
      await performSave(nextForm, latestQuestions, deletedIdsRef.current);
      toast.success('Header image updated');
      closeCropDialog();
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingCroppedHeader(false);
    }
  };

  const handleDeleteCurrentForm = async () => {
    setDeletingForm(true);
    try {
      await deleteForm(form.id);
      toast.success('Form deleted');
      navigate('/forms');
    } catch (err) {
      toast.error('Delete failed', err instanceof Error ? err.message : undefined);
    } finally {
      setDeletingForm(false);
    }
  };

  const handlePublishToggle = async () => {
    const nextStatus: FormStatus = form.status === 'published' ? 'closed' : 'published';
    const nextForm = { ...form, status: nextStatus };
    commitChange(nextForm, questions);
    await performSave(nextForm, questions, deletedIds);
    toast.success(nextStatus === 'published' ? 'Form published and live' : 'Form closed');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      {/* Builder Top Toolbar */}
      <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-30 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/forms')}
            icon={<ArrowLeft className="w-4 h-4" />}
          >
            {t.common.back}
          </Button>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
          <input
            type="text"
            value={form.title}
            onChange={(e) => commitChange({ ...form, title: e.target.value }, questions)}
            aria-label={t.builder.formTitlePlaceholder}
            className="text-sm sm:text-base font-display font-semibold text-slate-900 dark:text-slate-100 bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-600 rounded-md px-2 py-1 truncate max-w-[180px] sm:max-w-xs focus:outline-none"
          />

          {/* Auto-Save Status Indicator */}
          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {saveState === 'saving' && (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                <span>{t.common.saving}</span>
              </>
            )}
            {saveState === 'saved' && (
              <>
                <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{t.common.saved}</span>
              </>
            )}
            {saveState === 'unsaved' && <span>{t.common.unsaved}</span>}
            {saveState === 'error' && (
              <button
                type="button"
                onClick={() => performSave(form, questions, deletedIds)}
                className="text-red-600 hover:underline cursor-pointer"
              >
                {t.common.saveFailedRetry}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <LanguageSwitcher compact />
          <Button
            variant="ghost"
            size="sm"
            disabled={past.length === 0}
            onClick={handleUndo}
            title={`${t.builder.undo} (Ctrl+Z)`}
            icon={<Undo2 className="w-4 h-4" />}
          >
            <span className="hidden sm:inline">{t.builder.undo}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={future.length === 0}
            onClick={handleRedo}
            title={`${t.builder.redo} (Ctrl+Y)`}
            icon={<Redo2 className="w-4 h-4" />}
          >
            <span className="hidden sm:inline">{t.builder.redo}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              if (saveState === 'unsaved') await performSave(form, questions, deletedIds);
              navigate(`/forms/${form.id}/preview`);
            }}
            icon={<Eye className="w-4 h-4" />}
          >
            {t.common.preview}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShareOpen(true)}
            icon={<Share2 className="w-4 h-4" />}
          >
            {t.common.share}
          </Button>
          <Button
            variant={form.status === 'published' ? 'secondary' : 'primary'}
            size="sm"
            onClick={handlePublishToggle}
            icon={form.status === 'published' ? <Check className="w-4 h-4" /> : undefined}
          >
            {form.status === 'published' ? t.builder.published : t.builder.publish}
          </Button>
        </div>
      </header>

      {/* Builder Section Tabs */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex items-center gap-6">
          {(
            [
              { id: 'questions', label: fmt(t.builder.tabQuestions, { count: questions.length }) },
              { id: 'exam', label: t.builder.tabExam },
              { id: 'settings', label: t.builder.tabSettings },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Editor Canvas */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {activeTab === 'questions' && (
          <>
            {/* Form Header Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="h-2.5 w-full" style={{ backgroundColor: form.themeColor || '#2563EB' }} />
              {form.coverImage && (
                <div className="aspect-[3/1] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-800">
                  <img
                    src={form.coverImage}
                    alt="Form header"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-6 space-y-4">
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => commitChange({ ...form, title: e.target.value }, questions)}
                  placeholder={t.builder.formTitlePlaceholder}
                  className="w-full text-2xl font-display font-bold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-blue-600 pb-1 focus:outline-none"
                />
                <Textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => commitChange({ ...form, description: e.target.value }, questions)}
                  placeholder={t.builder.formDescPlaceholder}
                />
                <Textarea
                  rows={2}
                  value={form.instructions}
                  onChange={(e) => commitChange({ ...form, instructions: e.target.value }, questions)}
                  placeholder={t.builder.formInstrPlaceholder}
                />
              </div>
            </div>

            {/* Question List */}
            <div className="space-y-4">
              {questions.map((q, idx) => (
                <QuestionCard
                  key={q.id}
                  question={q}
                  index={idx}
                  total={questions.length}
                  isQuiz={form.isQuiz}
                  isSelected={selectedQId === q.id}
                  onSelect={() => setSelectedQId(q.id)}
                  onChange={(updated) => {
                    const prevQ = questions.find((item) => item.id === q.id);
                    const next = questions.map((item) => (item.id === q.id ? updated : item));
                    commitChange(form, next);
                    if (prevQ && prevQ.imageUrl !== updated.imageUrl) {
                      void performSave(form, next, deletedIds);
                    }
                  }}
                  onDuplicate={() => handleDuplicateQuestion(q, idx)}
                  onDelete={() => handleDeleteQuestion(q.id)}
                  onMove={(dir) => handleMoveQuestion(idx, dir)}
                  onDragStart={() => {
                    dragIndexRef.current = idx;
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropReorder(idx)}
                />
              ))}
            </div>

            {/* Add Question Bar */}
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {t.builder.addQuestionTitle}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {QUESTION_TYPE_LABELS.slice(0, 5).map((qt) => (
                  <Button
                    key={qt.value}
                    size="sm"
                    variant="outline"
                    onClick={() => handleAddQuestion(qt.value)}
                    icon={<Plus className="w-3.5 h-3.5" />}
                  >
                    {t.question.types[qt.value]}
                  </Button>
                ))}
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleAddQuestion(e.target.value as QuestionType);
                      e.target.value = '';
                    }
                  }}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value="" disabled>
                    {t.builder.moreTypes}
                  </option>
                  {QUESTION_TYPE_LABELS.slice(5).map((qt) => (
                    <option key={qt.value} value={qt.value}>
                      {t.question.types[qt.value]}
                    </option>
                  ))}
                </select>
              </div>
            </Card>
          </>
        )}

        {activeTab === 'exam' && (
          <div className="space-y-6">
            <Card padding="lg" className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.builder.quizModeTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.builder.quizModeDesc}
                  </p>
                </div>
                {form.isQuiz && (
                  <span className="text-sm font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {fmt(t.builder.totalPts, { pts: form.totalPoints })}
                  </span>
                )}
              </div>

              <Switch
                label={t.builder.makeQuizLabel}
                description={t.builder.makeQuizDesc}
                checked={form.isQuiz}
                onChange={(val) => commitChange({ ...form, isQuiz: val }, questions)}
              />

              {form.isQuiz && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label={t.builder.durationLabel}
                      type="number"
                      min={0}
                      max={600}
                      value={form.durationMinutes}
                      onChange={(e) =>
                        commitChange(
                          { ...form, durationMinutes: Math.max(0, Number(e.target.value) || 0) },
                          questions
                        )
                      }
                    />
                    <Input
                      label={t.builder.maxAttemptsLabel}
                      type="number"
                      min={0}
                      max={100}
                      value={form.maxAttempts}
                      onChange={(e) =>
                        commitChange(
                          { ...form, maxAttempts: Math.max(0, Number(e.target.value) || 0) },
                          questions
                        )
                      }
                    />
                  </div>

                  <Switch
                    label={t.builder.randomizeQuestions}
                    description={t.builder.randomizeQuestionsDesc}
                    checked={form.randomizeQuestions}
                    onChange={(val) => commitChange({ ...form, randomizeQuestions: val }, questions)}
                  />
                  <Switch
                    label={t.builder.randomizeOptions}
                    description={t.builder.randomizeOptionsDesc}
                    checked={form.randomizeOptions}
                    onChange={(val) => commitChange({ ...form, randomizeOptions: val }, questions)}
                  />
                  <Switch
                    label={t.builder.showScoreAfterSubmit}
                    description={t.builder.showScoreAfterSubmitDesc}
                    checked={form.showScoreAfterSubmit}
                    onChange={(val) => commitChange({ ...form, showScoreAfterSubmit: val }, questions)}
                  />
                  <Switch
                    label={t.builder.showCorrectAfterSubmit}
                    description={t.builder.showCorrectAfterSubmitDesc}
                    checked={form.showCorrectAnswersAfterSubmit}
                    onChange={(val) =>
                      commitChange({ ...form, showCorrectAnswersAfterSubmit: val }, questions)
                    }
                  />
                </div>
              )}
            </Card>

            <Card padding="lg" className="space-y-5">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.builder.secureExamTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.builder.secureExamDesc}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label={t.builder.securityModeLabel}
                  value={form.securityMode}
                  onChange={(e) =>
                    commitChange({ ...form, securityMode: e.target.value as SecurityMode }, questions)
                  }
                >
                  <option value="disabled">{t.builder.secDisabled}</option>
                  <option value="basic">{t.builder.secBasic}</option>
                  <option value="strict">{t.builder.secStrict}</option>
                </Select>

                {form.securityMode === 'strict' && (
                  <Input
                    label={t.builder.lockThresholdLabel}
                    type="number"
                    min={1}
                    max={10}
                    value={form.securityThreshold}
                    onChange={(e) =>
                      commitChange(
                        { ...form, securityThreshold: Math.max(1, Number(e.target.value) || 1) },
                        questions
                      )
                    }
                    hint={t.builder.lockThresholdHint}
                  />
                )}
              </div>
            </Card>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-6">
            <Card padding="lg" className="space-y-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.builder.appearanceTitle}
              </h2>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">
                  {t.builder.themeAccentLabel}
                </label>
                <div className="flex flex-wrap gap-2.5">
                  {THEME_COLORS.map((tc) => (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => commitChange({ ...form, themeColor: tc.hex }, questions)}
                      className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
                        form.themeColor === tc.hex
                          ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: tc.hex }} />
                      <span>{tc.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    {t.builder.headerCoverLabel}
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t.builder.uploadCustomHeader}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleHeaderUpload} />
                  </label>
                </div>

                {form.coverImage && !PRESET_HEADER_IMAGES.some((p) => p.url === form.coverImage) && (
                  <div className="rounded-lg border-2 border-blue-600 overflow-hidden bg-slate-50 dark:bg-slate-950">
                    <div className="aspect-[3/1] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                      <img
                        src={form.coverImage}
                        alt="Custom form header"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-blue-600 dark:text-blue-400">
                        {t.builder.uploadCustomHeader}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setCropSource({
                              src: form.coverImage,
                              fileName: 'header.jpg',
                              revokeOnClose: false,
                            })
                          }
                          className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:underline cursor-pointer"
                        >
                          <Crop className="w-3.5 h-3.5" />
                          <span>{t.builder.cropHeader}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => commitChange({ ...form, coverImage: '' }, questions)}
                          className="text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                        >
                          {t.common.delete}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {PRESET_HEADER_IMAGES.map((img) => {
                    const selected = form.coverImage === img.url;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => commitChange({ ...form, coverImage: img.url }, questions)}
                        className={`rounded-lg border overflow-hidden text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-blue-600 ring-2 ring-blue-600/20'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="h-16 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                          {img.url ? (
                            <img
                              src={img.url}
                              alt={img.label}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs text-slate-400">{t.builder.none}</span>
                          )}
                        </div>
                        <p className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          {img.label}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </Card>

            <Card padding="lg" className="space-y-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.builder.availabilityTitle}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label={t.builder.formStatusLabel}
                  value={form.status}
                  onChange={(e) =>
                    commitChange({ ...form, status: e.target.value as FormStatus }, questions)
                  }
                >
                  <option value="draft">{t.common.draft}</option>
                  <option value="published">{t.common.published}</option>
                  <option value="closed">{t.common.closed}</option>
                  <option value="archived">{t.common.archived}</option>
                </Select>

                <Input
                  label={t.builder.maxResponsesLabel}
                  type="number"
                  min={0}
                  value={form.maxResponses}
                  onChange={(e) =>
                    commitChange(
                      { ...form, maxResponses: Math.max(0, Number(e.target.value) || 0) },
                      questions
                    )
                  }
                />

                <Input
                  label={t.builder.startDateLabel}
                  type="datetime-local"
                  value={form.startDate}
                  onChange={(e) => commitChange({ ...form, startDate: e.target.value }, questions)}
                />

                <Input
                  label={t.builder.endDateLabel}
                  type="datetime-local"
                  value={form.endDate}
                  onChange={(e) => commitChange({ ...form, endDate: e.target.value }, questions)}
                />
              </div>
            </Card>

            <Card padding="lg" className="border-red-200 dark:border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-red-600 dark:text-red-400">
                  {t.builder.dangerZoneTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.builder.dangerZoneDesc}
                </p>
              </div>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setDeleteDialogOpen(true)}
                icon={<Trash2 className="w-4 h-4" />}
              >
                {t.myForms.deleteForm}
              </Button>
            </Card>
          </div>
        )}
      </main>

      <ShareDialog
        form={form}
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        onFormUpdated={(updates) => setForm((prev) => (prev ? { ...prev, ...updates } : null))}
      />

      <HeaderImageCropDialog
        open={Boolean(cropSource)}
        imageSrc={cropSource?.src || null}
        fileName={cropSource?.fileName}
        uploading={uploadingCroppedHeader}
        onClose={closeCropDialog}
        onConfirm={handleConfirmCroppedHeader}
      />

      <DeleteFormDialog
        form={form}
        open={deleteDialogOpen}
        deleting={deletingForm}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={handleDeleteCurrentForm}
      />
    </div>
  );
}
