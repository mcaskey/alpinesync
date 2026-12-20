import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from 'firebase/auth';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAlPEotg5yBjBQAzvPdLHwMPNMVXdFYkbA',
  authDomain: 'project-dbd5fd84-04a5-4334-a68.firebaseapp.com',
  projectId: 'project-dbd5fd84-04a5-4334-a68',
  appId: '1:43724987085:web:0f6df3ec091d874c46a784',
};

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

function getFirebaseAuth(): Auth {
  if (!cachedApp) {
    const existing = getApps().find((a) => a.name === 'alpinesync-google');
    cachedApp = existing ?? initializeApp(FIREBASE_CONFIG, 'alpinesync-google');
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  return cachedAuth;
}

export async function signInWithGooglePopupOrRedirect(): Promise<string | null> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const cred = await signInWithPopup(auth, provider);
    return await cred.user.getIdToken();
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google sign-in was canceled.');
    }

    throw err instanceof Error ? err : new Error('Unable to complete Google sign-in.');
  }
}

export async function consumePendingGoogleRedirectIdToken(): Promise<string | null> {
  try {
    const auth = getFirebaseAuth();
    const result = await getRedirectResult(auth);
    if (!result?.user) return null;
    return await result.user.getIdToken();
  } catch {
    return null;
  }
}

export async function signOutFirebaseAuth(): Promise<void> {
  try {
    const auth = getFirebaseAuth();
    await signOut(auth);
  } catch {
    // Ignore signOut errors if uninitialized
  }
}
