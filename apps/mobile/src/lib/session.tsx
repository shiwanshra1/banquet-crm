import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { can, type Permission, type Role, type VenueType } from '@atithi/shared';
import { api, ApiFail, configureApi } from './api';
import { useAuth } from './auth';
import { clearCache } from './store';

/** Bump when the consent text changes; people are asked again. */
export const CONSENT_VERSION = '2026-12';

export interface OrgSummary {
  id: string;
  name: string;
  venueType: VenueType;
  city: string;
  role: Role;
}
export interface Me {
  user: { uid: string; email: string | null; name: string | null; consent: { version: string; marketing: boolean; analytics: boolean } | null };
  orgs: OrgSummary[];
}

interface SessionCtx {
  me: Me | null;
  org: OrgSummary | null;
  role: Role | null;
  ready: boolean;
  error: string | null;
  can: (p: Permission) => boolean;
  reload: () => Promise<Me | null>;
  switchOrg: (id: string) => void;
}
const Ctx = createContext<SessionCtx | null>(null);
export function useSession() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSession outside SessionProvider');
  return c;
}

/** After sign-in: who am I, which properties, which one is open. Wires the API client's token + org header. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { status, token, user } = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const orgRef = useRef<string | null>(null);
  orgRef.current = orgId;

  useEffect(() => {
    configureApi({ getToken: token, getOrg: () => orgRef.current });
  }, [token]);

  const reload = useCallback(async () => {
    try {
      const m = await api.get<Me>('/v1/me');
      const saved = await AsyncStorage.getItem('orgId');
      const pick = m.orgs.find((o) => o.id === (orgRef.current ?? saved)) ?? m.orgs[0] ?? null;
      orgRef.current = pick?.id ?? null;
      setOrgId(pick?.id ?? null);
      setMe(m);
      setError(null);
      return m;
    } catch (e) {
      setError(e instanceof ApiFail ? e.message : 'Could not reach the server.');
      return null;
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (status === 'signedIn') {
      setReady(false);
      void reload();
    } else if (status === 'signedOut') {
      setMe(null);
      setOrgId(null);
      setReady(true);
      clearCache();
    }
  }, [status, user?.uid, reload]);

  const switchOrg = useCallback((id: string) => {
    orgRef.current = id;
    setOrgId(id);
    void AsyncStorage.setItem('orgId', id);
  }, []);

  const org = me?.orgs.find((o) => o.id === orgId) ?? null;
  const role = org?.role ?? null;
  const value = useMemo<SessionCtx>(
    () => ({ me, org, role, ready, error, can: (p) => (role ? can(role, p) : false), reload, switchOrg }),
    [me, org, role, ready, error, reload, switchOrg],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
