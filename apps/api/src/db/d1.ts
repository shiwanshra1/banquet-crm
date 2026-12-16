import type { Commodity, ConsentRecord, KnowledgeArticle, ShiftAssignment } from "@atithiflow/shared";

export async function loadD1Commodities(db: D1Database, orgId: string): Promise<Commodity[]> {
  const result = await db
    .prepare(
      `SELECT id, sku, name, category, unit, physical_stock, reserved_for_events, reorder_threshold, unit_cost_inr, shelf_life_days
       FROM commodities WHERE org_id = ?`,
    )
    .bind(orgId)
    .all<{
      id: string;
      sku: string;
      name: string;
      category: Commodity["category"];
      unit: Commodity["unit"];
      physical_stock: number;
      reserved_for_events: number;
      reorder_threshold: number;
      unit_cost_inr: number;
      shelf_life_days: number;
    }>();

  return (result.results ?? []).map((row) => ({
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    unit: row.unit,
    physicalStock: row.physical_stock,
    reservedForEvents: row.reserved_for_events,
    reorderThreshold: row.reorder_threshold,
    unitCostInr: row.unit_cost_inr,
    shelfLifeDays: row.shelf_life_days,
    dailyHistory7d: [10, 12, 11, 14, 15, 18, 16],
  }));
}

export async function recordShiftPunchD1(db: D1Database, orgId: string, shift: ShiftAssignment): Promise<void> {
  await db
    .prepare(
      `INSERT INTO shift_logs (id, org_id, staff_id, booking_id, shift_date, shift_slot, punch_method, punch_in_at, overtime_hours, tips_share_inr)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      shift.id,
      orgId,
      shift.staffId,
      shift.bookingId ?? null,
      shift.date,
      shift.shift,
      shift.punchMethod ?? "nfc_tap",
      shift.punchInAt ?? new Date().toISOString(),
      shift.overtimeHours,
      shift.tipsShareInr,
    )
    .run();
}

export async function loadD1KnowledgeArticles(db: D1Database, orgId: string): Promise<KnowledgeArticle[]> {
  const result = await db
    .prepare(`SELECT id, title, category, summary, content, updated_at FROM kb_articles WHERE org_id = ?`)
    .bind(orgId)
    .all<{
      id: string;
      title: string;
      category: KnowledgeArticle["category"];
      summary: string;
      content: string;
      updated_at: string;
    }>();

  return (result.results ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    category: row.category,
    summary: row.summary,
    content: row.content,
    updatedAt: row.updated_at,
  }));
}

export async function recordConsentD1(db: D1Database, orgId: string, consent: ConsentRecord): Promise<void> {
  await db
    .prepare(
      `INSERT INTO privacy_consents (id, org_id, subject_email, essential_operational, biometric_nfc_attendance, guest_retention_triggers, analytics_ml_telemetry, policy_version, accepted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      consent.id,
      orgId,
      consent.subjectEmail,
      consent.essentialOperational ? 1 : 0,
      consent.biometricOrNfcAttendance ? 1 : 0,
      consent.guestRetentionTriggers ? 1 : 0,
      consent.analyticsAndMlTelemetry ? 1 : 0,
      consent.policyVersion,
      consent.acceptedAt,
    )
    .run();
}
