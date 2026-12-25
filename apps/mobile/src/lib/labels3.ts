import { color } from '@/theme';
/** Plain words for Phase 3 codes. */
export const CHANNEL_LABEL: Record<string, string> = { call_in: 'Call (in)', call_out: 'Call (out)', walk_in: 'Walk-in', whatsapp: 'WhatsApp', instagram: 'Instagram', website: 'Website', google: 'Google', justdial: 'Justdial', ota: 'OTA', email: 'Email', referral: 'Referral' };
export const CHANNEL_ICON: Record<string, string> = { call_in: 'phone-incoming', call_out: 'phone-outgoing', walk_in: 'walk', whatsapp: 'whatsapp', instagram: 'instagram', website: 'web', google: 'google', justdial: 'magnify', ota: 'earth', email: 'email-outline', referral: 'account-multiple-outline' };
export const PURPOSE_LABEL: Record<string, string> = { room: 'Room', wedding: 'Wedding', party: 'Party', corporate_event: 'Corporate event', restaurant: 'Restaurant table', cafe: 'Cafe', room_service: 'Room service', complaint: 'Complaint', job: 'Job', vendor: 'Vendor', other: 'Other' };
export const PURPOSE_ICON: Record<string, string> = { room: 'bed-outline', wedding: 'ring', party: 'party-popper', corporate_event: 'briefcase-outline', restaurant: 'silverware-fork-knife', cafe: 'coffee-outline', room_service: 'room-service-outline', complaint: 'alert-circle-outline', job: 'account-tie-outline', vendor: 'truck-outline', other: 'dots-horizontal' };
export const OUTCOME_LABEL: Record<string, string> = { booked: 'Booked', follow_up: 'Follow up', price_check: 'Only asked price', unavailable: 'Not available', too_expensive: 'Too expensive', wrong_number: 'Wrong number', complaint: 'Complaint', info_given: 'Info given', other: 'Other' };
export const OUTCOME_TONE: Record<string, 'green' | 'blue' | 'sun' | 'danger' | 'grey' | 'peach'> = { booked: 'green', follow_up: 'blue', price_check: 'sun', unavailable: 'danger', too_expensive: 'peach', wrong_number: 'grey', complaint: 'danger', info_given: 'grey', other: 'grey' };
export const OUTLET_LABEL: Record<string, string> = { rooms: 'Rooms / front office', restaurant: 'Restaurant', cafe: 'Cafe', banquet: 'Banquet', bar: 'Bar', room_service: 'Room service', spa: 'Spa', laundry: 'Laundry', housekeeping: 'Housekeeping' };
export const OUTLET_ICON: Record<string, string> = { rooms: 'bed-outline', restaurant: 'silverware-fork-knife', cafe: 'coffee-outline', banquet: 'party-popper', bar: 'glass-cocktail', room_service: 'room-service-outline', spa: 'spa-outline', laundry: 'washing-machine', housekeeping: 'broom', main: 'warehouse' };
export const DEPT_LABEL: Record<string, string> = { front_desk: 'Front desk', housekeeping: 'Housekeeping', kitchen: 'Kitchen', service: 'Service', banquet: 'Banquet', maintenance: 'Maintenance', security: 'Security', store: 'Store', accounts: 'Accounts', management: 'Management', other: 'Other' };
export const HK_LABEL: Record<string, string> = { clean: 'Clean', dirty: 'Dirty', cleaning: 'Cleaning', inspected: 'Inspected', out_of_order: 'Out of order' };
/** Read inside a component, so light and dark both work. The word is always shown next to the colour. */
export const hkColor = (s: string): { bg: string; fg: string } =>
  s === 'dirty' ? { bg: color.warningSoft, fg: color.warning } : s === 'cleaning' ? { bg: color.primarySoft, fg: color.primary } : s === 'out_of_order' ? { bg: color.dangerSoft, fg: color.danger } : { bg: color.successSoft, fg: color.success };
export const HK_ICON: Record<string, string> = { clean: 'check', inspected: 'check-all', dirty: 'broom', cleaning: 'spray-bottle', out_of_order: 'wrench-outline' };
/** Who is in the room: a filled blue tile is a guest inside. */
export const stayColor = (s: string): { bg: string; fg: string } =>
  s === 'occupied' ? { bg: color.primaryFill, fg: color.onPrimary } : s === 'overdue' ? { bg: color.dangerFill, fg: color.onDanger } : s === 'departing' ? { bg: color.warningSoft, fg: color.warning } : s === 'arriving' ? { bg: color.primarySoft, fg: color.primary } : { bg: color.successSoft, fg: color.success };
export const STATE_LABEL: Record<string, string> = { overdue: 'Past check-out', occupied: 'Occupied', arriving: 'Arriving', departing: 'Leaving today', vacant: 'Vacant' };
export const APPROVAL_LABEL: Record<string, string> = { discount: 'Discount', petty_cash: 'Petty cash', leave: 'Leave', advance: 'Salary advance', purchase_order: 'Purchase order' };
export const APPROVAL_ICON: Record<string, string> = { discount: 'sale', petty_cash: 'cash', leave: 'beach', advance: 'cash-fast', purchase_order: 'cart-outline' };
export const MEAL_LABEL: Record<string, string> = { EP: 'Room only (EP)', CP: 'With breakfast (CP)', MAP: 'Breakfast + 1 meal (MAP)', AP: 'All meals (AP)' };
export const TICKET_LABEL: Record<string, string> = { maintenance: 'Repair', complaint: 'Complaint', incident: 'Incident', lost_found: 'Lost & found' };
export const TICKET_ICON: Record<string, string> = { maintenance: 'wrench-outline', complaint: 'emoticon-sad-outline', incident: 'alert-octagon-outline', lost_found: 'bag-personal-outline' };
export const EXPENSE_LABEL: Record<string, string> = { groceries: 'Groceries', repairs: 'Repairs', transport: 'Transport', cleaning: 'Cleaning', stationery: 'Stationery', utilities: 'Utilities', staff_welfare: 'Staff welfare', marketing: 'Marketing', other: 'Other' };
export const hhmm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');
export const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};
