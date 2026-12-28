export type UserRole = 'teacher' | 'student' | 'admin';
export type ThemePreference = 'light' | 'dark' | 'system';

export type FormStatus = 'draft' | 'published' | 'closed' | 'archived';
export type AccessMode = 'public' | 'restricted';
export type SecurityMode = 'disabled' | 'basic' | 'strict';

export type QuestionType =
  | 'short_answer'
  | 'paragraph'
  | 'multiple_choice'
  | 'checkboxes'
  | 'dropdown'
  | 'linear_scale'
  | 'date'
  | 'time'
  | 'file_upload';

export type GradingStatus = 'pending' | 'auto_graded' | 'needs_review' | 'graded';
export type CompletionStatus = 'completed' | 'timed_out';
export type SessionStatus = 'active' | 'locked' | 'submitted' | 'expired';

export type IncidentEventType =
  | 'visibility_hidden'
  | 'window_blur'
  | 'fullscreen_exit'
  | 'page_hide'
  | 'reentry_approved'
  | 'reentry_denied';

export type IncidentSeverity = 'info' | 'warning' | 'critical';
export type ReentryStatus = 'pending' | 'approved' | 'denied';

export type NotificationType =
  | 'new_response'
  | 'exam_submission'
  | 'reentry_request'
  | 'security_incident'
  | 'reentry_decision'
  | 'form_status';

// Synchronous schema boundaries matching firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  ID_MAX: 128,
  EMAIL_MAX: 254,
  DISPLAY_NAME_MAX: 100,
  URL_MAX: 500,
  TITLE_MAX: 200,
  DESCRIPTION_MAX: 2000,
  INSTRUCTIONS_MAX: 4000,
  QUESTION_TITLE_MAX: 500,
  QUESTION_DESC_MAX: 1000,
  FEEDBACK_MAX: 1000,
  OPTION_MAX: 50,
  COMMENT_MAX: 2000,
  REASON_MAX: 1000,
  REVIEWER_NOTE_MAX: 500,
  NOTIF_TITLE_MAX: 150,
  NOTIF_MSG_MAX: 500,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  themePreference: ThemePreference;
  notificationsEnabled: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Form {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  description: string;
  instructions: string;
  coverImage: string;
  themeColor: string;
  status: FormStatus;
  isQuiz: boolean;
  totalPoints: number;
  durationMinutes: number;
  maxAttempts: number;
  maxResponses: number;
  responseCount: number;
  requireSignIn: boolean;
  accessMode: AccessMode;
  securityMode: SecurityMode;
  securityThreshold: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  showScoreAfterSubmit: boolean;
  showCorrectAnswersAfterSubmit: boolean;
  startDate: string;
  endDate: string;
  questionCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Question {
  id: string;
  formId: string;
  creatorId: string;
  type: QuestionType;
  title: string;
  description: string;
  imageUrl: string;
  required: boolean;
  order: number;
  points: number;
  options: string[];
  scaleMin: number;
  scaleMax: number;
  scaleMinLabel: string;
  scaleMaxLabel: string;
  allowedFileTypes: string;
  maxFileSizeMb: number;
  updatedAt: unknown;
}

export interface AnswerKey {
  questionId: string;
  formId: string;
  creatorId: string;
  correctAnswers: string[];
  feedback: string;
  points: number;
  updatedAt: unknown;
}

export interface QuestionWithKey extends Question {
  correctAnswers: string[];
  feedback: string;
}

export type AnswerValue = string | string[] | number | { name: string; url: string; size: number; type: string };

export interface FormResponse {
  id: string;
  formId: string;
  formTitle: string;
  creatorId: string;
  respondentId: string;
  respondentName: string;
  respondentEmail: string;
  sessionId: string;
  attemptNumber: number;
  answers: Record<string, AnswerValue>;
  questionScores: Record<string, number>;
  questionComments: Record<string, string>;
  autoScore: number;
  manualScore: number;
  totalScore: number;
  maxScore: number;
  gradingStatus: GradingStatus;
  overallComment: string;
  completionStatus: CompletionStatus;
  submittedAt: unknown;
  gradedAt: unknown;
}

export interface ExamSession {
  id: string;
  formId: string;
  creatorId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  status: SessionStatus;
  securityMode: SecurityMode;
  violationCount: number;
  attemptNumber: number;
  draftAnswers: Record<string, AnswerValue>;
  flaggedQuestions: string[];
  serverSignature: string;
  accessTokenId: string;
  startedAt: unknown;
  lastActivityAt: unknown;
  endedAt: unknown;
}

export interface ExamIncident {
  id: string;
  sessionId: string;
  formId: string;
  creatorId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  eventType: IncidentEventType;
  description: string;
  severity: IncidentSeverity;
  reviewed: boolean;
  reviewerNote: string;
  occurredAt: unknown;
}

export interface ReentryRequest {
  id: string;
  sessionId: string;
  formId: string;
  formTitle: string;
  creatorId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  reason: string;
  status: ReentryStatus;
  reviewerId: string;
  reviewerComment: string;
  authorizationCode: string;
  requestedAt: unknown;
  resolvedAt: unknown;
}

export interface AccessToken {
  id: string;
  formId: string;
  creatorId: string;
  code: string;
  codeHash: string;
  label: string;
  active: boolean;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  createdAt: unknown;
}

export interface AccessTokenHash {
  codeHash: string;
  tokenId: string;
  formId: string;
  creatorId: string;
  active: boolean;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  createdAt: unknown;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  link: string;
  read: boolean;
  createdAt: unknown;
}

export interface PlatformSettings {
  allowRegistrations: boolean;
  defaultSecurityMode: SecurityMode;
  defaultMaxFileSizeMb: number;
  maintenanceMode: boolean;
  updatedAt: unknown;
}
