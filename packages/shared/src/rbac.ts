/**
 * Job roles. The first five existed in Phase 1–2 and keep their meaning; the rest are
 * Phase 3 job roles. An owner can also override any member's permissions and limit them
 * to some outlets (see `members.perms_json` / `outlets_json`).
 */
export const ROLES = [
  'owner',
  'sales',
  'kitchen',
  'hr',
  'staff',
  'manager',
  'front_desk',
  'captain',
  'waiter',
  'store',
  'housekeeping',
  'maintenance',
  'accounts',
  /** Looks after some of the homes of an Airbnb property (see homes.ts). Not offered anywhere else. */
  'caretaker',
] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'org.manage', // property settings, setup, team
  'money.view', // revenue, payments, totals
  'crm.manage', // banquet leads, bookings, quotes, payments
  'events.view', // calendar + BEO (read)
  'guests.manage', // event guest lists + check-in
  'inventory.manage', // items, moves, transfers, recipes, vendors, POs
  'inventory.view',
  'hrms.manage', // staff, shifts, attendance, payroll, tasks
  'self.service', // own check-in, shifts, tasks, leave
  'pos.use', // restaurant/cafe tables and orders
  'rooms.manage', // front desk: reservations, check-in/out, guest bill
  'reports.view', // owner analytics, forecasts, command centre
  'enquiry.log', // log calls, walk-ins and messages
  'enquiry.manage', // see everyone's enquiries and the numbers
  'approvals.manage', // approve join requests, discounts, expenses, leave, advances
  'housekeeping.use', // room status board
  'maintenance.use', // raise and fix tickets
  'ai.connect', // connect Claude / ChatGPT to this property
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MATRIX: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  manager: PERMISSIONS.filter((p) => p !== 'ai.connect'),
  sales: ['money.view', 'crm.manage', 'events.view', 'guests.manage', 'inventory.view', 'self.service', 'pos.use', 'rooms.manage', 'enquiry.log', 'maintenance.use'],
  front_desk: ['money.view', 'events.view', 'guests.manage', 'self.service', 'pos.use', 'rooms.manage', 'enquiry.log', 'housekeeping.use', 'maintenance.use'],
  captain: ['money.view', 'events.view', 'guests.manage', 'inventory.view', 'self.service', 'pos.use', 'enquiry.log', 'maintenance.use'],
  waiter: ['events.view', 'self.service', 'pos.use', 'enquiry.log', 'maintenance.use'],
  kitchen: ['events.view', 'inventory.manage', 'inventory.view', 'self.service', 'pos.use', 'maintenance.use'],
  store: ['events.view', 'inventory.manage', 'inventory.view', 'self.service', 'maintenance.use'],
  housekeeping: ['self.service', 'housekeeping.use', 'maintenance.use', 'inventory.view'],
  maintenance: ['self.service', 'maintenance.use'],
  hr: ['events.view', 'hrms.manage', 'guests.manage', 'self.service', 'maintenance.use'],
  accounts: ['money.view', 'reports.view', 'inventory.view', 'hrms.manage', 'self.service', 'events.view'],
  staff: ['events.view', 'guests.manage', 'self.service', 'pos.use', 'enquiry.log', 'maintenance.use'],
  // The homes are checked one by one: a caretaker only reaches the homes given to them.
  caretaker: ['self.service'],
};

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role].includes(permission);
}

export function permissionsOf(role: Role): readonly Permission[] {
  return MATRIX[role];
}

/** The member's effective permissions: the owner's custom list if set, else the role's defaults. Owners always get everything. */
export function effectivePermissions(role: Role, custom?: readonly string[] | null): Permission[] {
  if (role === 'owner') return [...PERMISSIONS];
  if (!custom) return [...MATRIX[role]];
  return PERMISSIONS.filter((p) => custom.includes(p) && p !== 'ai.connect');
}

/** Who may give which role: only an owner can make owners or managers. */
export function canAssignRole(assigner: Role, target: Role): boolean {
  if (assigner === 'owner') return true;
  if (assigner === 'manager') return target !== 'owner' && target !== 'manager';
  return false;
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  manager: 'General manager',
  sales: 'Banquet sales',
  front_desk: 'Front desk',
  captain: 'Restaurant / cafe captain',
  waiter: 'Waiter',
  kitchen: 'Chef / kitchen',
  store: 'Store keeper',
  housekeeping: 'Housekeeping',
  maintenance: 'Maintenance',
  hr: 'HR / floor captain',
  accounts: 'Accounts',
  staff: 'Staff',
  caretaker: 'Caretaker (Airbnb)',
};

export const PERMISSION_LABEL: Record<Permission, string> = {
  'org.manage': 'Property settings, setup and team',
  'money.view': 'See money (revenue, bills, payments)',
  'crm.manage': 'Banquet leads, bookings and payments',
  'events.view': 'See events and kitchen sheets',
  'guests.manage': 'Event guest lists and door check-in',
  'inventory.manage': 'Manage stock, transfers, suppliers',
  'inventory.view': 'See stock',
  'hrms.manage': 'Staff, shifts, attendance, payroll',
  'self.service': 'Own check-in, shifts, tasks, leave',
  'pos.use': 'Take restaurant / cafe orders',
  'rooms.manage': 'Front desk: rooms, check-in/out, guest bill',
  'reports.view': 'Reports, forecasts, command centre',
  'enquiry.log': 'Log calls and enquiries',
  'enquiry.manage': "See everyone's enquiries and numbers",
  'approvals.manage': 'Approve join requests, discounts, expenses',
  'housekeeping.use': 'Housekeeping room board',
  'maintenance.use': 'Raise and fix maintenance tickets',
  'ai.connect': 'Connect Claude / ChatGPT',
};
