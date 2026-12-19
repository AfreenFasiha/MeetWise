import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { firebaseAuth, googleProvider, isFirebaseClientConfigured } from '../lib/firebase';
import { api, setAuthTokenGetter } from '../lib/api';
import type { AuthUser, UserPreferences, UserProfile } from '../types';

const DEV_TOKEN_KEY = 'meetmind_dev_token';
const ONBOARDING_DISMISSED_KEY = 'meetmind_onboarding_dismissed';

interface AuthContextValue {
  user: AuthUser | null;
  profile: UserProfile | null;
  preferences: UserPreferences | null;
  loading: boolean;
  authMode: 'firebase' | 'local_dev';
  firebaseConfigured: boolean;
  showOnboarding: boolean;
  setShowOnboarding: (open: boolean) => void;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  dismissOnboarding: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const authMode: 'firebase' | 'local_dev' = isFirebaseClientConfigured ? 'firebase' : 'local_dev';

  const hydrateFromBackend = useCallback(async () => {
    const res = await api.get<{ user: AuthUser; profile: UserProfile; preferences: UserPreferences }>('/api/profile');
    setUser(res.user);
    setProfile(res.profile);
    setPreferences(res.preferences);
    const dismissed = localStorage.getItem(`${ONBOARDING_DISMISSED_KEY}_${res.user.uid}`);
    if (!res.profile?.onboarding_completed && !dismissed) {
      setShowOnboarding(true);
    }
  }, []);

  useEffect(() => {
    if (isFirebaseClientConfigured && firebaseAuth) {
      setAuthTokenGetter(async () => {
        const current = firebaseAuth?.currentUser;
        return current ? current.getIdToken() : null;
      });
      const unsub = onAuthStateChanged(firebaseAuth, async (fbUser: FirebaseUser | null) => {
        if (!fbUser) {
          setUser(null);
          setProfile(null);
          setPreferences(null);
          setLoading(false);
          return;
        }
        try {
          await hydrateFromBackend();
        } catch {
          setUser({
            uid: fbUser.uid,
            email: fbUser.email || '',
            name: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
            picture: fbUser.photoURL,
            auth_mode: 'firebase',
          });
        } finally {
          setLoading(false);
        }
      });
      return () => unsub();
    }

    // Local dev token mode (clearly indicated across the UI)
    setAuthTokenGetter(async () => localStorage.getItem(DEV_TOKEN_KEY));
    const existingToken = localStorage.getItem(DEV_TOKEN_KEY);
    if (!existingToken) {
      setLoading(false);
      return;
    }
    hydrateFromBackend()
      .catch(() => {
        localStorage.removeItem(DEV_TOKEN_KEY);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [hydrateFromBackend]);

  const loginWithEmail = async (email: string, password: string) => {
    if (isFirebaseClientConfigured && firebaseAuth) {
      await signInWithEmailAndPassword(firebaseAuth, email, password);
      await hydrateFromBackend();
      return;
    }
    const res = await api.post<{ token: string; user: AuthUser; profile: UserProfile }>('/api/auth/dev/login', {
      email,
      password,
    });
    localStorage.setItem(DEV_TOKEN_KEY, res.token);
    await hydrateFromBackend();
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    if (isFirebaseClientConfigured && firebaseAuth) {
      const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
      await firebaseUpdateProfile(cred.user, { displayName: name });
      await hydrateFromBackend();
      await api.patch('/api/profile', { name });
      return;
    }
    const res = await api.post<{ token: string; user: AuthUser; profile: UserProfile }>('/api/auth/dev/register', {
      name,
      email,
      password,
    });
    localStorage.setItem(DEV_TOKEN_KEY, res.token);
    await hydrateFromBackend();
  };

  const loginWithGoogle = async () => {
    if (!isFirebaseClientConfigured || !firebaseAuth) {
      throw new Error(
        'Google Sign-In requires Firebase client configuration (VITE_FIREBASE_* variables in frontend/.env).'
      );
    }
    await signInWithPopup(firebaseAuth, googleProvider);
    await hydrateFromBackend();
  };

  const logout = async () => {
    if (isFirebaseClientConfigured && firebaseAuth) {
      await firebaseSignOut(firebaseAuth);
    }
    localStorage.removeItem(DEV_TOKEN_KEY);
    setUser(null);
    setProfile(null);
    setPreferences(null);
    setShowOnboarding(false);
  };

  const refreshProfile = async () => {
    if (!user && !localStorage.getItem(DEV_TOKEN_KEY) && !firebaseAuth?.currentUser) return;
    await hydrateFromBackend();
  };

  const dismissOnboarding = () => {
    if (user) {
      localStorage.setItem(`${ONBOARDING_DISMISSED_KEY}_${user.uid}`, '1');
    }
    setShowOnboarding(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        preferences,
        loading,
        authMode,
        firebaseConfigured: isFirebaseClientConfigured,
        showOnboarding,
        setShowOnboarding,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        logout,
        refreshProfile,
        dismissOnboarding,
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
