# SobTest Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Role & Privilege Integrity**: Users cannot self-assign `role: 'admin'` on profile creation or update their own `role` field. Only verified platform admins can modify roles or write `/admins/{uid}`.
2. **Form Ownership & Master Gate**: Only the form `creatorId` (with `teacher` or `admin` role) or an `admin` may mutate `/forms/{formId}`, `/forms/{formId}/questions/{questionId}`, `/forms/{formId}/answerKeys/{questionId}`, or `/accessTokens/{tokenId}`.
3. **Answer Key Isolation**: Students can never read `/forms/{formId}/answerKeys/{questionId}` before submitting. Only after a verified `/submittedReceipts/{uid}_{formId}` exists AND `showCorrectAnswersAfterSubmit == true` may a respondent inspect answer keys.
4. **Score Immutability**: On `/responses/{responseId}` creation, respondents must initialize `autoScore: 0`, `manualScore: 0`, `totalScore: 0`, and `gradingStatus: 'pending'`, and can never update a submitted response.
5. **Security Record Tamper Resistance**: Students can append `/examIncidents` for their own active session, but cannot delete incidents or mark `reviewed: true`. Only the form `creatorId` or `admin` can review incidents or approve/deny `/reentryRequests`.
6. **Non-Enumerable Access Tokens**: `/accessTokens` is strictly readable only by `creatorId == request.auth.uid` or `admin`. Respondents verify access codes only via single-document `get` on `/accessTokenHashes/{sha256Hash}` (`allow list` restricted to `creatorId`).
7. **PII Isolation**: `/users/{userId}` containing email addresses is strictly restricted to the owning user or an admin.

## 2. The "Dirty Dozen" Attack Payloads (All Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation on Signup**: Create `/users/attackerUid` with `{ role: "admin" }`.
2. **Self-Role Upgrade on Update**: Update `/users/studentUid` changing `role` from `"student"` to `"teacher"`.
3. **Pre-Submission Answer Key Scraping**: `list` or `get` on `/forms/exam1/answerKeys/q1` by a student with no `/submittedReceipts/studentUid_exam1`.
4. **Score Spoofing on Submission**: Create `/responses/resp1` with `{ autoScore: 100, totalScore: 100, gradingStatus: "graded" }`.
5. **Post-Submission Score Tampering**: Student attempts `update` on `/responses/resp1` to raise `manualScore`.
6. **Locked Exam Self-Unlock**: Student attempts `update` on `/examSessions/sess1` changing `status` from `"locked"` to `"active"` or decrementing `violationCount`.
7. **Re-Entry Self-Approval**: Student updates `/reentryRequests/req1` setting `status: "approved"` and `authorizationCode: "BYPASS"`.
8. **Security Incident Deletion / Erasure**: Student attempts `delete` on `/examIncidents/inc1` or `update` setting `reviewed: true`.
9. **Access Token Enumeration**: Student executes `list` on `/accessTokens` or `/accessTokenHashes` to harvest active exam codes.
10. **Shadow Field Injection**: Create `/forms/form1` with an undeclared ghost key `{ isOfficialVerified: true }`.
11. **Path ID Poisoning**: Create `/forms/../../adminOverride` or a 1,500-character document ID.
12. **Client Timestamp Spoofing**: Create `/forms/form1` with backdated `createdAt` not equal to `request.time`.
