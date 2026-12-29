import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import { GoogleAuthProvider, getAuth, getIdToken, onAuthStateChanged, signInWithCredential, signOut as fbSignOut } from '@react-native-firebase/auth';

/** Firebase is only wired when google-services.json was present at build time (see app.config.ts). */
export const hasFirebase = !!(Constants.expoConfig?.extra as { hasFirebase?: boolean } | undefined)?.hasFirebase;
/** Demo sign-in: a dev token the API accepts only with AUTH_DEV_BYPASS=1. For trying the app before Firebase is set up. */
export const demoAllowed = process.env.EXPO_PUBLIC_DEV_AUTH === '1' || !hasFirebase;

export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  demo: boolean;
}
type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthCtx {
  status: Status;
  user: AuthUser | null;
  /** `fresh` asks Firebase for a new token even if the current one has not run out. */
  token: (fresh?: boolean) => Promise<string | null>;
  signInGoogle: () => Promise<void>;
  /** `shown` is the name on screen when it differs from the login. */
  signInDemo: (name: string, shown?: string) => Promise<void>;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);
export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

export class SignInError extends Error {}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let gone = false;
    void (async () => {
      const demo = demoAllowed ? await AsyncStorage.getItem('demoUser').catch(() => null) : null;
      if (demo) {
        try {
          setUser(JSON.parse(demo) as AuthUser);
          setStatus('signedIn');
          return;
        } catch {
          await AsyncStorage.removeItem('demoUser');
        }
      }
      if (gone) return;
      if (!hasFirebase) {
        setStatus('signedOut');
        return;
      }
      unsub = onAuthStateChanged(getAuth(), (u) => {
        setUser(u ? { uid: u.uid, email: u.email ?? '', name: u.displayName ?? u.email?.split('@')[0] ?? 'You', demo: false } : null);
        setStatus(u ? 'signedIn' : 'signedOut');
      });
    })();
    return () => {
      gone = true;
      unsub?.();
    };
  }, []);

  const token = useCallback(async (fresh = false) => {
    if (!user) return null;
    if (user.demo) return `dev:${user.uid}:${user.email}`;
    const u = getAuth().currentUser;
    return u ? getIdToken(u, fresh) : null;
  }, [user]);

  const signInGoogle = useCallback(async () => {
    if (!hasFirebase) throw new SignInError('Google sign-in needs Firebase set up (google-services.json). Use the demo for now.');
    GoogleSignin.configure({ webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '109822278687-mtlalbp99ea5f3oksfkonbej123o6cnm.apps.googleusercontent.com' });
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const res = await GoogleSignin.signIn();
      if (res.type !== 'success' || !res.data.idToken) throw new SignInError('Sign-in was cancelled.');
      await signInWithCredential(getAuth(), GoogleAuthProvider.credential(res.data.idToken));
    } catch (e) {
      if (e instanceof SignInError) throw e;
      if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) throw new SignInError('Sign-in was cancelled.');
      if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new SignInError('Google Play services are missing on this phone.');
      throw new SignInError('Could not sign in with Google. Please try again.');
    }
  }, []);

  const signInDemo = useCallback(async (name: string, shown = name) => {
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20) || 'owner';
    const u: AuthUser = { uid: `demo-${slug}`, email: `${slug}@demo.atithiflow.in`, name: shown.trim() || 'Demo owner', demo: true };
    await AsyncStorage.setItem('demoUser', JSON.stringify(u));
    setUser(u);
    setStatus('signedIn');
  }, []);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem('demoUser');
    if (hasFirebase && getAuth().currentUser) {
      await fbSignOut(getAuth());
      await GoogleSignin.signOut().catch(() => undefined);
    }
    setUser(null);
    setStatus('signedOut');
  }, []);

  const value = useMemo(() => ({ status, user, token, signInGoogle, signInDemo, signOut }), [status, user, token, signInGoogle, signInDemo, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
