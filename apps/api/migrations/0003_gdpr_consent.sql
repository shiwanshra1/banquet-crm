-- GDPR / DPDP Explicit User Consent Audit Log
CREATE TABLE IF NOT EXISTS privacy_consents (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  subject_email TEXT NOT NULL,
  essential_operational INTEGER NOT NULL DEFAULT 1,
  biometric_nfc_attendance INTEGER NOT NULL DEFAULT 0,
  guest_retention_triggers INTEGER NOT NULL DEFAULT 0,
  analytics_ml_telemetry INTEGER NOT NULL DEFAULT 0,
  policy_version TEXT NOT NULL,
  accepted_at TEXT NOT NULL
);
