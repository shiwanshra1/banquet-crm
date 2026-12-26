import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { can, type Permission, type Role, type VenueType } from '@atithi/shared';
import { api, ApiFail, configureApi, setStaffPin } from './api';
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
  /** Runs AtithiFlow itself: sees the super admin dashboard. */
  admin?: boolean;
}

interface SessionCtx {
  me: Me | null;
  org: OrgSummary | null;
  role: Role | null;
  ready: boolean;
  error: string | null;
  can: (p: Permission) => boolean;
  /** Outlets this person may work in (null = all). */
  outlets: string[] | null;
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
  const [perms, setPerms] = useState<{ org: string; perms: Permission[]; outlets: string[] | null } | null>(null);
  const orgRef = useRef<string | null>(null);
  orgRef.current = orgId;
  const userRef = useRef<string | undefined>(undefined);
  userRef.current = user?.uid;

  const reloadRef = useRef<() => Promise<Me | null>>(async () => null);
  const lost = useRef(0);
  useEffect(() => {
    configureApi({
      getToken: token,
      getOrg: () => orgRef.current,
      // Taken off the property: forget what was saved here and find out what is still open to this person.
      onAccessLost: () => {
        if (Date.now() - lost.current < 5000) return;
        lost.current = Date.now();
        clearCache();
        void reloadRef.current();
      },
    });
  }, [token]);

  const reload = useCallback(async () => {
    const saved = await AsyncStorage.getItem('orgId').catch(() => null);
    const open = (m: Me) => {
      const pick = m.orgs.find((o) => o.id === (orgRef.current ?? saved)) ?? m.orgs[0] ?? null;
      orgRef.current = pick?.id ?? null;
      setOrgId(pick?.id ?? null);
      setMe(m);
    };
    try {
      const m = await api.get<Me>('/v1/me');
      open(m);
      setError(null);
      void AsyncStorage.setItem('me', JSON.stringify(m)).catch(() => undefined);
      return m;
    } catch (e) {
      setError(e instanceof ApiFail ? e.message : 'Could not reach the server.');
      // No internet at start: open with the last known properties, so saved pages still work.
      const last = e instanceof ApiFail && e.status === 0 ? await AsyncStorage.getItem('me').catch(() => null) : null;
      if (last) {
        const m = JSON.parse(last) as Me;
        if (m.user.uid === userRef.current) {
          open(m);
          return m;
        }
      }
      return null;
    } finally {
      setReady(true);
    }
  }, []);
  reloadRef.current = reload;

  useEffect(() => {
    if (status === 'signedIn') {
      setReady(false);
      void reload();
    } else if (status === 'signedOut') {
      setMe(null);
      setOrgId(null);
      setPerms(null);
      setReady(true);
      setStaffPin(null);
      clearCache();
      void AsyncStorage.multiRemove(['me', 'perms', 'orgId']);
    }
  }, [status, user?.uid, reload]);

  const switchOrg = useCallback((id: string) => {
    orgRef.current = id;
    setOrgId(id);
    // A PIN belongs to a person at one property.
    setStaffPin(null);
    void AsyncStorage.setItem('orgId', id);
  }, []);

  // The server's list wins: owners can tick or untick single permissions for a person.
  useEffect(() => {
    if (!orgId || !me) return;
    let alive = true;
    let last = 0;
    const load = () => {
      last = Date.now();
      api.get<{ perms: Permission[]; outlets: string[] | null }>('/v1/org')
        .then((r) => {
          if (!alive) return;
          const p = { org: orgId, perms: r.perms, outlets: r.outlets };
          setPerms(p);
          void AsyncStorage.setItem('perms', JSON.stringify(p)).catch(() => undefined);
        })
        .catch(async () => {
          const saved = await AsyncStorage.getItem('perms').catch(() => null);
          const p = saved ? (JSON.parse(saved) as { org: string; perms: Permission[]; outlets: string[] | null }) : null;
          if (alive && p?.org === orgId) setPerms((cur) => (cur?.org === orgId ? cur : p));
        });
    };
    load();
    // The owner may change someone's access while their phone is in their pocket.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && Date.now() - last > 60_000 && load());
    return () => {
      alive = false;
      sub.remove();
    };
  }, [orgId, me]);

  const org = me?.orgs.find((o) => o.id === orgId) ?? null;
  const role = org?.role ?? null;
  const mine = perms && perms.org === orgId ? perms : null;
  const value = useMemo<SessionCtx>(
    () => ({ me, org, role, ready, error, can: (p) => (mine ? mine.perms.includes(p) : role ? can(role, p) : false), outlets: mine?.outlets ?? null, reload, switchOrg }),
    [me, org, role, ready, error, mine, reload, switchOrg],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
