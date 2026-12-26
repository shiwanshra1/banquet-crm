import type { Permission, Role } from '@atithi/shared';
import type { IconName } from '@/components';

/** Every page of the app in one list: the menu, the tab bar, the + button and search all read from here. */
export interface Page { path: string; icon: IconName; title: string; group: 'Daily work' | 'Hotel' | 'People' | 'Money' | 'Stock' | 'Set up'; any: Permission[]; words?: string; hotel?: boolean; many?: boolean; /** Opened from this page, so the menu does not list it a second time. */ within?: string }

export const PAGES: Page[] = [
  { path: '/leads', group: 'Daily work', icon: 'account-search-outline', title: 'Leads', any: ['crm.manage'], words: 'client customer party wedding enquiry' },
  { path: '/calendar', group: 'Daily work', icon: 'calendar-month-outline', title: 'Calendar', any: ['events.view'], words: 'event booking date hall' },
  { path: '/command', group: 'Daily work', icon: 'view-dashboard-outline', title: 'Command centre', any: ['reports.view', 'approvals.manage'], words: 'owner today overview dashboard' },
  { path: '/approvals', group: 'Daily work', icon: 'check-decagram-outline', title: 'Approvals', any: ['approvals.manage'], words: 'join request discount leave advance' },
  { path: '/enquiries', group: 'Daily work', icon: 'phone-in-talk-outline', title: 'Enquiries', any: ['enquiry.log'], words: 'call walk-in follow up' },
  { path: '/tasks', group: 'Daily work', icon: 'checkbox-marked-outline', title: 'Tasks', any: ['self.service'], words: 'to do list' },
  { path: '/logs', group: 'Daily work', icon: 'notebook-outline', title: 'Registers', any: ['self.service'], words: 'handover petty cash expense gate visitor leave' },
  { path: '/rooms', group: 'Hotel', icon: 'bed-outline', title: 'Rooms', any: ['rooms.manage'], hotel: true, words: 'reserve check in check out guest stay' },
  { path: '/housekeeping', group: 'Hotel', icon: 'broom', title: 'Housekeeping', any: ['housekeeping.use', 'rooms.manage'], hotel: true, words: 'clean dirty room' },
  { path: '/tickets', group: 'Hotel', icon: 'wrench-outline', title: 'Repairs', any: ['maintenance.use', 'rooms.manage', 'approvals.manage'], words: 'maintenance complaint lost found issue' },
  { path: '/cafe', group: 'Hotel', icon: 'coffee-outline', title: 'Cafe & restaurant', any: ['pos.use'], words: 'table order bill food' },
  { path: '/cafe/kitchen', within: '/cafe', group: 'Hotel', icon: 'chef-hat', title: 'Kitchen orders', any: ['pos.use'], words: 'kot cook dish' },
  { path: '/feedback', group: 'Hotel', icon: 'star-outline', title: 'Feedback & QR menu', any: ['reports.view', 'approvals.manage'], words: 'rating review qr' },
  { path: '/board', group: 'People', icon: 'account-group-outline', title: 'Who is in today', any: ['hrms.manage', 'reports.view', 'approvals.manage'], words: 'attendance present staff board' },
  { path: '/hr', group: 'People', icon: 'account-hard-hat-outline', title: 'Staff & attendance', any: ['hrms.manage'], words: 'register employee' },
  { path: '/hr/shifts', within: '/hr', group: 'People', icon: 'calendar-clock-outline', title: 'Shifts', any: ['hrms.manage'], words: 'rota roster' },
  { path: '/hr/payroll', within: '/hr', group: 'People', icon: 'cash-multiple', title: 'Payroll', any: ['hrms.manage'], words: 'salary wages pay' },
  { path: '/team', group: 'People', icon: 'account-key-outline', title: 'Logins & roles', any: ['org.manage'], words: 'invite code permission access team' },
  { path: '/night-audit', group: 'Money', icon: 'weather-night', title: 'Close the day', any: ['money.view'], words: 'night audit cash count' },
  { path: '/insights', group: 'Money', icon: 'chart-timeline-variant', title: 'Forecast, GST & budget', any: ['reports.view'], words: 'occupancy rate tax target' },
  { path: '/reports', group: 'Money', icon: 'chart-box-outline', title: 'Monthly reports', any: ['reports.view'], words: 'revenue food cost' },
  { path: '/cafe/sales', within: '/cafe', group: 'Money', icon: 'receipt', title: 'Cafe sales', any: ['money.view'], words: 'bills today' },
  { path: '/group', group: 'Money', icon: 'domain', title: 'All properties', any: ['reports.view'], many: true, words: 'compare hotels' },
  { path: '/stock', group: 'Stock', icon: 'package-variant-closed', title: 'Stock', any: ['inventory.view'], words: 'inventory item buy' },
  { path: '/stock/places', within: '/stock', group: 'Stock', icon: 'warehouse', title: 'Stock by place', any: ['inventory.view'], words: 'transfer store outlet' },
  { path: '/stock/pos', within: '/stock', group: 'Stock', icon: 'cart-outline', title: 'Purchase orders', any: ['inventory.view'], words: 'supplier vendor order' },
  { path: '/stock/packages', within: '/stock', group: 'Stock', icon: 'book-open-variant', title: 'Menus & recipes', any: ['inventory.view'], words: 'plate package food cost' },
  { path: '/stock/count', within: '/stock', group: 'Stock', icon: 'clipboard-check-outline', title: 'Stock count', any: ['inventory.manage'], words: 'physical count' },
  { path: '/stock/movers', within: '/stock', group: 'Stock', icon: 'chart-line', title: 'Fast & slow items', any: ['inventory.view'], words: 'movers dead stock' },
  { path: '/setup', group: 'Set up', icon: 'office-building-cog-outline', title: 'Set up property', any: ['org.manage'], words: 'outlet room type floor limit' },
  { path: '/settings', group: 'Set up', icon: 'party-popper', title: 'Halls, GST & UPI', any: ['org.manage'], words: 'space hall hold time' },
  { path: '/cafe/setup', within: '/cafe', group: 'Set up', icon: 'silverware-fork-knife', title: 'Cafe menu & tables', any: ['org.manage', 'inventory.manage'], words: 'dish price' },
  { path: '/io', group: 'Set up', icon: 'file-excel-outline', title: 'Excel in & out', any: ['org.manage', 'reports.view', 'hrms.manage', 'inventory.manage', 'crm.manage'], words: 'import export csv download' },
  { path: '/ai', group: 'Set up', icon: 'robot-outline', title: 'Claude & ChatGPT', any: ['ai.connect'], words: 'connector mcp' },
  { path: '/activity', group: 'Set up', icon: 'timeline-text-outline', title: 'Activity', any: ['approvals.manage', 'reports.view'], words: 'who did what log' },
  { path: '/help', group: 'Set up', icon: 'lifebuoy', title: 'Help & complaints', any: [], words: 'support problem contact idea' },
  { path: '/privacy', group: 'Set up', icon: 'shield-account-outline', title: 'Privacy & my data', any: [], words: 'delete account download consent' },
];
/** An Airbnb property has its own pages, and only those pages of the rest of the app that make sense for homes. */
const HOME_PAGES: Page[] = [
  { path: '/homes/vacancy', group: 'Daily work', icon: 'calendar-search', title: 'Free nights', any: [], words: 'vacancy available empty booking' },
  { path: '/homes/money', group: 'Money', icon: 'cash-multiple', title: 'Money by home', any: ['org.manage'], words: 'income cost profit earning spent' },
  { path: '/homes/edit', group: 'Set up', icon: 'home-plus-outline', title: 'Add a home', any: ['org.manage'], words: 'new property flat villa' },
  { path: '/homes/settings', group: 'Set up', icon: 'office-building-cog-outline', title: 'Business details', any: ['org.manage'], words: 'phone upi gstin' },
];
const HOMES_KEEP = ['/leads', '/approvals', '/tasks', '/logs', '/tickets', '/board', '/hr', '/hr/shifts', '/hr/payroll', '/team', '/group', '/stock', '/stock/places', '/stock/pos', '/stock/count', '/cafe/setup', '/activity', '/help', '/privacy'];
export const isHomes = (venueType?: string) => venueType === 'airbnb';
export const GROUPS = ['Daily work', 'Hotel', 'People', 'Money', 'Stock', 'Set up'] as const;

