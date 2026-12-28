import {
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  getDocs,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { FIELD_LIMITS, type ThemePreference, type UserProfile, type UserRole } from '../types';
import { truncateString } from '../utils/formatters';

export const BOOTSTRAP_ADMIN_EMAIL = 'zunnedheart@gmail.com';

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfile(
  user: User,
  chosenRole: 'teacher' | 'student'
): Promise<UserProfile> {
  const isBootstrapAdmin =
    user.emailVerified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
  const role: UserRole = isBootstrapAdmin ? 'admin' : chosenRole;

  const profileData = {
    uid: user.uid,
    email: truncateString(user.email || '', FIELD_LIMITS.EMAIL_MAX),
    displayName: truncateString(user.displayName || 'SobTest User', FIELD_LIMITS.DISPLAY_NAME_MAX),
    photoURL: truncateString(user.photoURL || '', FIELD_LIMITS.URL_MAX),
    role,
    themePreference: 'light' as ThemePreference,
    notificationsEnabled: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `users/${user.uid}`;
  try {
    await setDoc(doc(db, 'users', user.uid), profileData);
    if (isBootstrapAdmin) {
      await setDoc(doc(db, 'admins', user.uid), {
        uid: user.uid,
        email: profileData.email,
        grantedBy: 'system_bootstrap',
        createdAt: serverTimestamp(),
      });
    }
    const created = await getDoc(doc(db, 'users', user.uid));
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfileSettings(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'photoURL' | 'themePreference' | 'notificationsEnabled'>>
): Promise<void> {
  const path = `users/${uid}`;
  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.displayName === 'string') {
    sanitized.displayName = truncateString(updates.displayName.trim(), FIELD_LIMITS.DISPLAY_NAME_MAX);
  }
  if (typeof updates.photoURL === 'string') {
    sanitized.photoURL = truncateString(updates.photoURL, FIELD_LIMITS.URL_MAX);
  }
  if (updates.themePreference) {
    sanitized.themePreference = updates.themePreference;
  }
  if (typeof updates.notificationsEnabled === 'boolean') {
    sanitized.notificationsEnabled = updates.notificationsEnabled;
  }

  try {
    await updateDoc(doc(db, 'users', uid), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllUsersAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRoleAdmin(targetUid: string, newRole: UserRole, targetEmail: string, adminUid: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: newRole,
      updatedAt: serverTimestamp(),
    });
    if (newRole === 'admin') {
      await setDoc(doc(db, 'admins', targetUid), {
        uid: targetUid,
        email: truncateString(targetEmail, FIELD_LIMITS.EMAIL_MAX),
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listPlatformUsersLimited(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.slice(0, 100).map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getAuthToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}

export { limit };
