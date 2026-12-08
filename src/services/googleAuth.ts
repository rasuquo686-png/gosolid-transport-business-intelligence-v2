import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Identity-only Google provider used solely to verify the authorized GoSolid business owner.
// Google Sheets read-only OAuth tokens are never requested or stored in browser memory.
const ownerProvider = new GoogleAuthProvider();
ownerProvider.setCustomParameters({
  prompt: 'select_account',
});

export interface OwnerAuthSession {
  user: User;
  idToken: string;
}

export function initOwnerAuth(onUserChanged: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    onUserChanged(user);
  });
}

export async function signInOwnerWithGoogle(): Promise<OwnerAuthSession> {
  const result = await signInWithPopup(auth, ownerProvider);
  const idToken = await result.user.getIdToken(true);
  return {
    user: result.user,
    idToken,
  };
}

export async function getOwnerIdToken(forceRefresh = false): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function signOutOwner(): Promise<void> {
  await signOut(auth);
}
