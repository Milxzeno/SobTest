import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../services/firebase';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  createUserProfile,
  fetchUserProfile,
  signInWithGoogle,
  signOutUser,
  updateUserProfileSettings,
} from '../services/auth';
import { useTheme } from './ThemeContext';
import type { UserProfile } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  needsRoleSelection: boolean;
  loadingAction: boolean;
  authError: string | null;
  loginWithGoogle: () => Promise<void>;
  completeOnboarding: (role: 'teacher' | 'student') => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (updates: Partial<Pick<UserProfile, 'displayName' | 'photoURL' | 'themePreference' | 'notificationsEnabled'>>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsRoleSelection, setNeedsRoleSelection] = useState(false);
  const [loadingAction, setLoadingAction] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const { setTheme } = useTheme();

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError(null);
      if (!firebaseUser) {
        setProfile(null);
        setNeedsRoleSelection(false);
        setAuthReady(true);
        return;
      }

      try {
        const existing = await fetchUserProfile(firebaseUser.uid);
        if (existing) {
          setProfile(existing);
          setNeedsRoleSelection(false);
          if (existing.themePreference) {
            setTheme(existing.themePreference);
          }
        } else if (
          firebaseUser.emailVerified &&
          firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL
        ) {
          const created = await createUserProfile(firebaseUser, 'teacher');
          setProfile(created);
          setNeedsRoleSelection(false);
        } else {
          setProfile(null);
          setNeedsRoleSelection(true);
        }
      } catch (err) {
        console.error('Failed to load user profile:', err);
        setAuthError(err instanceof Error ? err.message : 'Failed to load user profile.');
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, [setTheme]);

  const loginWithGoogle = async () => {
    setLoadingAction(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } finally {
      setLoadingAction(false);
    }
  };

  const completeOnboarding = async (role: 'teacher' | 'student') => {
    if (!user) return;
    setLoadingAction(true);
    try {
      const created = await createUserProfile(user, role);
      setProfile(created);
      setNeedsRoleSelection(false);
    } finally {
      setLoadingAction(false);
    }
  };

  const logout = async () => {
    setLoadingAction(true);
    try {
      await signOutUser();
      setProfile(null);
      setNeedsRoleSelection(false);
    } finally {
      setLoadingAction(false);
    }
  };

  const refreshProfile = async () => {
    if (!user) return;
    const latest = await fetchUserProfile(user.uid);
    if (latest) setProfile(latest);
  };

  const updateProfile = async (
    updates: Partial<Pick<UserProfile, 'displayName' | 'photoURL' | 'themePreference' | 'notificationsEnabled'>>
  ) => {
    if (!user) return;
    await updateUserProfileSettings(user.uid, updates);
    await refreshProfile();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        needsRoleSelection,
        loadingAction,
        authError,
        loginWithGoogle,
        completeOnboarding,
        logout,
        refreshProfile,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
