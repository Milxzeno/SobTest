import { upload } from '@vercel/blob/client';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getAuthToken } from './auth';
import {
  FIELD_LIMITS,
  type AnswerKey,
  type Form,
  type FormStatus,
  type Question,
  type QuestionWithKey,
} from '../types';
import { generateId, toDate, truncateString } from '../utils/formatters';

export const PRESET_HEADER_IMAGES = [
  {
    id: 'none',
    label: 'No header image',
    url: '',
  },
  {
    id: 'academic',
    label: 'Architectural Study',
    url: '/src/assets/images/form_header_academic_1798446974854.jpg',
  },
  {
    id: 'science',
    label: 'Refracted Prisms',
    url: '/src/assets/images/form_header_science_1798446974794.jpg',
  },
  {
    id: 'minimal',
    label: 'Blue Geometry',
    url: '/src/assets/images/form_header_minimal_1798446976517.jpg',
  },
];

export const THEME_COLORS = [
  { id: 'blue', label: 'Cobalt Blue', hex: '#2563EB' },
  { id: 'indigo', label: 'Indigo', hex: '#4F46E5' },
  { id: 'emerald', label: 'Emerald', hex: '#059669' },
  { id: 'slate', label: 'Slate', hex: '#334155' },
  { id: 'amber', label: 'Amber', hex: '#D97706' },
  { id: 'rose', label: 'Crimson', hex: '#E11D48' },
];

