import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { clampStr, FIELD_LIMITS } from '../lib/validation';
import type { ContactPreference, UserPrivateInfo, UserProfile } from '../types/domain';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  userProfile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  isAdmin: boolean;
  emailVerified: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserSession: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateAccountProfile: (updates: {
    displayName: string;
    phone: string;
    preferredContact: ContactPreference;
    notifyMatches: boolean;
    notifyClaims: boolean;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const BOOTSTRAPPED_ADMIN_EMAIL = 'sripriyasetty06@gmail.com';

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in Firebase Authentication yet. You can sign in instantly with Google, or enable Email/Password in the Firebase Console.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [isAdminDoc, setIsAdminDoc] = useState(false);

  const syncUserDocuments = async (firebaseUser: User) => {
    const profileRef = doc(db, 'users', firebaseUser.uid);
    const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
    const adminRef = doc(db, 'admins', firebaseUser.uid);

    try {
      const profileSnap = await getDoc(profileRef);
      if (!profileSnap.exists()) {
        const displayName = clampStr(
          firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Detective Member',
          FIELD_LIMITS.displayNameMax
        );
        const newProfile: Record<string, unknown> = {
          uid: firebaseUser.uid,
          displayName,
          role: 'user',
          accountStatus: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (firebaseUser.photoURL) {
          newProfile.photoURL = clampStr(firebaseUser.photoURL, FIELD_LIMITS.photoUrlMax);
        }
        await setDoc(profileRef, newProfile);
        setUserProfile({
          uid: firebaseUser.uid,
          displayName,
          photoURL: firebaseUser.photoURL || undefined,
          role: 'user',
          accountStatus: 'active',
        });
      } else {
        setUserProfile(profileSnap.data() as UserProfile);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
    }

    try {
      const privateSnap = await getDoc(privateRef);
      if (!privateSnap.exists()) {
        const newPrivate: UserPrivateInfo = {
          uid: firebaseUser.uid,
          email: clampStr(firebaseUser.email || '', FIELD_LIMITS.emailMax),
          preferredContact: 'in_app',
          notifyMatches: true,
          notifyClaims: true,
        };
        await setDoc(privateRef, {
          ...newPrivate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setPrivateInfo(newPrivate);
      } else {
        setPrivateInfo(privateSnap.data() as UserPrivateInfo);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/private/info`);
    }

    try {
      const adminSnap = await getDoc(adminRef);
      setIsAdminDoc(adminSnap.exists());
    } catch {
      setIsAdminDoc(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await syncUserDocuments(firebaseUser);
      } else {
        setUserProfile(null);
        setPrivateInfo(null);
        setIsAdminDoc(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const registerWithEmail = async (displayName: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, {
      displayName: clampStr(displayName, FIELD_LIMITS.displayNameMax),
    });
    await sendEmailVerification(cred.user);
    await syncUserDocuments(cred.user);
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  };

  const refreshUserSession = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setUser({ ...auth.currentUser });
    await syncUserDocuments(auth.currentUser);
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  const updateAccountProfile = async (updates: {
    displayName: string;
    phone: string;
    preferredContact: ContactPreference;
    notifyMatches: boolean;
    notifyClaims: boolean;
  }) => {
    if (!auth.currentUser) throw new Error('Not authenticated.');
    const uid = auth.currentUser.uid;
    const cleanName = clampStr(updates.displayName, FIELD_LIMITS.displayNameMax);
    if (!cleanName) throw new Error('Display name is required.');

    try {
      await updateDoc(doc(db, 'users', uid), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
      await updateProfile(auth.currentUser, { displayName: cleanName });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }

    try {
      const cleanPhone = clampStr(updates.phone, FIELD_LIMITS.phoneMax);
      await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
        email: clampStr(auth.currentUser.email || privateInfo?.email || '', FIELD_LIMITS.emailMax),
        phone: cleanPhone,
        preferredContact: updates.preferredContact,
        notifyMatches: updates.notifyMatches,
        notifyClaims: updates.notifyClaims,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/info`);
    }

    setUserProfile((prev) => (prev ? { ...prev, displayName: cleanName } : prev));
    setPrivateInfo((prev) =>
      prev
        ? {
            ...prev,
            phone: clampStr(updates.phone, FIELD_LIMITS.phoneMax),
            preferredContact: updates.preferredContact,
            notifyMatches: updates.notifyMatches,
            notifyClaims: updates.notifyClaims,
          }
        : prev
    );
  };

  const emailVerified = Boolean(user?.emailVerified);
  const isAdmin =
    emailVerified &&
    (isAdminDoc ||
      userProfile?.role === 'admin' ||
      user?.email === BOOTSTRAPPED_ADMIN_EMAIL);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        userProfile,
        privateInfo,
        isAdmin,
        emailVerified,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resetPassword,
        resendVerificationEmail,
        refreshUserSession,
        signOutUser,
        updateAccountProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
