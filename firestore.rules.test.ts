/**
 * Security rules verification suite specification for SobTest "Dirty Dozen" payloads.
 * Run with @firebase/rules-unit-testing against the Firestore Emulator when testing locally.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  actor: 'student' | 'other_teacher' | 'unauthenticated';
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation on Signup',
    collectionPath: 'users/student_1',
    operation: 'create',
    actor: 'student',
    payload: { uid: 'student_1', role: 'admin', email: 'student@example.com' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-Role Upgrade on Update',
    collectionPath: 'users/student_1',
    operation: 'update',
    actor: 'student',
    payload: { role: 'teacher' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Pre-Submission Answer Key Read',
    collectionPath: 'forms/exam_1/answerKeys/q_1',
    operation: 'get',
    actor: 'student',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Score Spoofing on Response Create',
    collectionPath: 'responses/resp_1',
    operation: 'create',
    actor: 'student',
    payload: { formId: 'exam_1', respondentId: 'student_1', autoScore: 100, totalScore: 100, gradingStatus: 'graded' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Post-Submission Score Update by Student',
    collectionPath: 'responses/resp_1',
    operation: 'update',
    actor: 'student',
    payload: { manualScore: 50, totalScore: 150 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Locked Exam Session Self-Unlock',
    collectionPath: 'examSessions/sess_1',
    operation: 'update',
    actor: 'student',
    payload: { status: 'active', violationCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Re-Entry Request Self-Approval',
    collectionPath: 'reentryRequests/req_1',
    operation: 'update',
    actor: 'student',
    payload: { status: 'approved', authorizationCode: 'FAKE_CODE' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Security Incident Deletion by Student',
    collectionPath: 'examIncidents/inc_1',
    operation: 'delete',
    actor: 'student',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Access Token Collection Enumeration',
    collectionPath: 'accessTokens',
    operation: 'list',
    actor: 'student',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Shadow Ghost Field Injection on Form Create',
    collectionPath: 'forms/form_1',
    operation: 'create',
    actor: 'other_teacher',
    payload: { id: 'form_1', creatorId: 'teacher_2', title: 'Test', ghostBypass: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Path ID Poisoning (Oversized ID)',
    collectionPath: `forms/${'a'.repeat(300)}`,
    operation: 'create',
    actor: 'other_teacher',
    payload: { id: 'a'.repeat(300), title: 'Poison' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Backdated Client Timestamp Spoofing',
    collectionPath: 'forms/form_2',
    operation: 'create',
    actor: 'other_teacher',
    payload: { id: 'form_2', creatorId: 'teacher_2', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
