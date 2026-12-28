import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, PenSquare } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { LoadingSpinner } from '../components/ui/LoadingState';
import { QuestionRenderer } from '../components/forms/QuestionRenderer';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import { getFormById, getFormQuestionsPublic } from '../services/forms';
import type { AnswerValue, Form, Question } from '../types';

export default function FormPreview() {
  const { formId } = useParams<{ formId: string }>();
  const navigate = useNavigate();
  const { authReady, user } = useAuth();
  const { t, fmt } = useLanguage();
  const toast = useToast();

  const [form, setForm] = useState<Form | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authReady || !user || !formId) return;
    Promise.all([getFormById(formId), getFormQuestionsPublic(formId)])
      .then(([f, q]) => {
        setForm(f);
        setQuestions(q);
      })
      .catch((err) => toast.error('Preview failed', err instanceof Error ? err.message : undefined))
      .finally(() => setLoading(false));
  }, [authReady, user, formId, toast]);

  if (loading || !form) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <LoadingSpinner label={t.preview.loading} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-16">
      <div className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-30 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(`/forms/${form.id}/edit`)}
            icon={<ArrowLeft className="w-4 h-4" />}
          >
            {t.preview.backToEditor}
          </Button>
          <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
            {t.preview.notice}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <LanguageSwitcher compact />
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/forms/${form.id}/edit`)}
            icon={<PenSquare className="w-3.5 h-3.5" />}
          >
            {t.preview.editForm}
          </Button>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 pt-8 space-y-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="h-2.5 w-full" style={{ backgroundColor: form.themeColor || '#2563EB' }} />
          {form.coverImage && (
            <div className="aspect-[3/1] w-full overflow-hidden bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-800">
              <img src={form.coverImage} alt={form.title} className="w-full h-full object-cover" />
            </div>
          )}
          <div className="p-6 space-y-2">
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
              {form.title}
            </h1>
            {form.description && (
              <p className="text-sm text-slate-600 dark:text-slate-400">{form.description}</p>
            )}
            <div className="pt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {questions.length} {t.common.questions}
              {form.isQuiz && ` · ${fmt(t.preview.totalPoints, { pts: form.totalPoints })}`}
              {form.durationMinutes > 0 && ` · ${fmt(t.preview.minLimit, { min: form.durationMinutes })}`}
            </div>
          </div>
        </div>

        {questions.map((q, idx) => (
          <QuestionRenderer
            key={q.id}
            question={q}
            index={idx}
            isPreview
            value={answers[q.id]}
            onChange={(val) => setAnswers((prev) => ({ ...prev, [q.id]: val }))}
          />
        ))}

        <div className="flex items-center justify-between pt-2">
          <Button variant="ghost" onClick={() => setAnswers({})}>
            {t.preview.clearAnswers}
          </Button>
          <Button
            variant="primary"
            onClick={() => toast.info(t.preview.notice)}
          >
            {t.preview.simulateSubmit}
          </Button>
        </div>
      </div>
    </div>
  );
}
