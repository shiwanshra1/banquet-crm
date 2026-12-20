import { tapTarget } from '@/theme';

/** Minimum 56 dp touch target (AGENTS.md). Applied as a style so it never depends on a class name. */
export const tap = { minHeight: tapTarget, minWidth: tapTarget } as const;
