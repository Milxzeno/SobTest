import * as admin from 'firebase-admin';

if (!admin.apps.length) {
  admin.initializeApp();
}

export * from './auth';
export * from './exams';
export * from './tokens';
export * from './security';
export * from './grading';
