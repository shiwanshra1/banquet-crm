import { describe, expect, it } from 'vitest';
import { can, effectivePermissions, PERMISSION_LABEL, PERMISSIONS, permissionsOf, ROLE_LABEL, roleAt, ROLES, rolesFor } from '../src';

describe('what each job can see', () => {
  it('every job and every permission has a name people can read', () => {
    for (const r of ROLES) expect(ROLE_LABEL[r]?.length, r).toBeGreaterThan(1);
    for (const p of PERMISSIONS) expect(PERMISSION_LABEL[p]?.length, p).toBeGreaterThan(1);
  });
  it('only the owner can connect an AI, even with a custom list', () => {
    expect(ROLES.filter((r) => can(r, 'ai.connect'))).toEqual(['owner']);
    for (const r of ROLES.filter((x) => x !== 'owner')) expect(effectivePermissions(r, ['ai.connect', 'events.view'])).toEqual(['events.view']);
  });
  it('people who do the daily work do not see money', () => {
    for (const r of ['kitchen', 'store', 'housekeeping', 'maintenance', 'waiter', 'staff', 'caretaker'] as const) expect(permissionsOf(r), r).not.toContain('money.view');
  });
  it('everyone can check in and see their own shifts', () => {
    for (const r of ROLES) expect(can(r, 'self.service'), r).toBe(true);
  });
  it('a custom list never takes anything from the owner', () => {
    expect(effectivePermissions('owner', [])).toEqual([...PERMISSIONS]);
  });
});

describe('jobs at each kind of property', () => {
  it('caretakers belong to Airbnb homes only', () => {
    expect(rolesFor('airbnb')).toEqual(['owner', 'manager', 'caretaker']);
    expect(rolesFor('hotel')).not.toContain('caretaker');
  });
  it('a job the property does not have becomes the one with the least access', () => {
    expect(roleAt('airbnb', 'kitchen')).toBe('caretaker');
    expect(roleAt('hotel', 'caretaker')).toBe('staff');
    expect(roleAt(undefined, 'sales')).toBe('sales');
  });
});