type Can = (p: Permission) => boolean;
interface Who { can: Can; venueType?: string; properties: number }
/** Pages this person can open at this property. */
const pagesAt = (venueType?: string) => (isHomes(venueType) ? [...HOME_PAGES, ...PAGES.filter((p) => HOMES_KEEP.includes(p.path)).map((p) => (p.path === '/cafe/setup' ? { ...p, title: 'Food menu', within: undefined } : p.path === '/tickets' ? { ...p, group: 'Daily work' as const } : p))] : PAGES);
export const pagesFor = ({ can, venueType, properties }: Who) =>
  pagesAt(venueType).filter((p) => (!p.any.length || p.any.some(can)) && (!p.hotel || venueType === 'hotel' || venueType === 'unified') && (!p.many || properties > 1));

/** The menu: pages that are not a tab and not already opened from another page this person has. */
export const menuFor = (who: Who, tabs: string[]) => {
  const mine = pagesFor(who);
  return mine.filter((p) => !tabs.includes(p.path) && !(p.within && mine.some((x) => x.path === p.within)));
};

/** The three tabs beside the + button: the pages each job opens most. Home is always first. */
const TABS: Record<Role, string[]> = {
  owner: ['/leads', '/calendar', '/stock', '/command'], manager: ['/leads', '/calendar', '/stock', '/command'], sales: ['/leads', '/calendar', '/enquiries', '/tasks'],
  front_desk: ['/rooms', '/calendar', '/housekeeping', '/cafe'], captain: ['/cafe', '/calendar', '/tasks', '/stock'], waiter: ['/cafe', '/calendar', '/tasks', '/enquiries'],
  kitchen: ['/cafe/kitchen', '/calendar', '/stock', '/tasks'], store: ['/stock', '/stock/pos', '/calendar', '/tasks'], housekeeping: ['/housekeeping', '/tickets', '/tasks', '/stock'],
  maintenance: ['/tickets', '/tasks', '/logs'], hr: ['/hr', '/calendar', '/board', '/tasks'], accounts: ['/reports', '/night-audit', '/stock', '/hr/payroll'], staff: ['/cafe', '/calendar', '/tasks', '/enquiries'], caretaker: ['/tasks', '/logs'],
};
const HOME_TABS = ['/homes/vacancy', '/leads', '/homes/money'];
export function tabsFor(role: Role | null, who: Who): Page[] {
  const mine = pagesFor(who);
  const want = [...(isHomes(who.venueType) ? HOME_TABS : []), ...(role ? TABS[role] : []), '/command', '/calendar', '/tasks', '/logs', '/privacy'];
  return [...new Set(want)].flatMap((p) => mine.filter((x) => x.path === p)).slice(0, 3);
}
/** Short words that fit under a tab. */
export const TAB_WORD: Record<string, string> = { '/homes/vacancy': 'Free nights', '/homes/money': 'Money', '/cafe': 'Cafe', '/cafe/kitchen': 'Kitchen', '/housekeeping': 'Cleaning', '/hr': 'Staff', '/board': 'Today', '/reports': 'Reports', '/night-audit': 'Day close', '/hr/payroll': 'Payroll', '/stock/pos': 'Orders', '/command': 'Command', '/logs': 'Registers', '/privacy': 'Privacy' };

