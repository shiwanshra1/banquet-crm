import { z } from 'zod';

/** Messages from owners and staff to the people who run AtithiFlow. */
export const HELP_KINDS = ['help', 'complaint', 'idea'] as const;
export const HelpInput = z.object({ kind: z.enum(HELP_KINDS), message: z.string().trim().min(5, 'Write a little more').max(1500) });
export const HelpReplyInput = z.object({ reply: z.string().trim().max(1500).default(''), done: z.boolean().default(true) });
