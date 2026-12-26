import type { Role } from '@atithi/shared';

export interface AdminHelp { id: string; kind: 'help' | 'complaint' | 'idea'; message: string; status: 'open' | 'done'; reply: string; createdAt: string; repliedAt?: string; orgId: string; property: string; city: string; name?: string; email?: string; role?: Role }
export interface AdminHome {
  today: string; properties: { total: number; fresh: number; byType: { type: string; n: number }[] };
  people: { signed: number; fresh: number; owners: number; working: number; alone: number; staffRecords: number };
  roles: { role: Role; n: number; today: number; week: number }[]; active: { today: number; week: number; month: number; since?: string };
  days: { date: string; people: number }[]; help: { open: number; complaints: number; latest: AdminHelp[] };
  attention: { id: string; name: string; city: string; why: 'waiting' | 'quiet' | 'alone'; waiting: number; lastAt?: string }[];
}
export const TYPE_LABEL: Record<string, string> = { hotel: 'Hotel', banquet: 'Banquet hall', cafe: 'Cafe', unified: 'All-in-one', airbnb: 'Airbnb' };
export const HELP_LABEL = { help: 'Need help', complaint: 'Complaint', idea: 'Idea' } as const;
export const HELP_TONE = { help: 'blue', complaint: 'danger', idea: 'green' } as const;
