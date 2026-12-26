import type { Caller } from '@atithi/server';
import type { Permission, Role } from '@atithi/shared';

export interface Env {
  DB: D1Database;
  FIREBASE_PROJECT_ID: string;
  /** "1" accepts `Bearer dev:<uid>:<email>`. Never set in production. */
  AUTH_DEV_BYPASS?: string;
  /** Who runs AtithiFlow: emails with commas between. Set with `wrangler secret put ADMIN_EMAILS`; empty = nobody. */
  ADMIN_EMAILS?: string;
}

export interface Vars {
  caller: Caller;
  orgId: string;
  role: Role;
  /** Effective permissions: the role's defaults or the owner's custom list. */
  perms: Permission[];
  /** Outlets this member may work in; null = all. */
  outlets: string[] | null;
}

export type AppEnv = { Bindings: Env; Variables: Vars };