export function createEmptyFormPayload(
  formId: string,
  creatorId: string,
  creatorName: string
): Record<string, unknown> {
  return {
    id: formId,
    creatorId,
    creatorName: truncateString(creatorName || 'Creator', FIELD_LIMITS.DISPLAY_NAME_MAX),
    title: 'Untitled Form',
    description: '',
    instructions: '',
    coverImage: PRESET_HEADER_IMAGES[1].url,
    themeColor: '#2563EB',
    status: 'draft',
    isQuiz: false,
    totalPoints: 0,
    durationMinutes: 0,
    maxAttempts: 1,
    maxResponses: 0,
    responseCount: 0,
    requireSignIn: true,
    accessMode: 'public',
    securityMode: 'disabled',
    securityThreshold: 2,
    randomizeQuestions: false,
    randomizeOptions: false,
    showScoreAfterSubmit: true,
    showCorrectAnswersAfterSubmit: false,
    startDate: '',
    endDate: '',
    questionCount: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function createDefaultQuestion(formId: string, creatorId: string, order: number): QuestionWithKey {
  return {
    id: generateId('q'),
    formId,
    creatorId,
    type: 'multiple_choice',
    title: 'Untitled Question',
    description: '',
    imageUrl: '',
    required: false,
    order,
    points: 1,
    options: ['Option 1', 'Option 2'],
    scaleMin: 1,
    scaleMax: 5,
    scaleMinLabel: 'Low',
    scaleMaxLabel: 'High',
    allowedFileTypes: '.pdf,.doc,.docx,.png,.jpg',
    maxFileSizeMb: 10,
    updatedAt: null,
    correctAnswers: [],
    feedback: '',
  };
}

export async function createNewForm(creatorId: string, creatorName: string): Promise<string> {
  const formId = generateId('frm');
  const firstQuestion = createDefaultQuestion(formId, creatorId, 0);
  const path = `forms/${formId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'forms', formId), createEmptyFormPayload(formId, creatorId, creatorName));

    const { correctAnswers, feedback, ...publicQ } = firstQuestion;
    batch.set(doc(db, 'forms', formId, 'questions', firstQuestion.id), {
      ...publicQ,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'forms', formId, 'answerKeys', firstQuestion.id), {
      questionId: firstQuestion.id,
      formId,
      creatorId,
      correctAnswers,
      feedback,
      points: firstQuestion.points,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return formId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listCreatorForms(creatorId: string): Promise<Form[]> {
  const path = 'forms';
  try {
    const q = query(collection(db, 'forms'), where('creatorId', '==', creatorId), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as Form);
    items.sort((a, b) => {
      const da = toDate(a.updatedAt)?.getTime() || 0;
      const dbTime = toDate(b.updatedAt)?.getTime() || 0;
      return dbTime - da;
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listPublishedForms(): Promise<Form[]> {
  const path = 'forms';
  try {
    const q = query(collection(db, 'forms'), where('status', '==', 'published'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Form);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getFormById(formId: string): Promise<Form | null> {
  const path = `forms/${formId}`;
  try {
    const snap = await getDoc(doc(db, 'forms', formId));
    return snap.exists() ? (snap.data() as Form) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getFormQuestionsPublic(formId: string): Promise<Question[]> {
  const path = `forms/${formId}/questions`;
  try {
    const snap = await getDocs(query(collection(db, 'forms', formId, 'questions'), limit(250)));
    const items = snap.docs.map((d) => d.data() as Question);
    items.sort((a, b) => a.order - b.order);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getFormAnswerKeys(formId: string): Promise<Record<string, AnswerKey>> {
  const path = `forms/${formId}/answerKeys`;
  try {
    const snap = await getDocs(query(collection(db, 'forms', formId, 'answerKeys'), limit(250)));
    const map: Record<string, AnswerKey> = {};
    for (const d of snap.docs) {
      const key = d.data() as AnswerKey;
      map[key.questionId] = key;
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getFormWithQuestionsForEditor(
  formId: string
): Promise<{ form: Form; questions: QuestionWithKey[] } | null> {
  const form = await getFormById(formId);
  if (!form) return null;
  const [questions, keys] = await Promise.all([
    getFormQuestionsPublic(formId),
    getFormAnswerKeys(formId),
  ]);

  const merged: QuestionWithKey[] = questions.map((q) => ({
    ...q,
    correctAnswers: keys[q.id]?.correctAnswers || [],
    feedback: keys[q.id]?.feedback || '',
  }));

  return { form, questions: merged };
}

export async function saveFormAndQuestions(
  form: Form,
  questions: QuestionWithKey[],
  deletedQuestionIds: string[]
): Promise<void> {
  const path = `forms/${form.id}`;
  const totalPoints = form.isQuiz
    ? questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0)
    : 0;

  try {
    const batch = writeBatch(db);

    batch.update(doc(db, 'forms', form.id), {
      title: truncateString(form.title.trim() || 'Untitled Form', FIELD_LIMITS.TITLE_MAX),
      description: truncateString(form.description || '', FIELD_LIMITS.DESCRIPTION_MAX),
      instructions: truncateString(form.instructions || '', FIELD_LIMITS.INSTRUCTIONS_MAX),
      coverImage: truncateString(form.coverImage || '', FIELD_LIMITS.URL_MAX),
      themeColor: truncateString(form.themeColor || '#2563EB', 20),
      status: form.status,
      isQuiz: Boolean(form.isQuiz),
      totalPoints,
      durationMinutes: Math.max(0, Math.min(600, Number(form.durationMinutes) || 0)),
      maxAttempts: Math.max(0, Math.min(100, Number(form.maxAttempts) || 0)),
      maxResponses: Math.max(0, Math.min(1000000, Number(form.maxResponses) || 0)),
      requireSignIn: Boolean(form.requireSignIn),
      accessMode: form.accessMode,
      securityMode: form.securityMode,
      securityThreshold: Math.max(1, Math.min(20, Number(form.securityThreshold) || 2)),
      randomizeQuestions: Boolean(form.randomizeQuestions),
      randomizeOptions: Boolean(form.randomizeOptions),
      showScoreAfterSubmit: Boolean(form.showScoreAfterSubmit),
      showCorrectAnswersAfterSubmit: Boolean(form.showCorrectAnswersAfterSubmit),
      startDate: truncateString(form.startDate || '', 40),
      endDate: truncateString(form.endDate || '', 40),
      questionCount: questions.length,
      updatedAt: serverTimestamp(),
    });

    for (const delId of deletedQuestionIds) {
      batch.delete(doc(db, 'forms', form.id, 'questions', delId));
      batch.delete(doc(db, 'forms', form.id, 'answerKeys', delId));
    }

    questions.forEach((q, idx) => {
      const cleanOptions = (q.options || [])
        .slice(0, FIELD_LIMITS.OPTION_MAX)
        .map((opt) => truncateString(String(opt), 200));
      const cleanCorrect = (q.correctAnswers || [])
        .slice(0, FIELD_LIMITS.OPTION_MAX)
        .map((ans) => truncateString(String(ans), 500));
      const cleanPoints = Math.max(0, Math.min(1000, Number(q.points) || 0));

      batch.set(doc(db, 'forms', form.id, 'questions', q.id), {
        id: q.id,
        formId: form.id,
        creatorId: form.creatorId,
        type: q.type,
        title: truncateString(q.title || '', FIELD_LIMITS.QUESTION_TITLE_MAX),
        description: truncateString(q.description || '', FIELD_LIMITS.QUESTION_DESC_MAX),
        imageUrl: truncateString(q.imageUrl || '', FIELD_LIMITS.URL_MAX),
        required: Boolean(q.required),
        order: idx,
        points: cleanPoints,
        options: cleanOptions,
        scaleMin: Math.max(0, Math.min(10, Number(q.scaleMin) ?? 1)),
        scaleMax: Math.max(1, Math.min(10, Number(q.scaleMax) ?? 5)),
        scaleMinLabel: truncateString(q.scaleMinLabel || '', 60),
        scaleMaxLabel: truncateString(q.scaleMaxLabel || '', 60),
        allowedFileTypes: truncateString(q.allowedFileTypes || '.pdf,.png,.jpg', 120),
        maxFileSizeMb: Math.max(1, Math.min(50, Number(q.maxFileSizeMb) || 10)),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'forms', form.id, 'answerKeys', q.id), {
        questionId: q.id,
        formId: form.id,
        creatorId: form.creatorId,
        correctAnswers: cleanCorrect,
        feedback: truncateString(q.feedback || '', FIELD_LIMITS.FEEDBACK_MAX),
        points: cleanPoints,
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateFormStatus(formId: string, status: FormStatus): Promise<void> {
  const path = `forms/${formId}`;
  try {
    await updateDoc(doc(db, 'forms', formId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function duplicateForm(sourceFormId: string, creatorId: string, creatorName: string): Promise<string> {
  const bundle = await getFormWithQuestionsForEditor(sourceFormId);
  if (!bundle) throw new Error('Source form not found.');

  const newFormId = generateId('frm');
  const path = `forms/${newFormId}`;
  try {
    const batch = writeBatch(db);
    const { form, questions } = bundle;
    batch.set(doc(db, 'forms', newFormId), {
      ...form,
      id: newFormId,
      creatorId,
      creatorName: truncateString(creatorName, FIELD_LIMITS.DISPLAY_NAME_MAX),
      title: truncateString(`${form.title} (Copy)`, FIELD_LIMITS.TITLE_MAX),
      status: 'draft',
      responseCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    questions.forEach((q, idx) => {
      const newQId = generateId('q');
      const { correctAnswers, feedback, ...pub } = q;
      batch.set(doc(db, 'forms', newFormId, 'questions', newQId), {
        ...pub,
        id: newQId,
        formId: newFormId,
        creatorId,
        order: idx,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'forms', newFormId, 'answerKeys', newQId), {
        questionId: newQId,
        formId: newFormId,
        creatorId,
        correctAnswers,
        feedback,
        points: q.points,
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    return newFormId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteForm(formId: string): Promise<void> {
  const path = `forms/${formId}`;
  try {
    await deleteDoc(doc(db, 'forms', formId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const UPLOAD_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
  zip: 'application/zip',
};

export async function uploadFormAsset(file: File, folder: string): Promise<string> {
  const token = await getAuthToken();
  if (!token) {
    throw new Error('Please sign in before uploading files.');
  }

  const dot = file.name.lastIndexOf('.');
  const ext = dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : '';
  const contentType = UPLOAD_MIME_BY_EXT[ext];
  if (!contentType) {
    throw new Error('Unsupported file type.');
  }
  const baseName = file.name.slice(0, dot).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 48) || 'asset';

  const blob = await upload(`${folder}/${baseName}.${ext}`, file, {
    access: 'public',
    handleUploadUrl: '/api/uploads',
    clientPayload: token,
    contentType,
  });
  return blob.url;
}
