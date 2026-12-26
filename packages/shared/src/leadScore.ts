import type { Lead } from './models';
import { daysBetween } from './dates';

export type LeadTier = 'hot' | 'warm' | 'cold';
export interface LeadScore {
  score: number;
  tier: LeadTier;
  reasons: string[];
}

/**
 * Explainable starting model (logistic on hand-set weights). Phase 2 replaces the weights with ones
 * trained on this property's own won/lost history; the inputs and output stay the same.
 */
export function scoreLead(lead: Pick<Lead, 'stage' | 'source' | 'budgetPaise' | 'guests' | 'eventDate' | 'dateFlexible' | 'firstResponseMinutes' | 'siteVisitDone'> & Partial<Pick<Lead, 'eventType'>>, basePlatePaise: number | undefined, today: string): LeadScore {
  if (lead.stage === 'won') return { score: 100, tier: 'hot', reasons: ['Booked'] };
  if (lead.stage === 'lost') return { score: 0, tier: 'cold', reasons: ['Lost'] };
  let z = -0.6;
  const reasons: string[] = [];
  const add = (w: number, why: string) => {
    z += w;
    reasons.push(`${w > 0 ? '+' : '−'} ${why}`);
  };
  if (lead.siteVisitDone || lead.stage === 'site_visit') add(1.2, 'Visited the venue');
  if (lead.stage === 'tasting') add(1.0, 'Came for tasting');
  if (lead.stage === 'hold') add(1.4, 'Date on hold');
  if (lead.source === 'walk_in' || lead.source === 'referral') add(0.6, `Strong channel (${lead.source.replace('_', ' ')})`);
  if (lead.firstResponseMinutes !== undefined) {
    if (lead.firstResponseMinutes <= 15) add(0.5, 'Replied within 15 min');
    else if (lead.firstResponseMinutes > 180) add(-0.6, 'Slow first reply');
  }
  if (lead.budgetPaise && lead.guests && basePlatePaise) {
    const perPlate = lead.budgetPaise / lead.guests;
    if (perPlate >= basePlatePaise) add(0.7, 'Budget fits plate rate');
    else if (perPlate < basePlatePaise * 0.75) add(-0.8, 'Budget well below plate rate');
  }
  if (lead.eventDate) {
    const d = daysBetween(today, lead.eventDate);
    const stay = lead.eventType === 'stay';
    if (d < 0) add(-2, stay ? 'Check-in date has passed' : 'Event date has passed');
    else if (d <= 45) add(0.4, stay ? 'Check-in is soon' : 'Event is soon');
  }
  if (lead.dateFlexible) add(0.3, 'Flexible on date');
  const score = Math.round(100 / (1 + Math.exp(-z)));
  return { score, tier: score >= 65 ? 'hot' : score >= 40 ? 'warm' : 'cold', reasons };
}
