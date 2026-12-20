export const ROLES = ['owner', 'sales', 'kitchen', 'hr', 'staff'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'org.manage', // property settings, team, invites
  'money.view', // revenue, payments, totals
  'crm.manage', // leads, bookings, quotes, payments
  'events.view', // calendar + BEO (read)
  'guests.manage', // event guest lists + check-in
  'inventory.manage', // items, moves, recipes, vendors, POs
  'inventory.view',
  'hrms.manage', // staff, shifts, attendance, payroll, tasks
  'self.service', // own check-in, shifts and tasks
  'pos.use', // cafe tables and orders
  'rooms.manage', // hotel rooms and stays
  'reports.view', // owner analytics and forecasts
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MATRIX: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  sales: ['money.view', 'crm.manage', 'events.view', 'guests.manage', 'inventory.view', 'self.service', 'pos.use', 'rooms.manage'],
  kitchen: ['events.view', 'inventory.manage', 'inventory.view', 'self.service', 'pos.use'],
  hr: ['events.view', 'hrms.manage', 'guests.manage', 'self.service'],
  staff: ['events.view', 'guests.manage', 'self.service', 'pos.use'],
};

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role].includes(permission);
}

export function permissionsOf(role: Role): readonly Permission[] {
  return MATRIX[role];
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner / GM',
  sales: 'Sales & front desk',
  kitchen: 'Kitchen & store',
  hr: 'HR & floor captain',
  staff: 'Staff',
};
