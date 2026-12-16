import { z } from "zod";
import type { UserRole } from "./crm.ts";

export const StaffRoleSchema = z.enum([
  "captain",
  "server",
  "chef",
  "kitchen_prep",
  "housekeeping",
  "valet",
  "sales",
  "manager",
]);
export type StaffRole = z.infer<typeof StaffRoleSchema>;

export const PunchMethodSchema = z.enum(["nfc_tap", "biometric_webauthn", "qr_kiosk", "pin"]);
export type PunchMethod = z.infer<typeof PunchMethodSchema>;

export const StaffMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: StaffRoleSchema,
  portalRole: z.enum(["owner", "sales", "kitchen", "hr", "staff"]).default("staff"),
  employmentType: z.enum(["permanent", "event_gig"]),
  phone: z.string(),
  nfcBadgeUid: z.string().optional(),
  webauthnCredentialId: z.string().optional(),
  shiftRateInr: z.number().nonnegative(),
  overtimeHourlyInr: z.number().nonnegative(),
  rating: z.number().min(1).max(5),
  onDutyToday: z.boolean(),
});
export type StaffMember = z.infer<typeof StaffMemberSchema>;

export const ShiftAssignmentSchema = z.object({
  id: z.string(),
  staffId: z.string(),
  bookingId: z.string().optional(),
  date: z.string(),
  shift: z.enum(["morning", "evening", "full_day"]),
  startTime: z.string().default("09:00"),
  endTime: z.string().default("18:00"),
  area: z.string(),
  checkedIn: z.boolean(),
  punchMethod: PunchMethodSchema.optional(),
  punchInAt: z.string().optional(),
  punchOutAt: z.string().optional(),
  hoursWorked: z.number().nonnegative(),
  overtimeHours: z.number().nonnegative(),
  tipsShareInr: z.number().nonnegative(),
});
export type ShiftAssignment = z.infer<typeof ShiftAssignmentSchema>;

export const StaffCommandSchema = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  priority: z.enum(["urgent", "normal"]),
  targetArea: z.string(),
  assignedStaffId: z.string().optional(),
  bookingId: z.string().optional(),
  status: z.enum(["pending", "acknowledged", "done"]),
  issuedBy: z.string(),
  issuedAt: z.string(),
});
export type StaffCommand = z.infer<typeof StaffCommandSchema>;

export type PortalPermission =
  | "view_financials"
  | "manage_crm"
  | "manage_inventory"
  | "manage_hrms"
  | "view_beo"
  | "staff_self_service";

export const RBAC_MATRIX: Record<UserRole, ReadonlyArray<PortalPermission>> = {
  owner: ["view_financials", "manage_crm", "manage_inventory", "manage_hrms", "view_beo", "staff_self_service"],
  sales: ["manage_crm", "view_beo", "staff_self_service"],
  kitchen: ["manage_inventory", "view_beo", "staff_self_service"],
  hr: ["manage_hrms", "view_beo", "staff_self_service"],
  staff: ["staff_self_service"],
};

export function hasPermission(role: UserRole, permission: PortalPermission): boolean {
  return RBAC_MATRIX[role].includes(permission);
}