export interface Quick { icon: IconName; label: string; path: string; need: Permission }
const Q: Record<string, Quick> = {
  lead: { icon: 'account-plus-outline', label: 'New lead', path: '/lead/new', need: 'crm.manage' },
  booking: { icon: 'calendar-plus', label: 'New booking', path: '/booking/new', need: 'crm.manage' },
  enquiry: { icon: 'phone-plus-outline', label: 'Log a call', path: '/enquiries?add=1', need: 'enquiry.log' },
  room: { icon: 'bed-outline', label: 'Reserve room', path: '/rooms?add=1', need: 'rooms.manage' },
  order: { icon: 'coffee-outline', label: 'Cafe order', path: '/cafe', need: 'pos.use' },
  stockIn: { icon: 'truck-delivery-outline', label: 'Stock in', path: '/stock/move?type=purchase', need: 'inventory.manage' },
  issue: { icon: 'silverware-fork-knife', label: 'Give to kitchen', path: '/stock/move?type=issue', need: 'inventory.manage' },
  waste: { icon: 'delete-variant', label: 'Wastage', path: '/stock/move?type=wastage', need: 'inventory.manage' },
  repair: { icon: 'wrench-outline', label: 'Report repair', path: '/tickets?add=1', need: 'maintenance.use' },
  staff: { icon: 'account-hard-hat-outline', label: 'Add staff', path: '/hr/staff?add=1', need: 'hrms.manage' },
  shift: { icon: 'calendar-clock-outline', label: 'Plan shift', path: '/hr/shifts', need: 'hrms.manage' },
  register: { icon: 'notebook-edit-outline', label: 'Register entry', path: '/logs', need: 'self.service' },
  stay: { icon: 'calendar-plus', label: 'New booking', path: '/homes/book', need: 'org.manage' },
  cost: { icon: 'cash-minus', label: 'Money spent', path: '/homes/cost', need: 'self.service' },
  attendance: { icon: 'login-variant', label: 'Attendance', path: '/checkin', need: 'self.service' },
};
const QUICK: Record<Role, (keyof typeof Q)[]> = {
  owner: ['lead', 'booking', 'enquiry'], manager: ['lead', 'booking', 'enquiry'], sales: ['lead', 'booking', 'enquiry'], front_desk: ['room', 'enquiry', 'repair'], captain: ['order', 'enquiry', 'repair'],
  waiter: ['order', 'enquiry', 'repair'], kitchen: ['issue', 'waste', 'stockIn'], store: ['stockIn', 'issue', 'waste'], housekeeping: ['repair', 'register', 'attendance'], maintenance: ['repair', 'register', 'attendance'],
  hr: ['staff', 'shift', 'register'], accounts: ['register', 'staff', 'attendance'], staff: ['order', 'enquiry', 'repair'],
  caretaker: ['register', 'attendance'],
};
/** The + button opens three things, chosen by job. */
export const quickFor = (role: Role | null, can: Can, venueType?: string): Quick[] => {
  const order = [...(isHomes(venueType) ? ['stay', 'lead', 'cost'] : []), ...(role ? QUICK[role] : []), 'order', 'room', 'repair', 'register', 'attendance'];
  return [...new Set(order)].map((k) => Q[k]!).filter((q) => can(q.need)).slice(0, 3);
};
