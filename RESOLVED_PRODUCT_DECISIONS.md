# SureStep — Reconciled Marketplace Policy Decisions (CG-01 Baseline)

**Status**: Reconciled & Approved (supersedes earlier open questions in `UNRESOLVED_PRODUCT_DECISIONS.md`)  
**Scope**: Incorporates the 9 signed-off policy revisions from CG-00 and the architecture corrections implemented in **CG-01 — Marketplace Backend Implementation**.

---

## 1. Direct Care Request Expiration Policy
- **Decision**: `PENDING` direct `care_requests` expire after **7 days (168 hours)**; `ACCEPTED` / `CAREGIVER_INTERESTED` requests never auto-expire (`WHERE status = 'PENDING'`).
- **Rollout Note**: Direct care request endpoints remain backwards-compatible during CG-01 rollout; linkage columns and post-acceptance bridging complete in CG-02.

## 2. Caregiver Multi-Circle Participation & Isolation (Deferred to CG-02/CG-03)
- **Decision**: Caregivers may eventually join multiple isolated Care Circles, whereas `FAMILY` and `PATIENT` membership limits remain unchanged initially (1 active Circle).
- **CG-01 Boundary**: Migration `032` and CG-01 APIs **do not** modify Care Circle ownership or membership limits (`409 ALREADY_IN_ACTIVE_CIRCLE` remains untouched until CG-02/CG-03).

## 3. Caregiver-Owned Client Circles (`EXISTING_CLIENT`, Deferred to CG-02/CG-03)
- **Decision**: Supported for Grow / BYO-Client onboarding with restricted ownership, mandatory patient consent, safe ownership transfer, and relationship termination controls.

## 4. Assisted Patient Recruitment Visibility (`can_find_caregivers = FALSE`)
- **Decision**: Assisted patients receive a **simplified read-only recruitment status** via `GET /api/v1/marketplace/requirements/my` (`mode: 'ASSISTED_READ_ONLY'`, `hasActiveSearch`, `openRequirementsCount`, `pausedRequirementsCount`, `statusLabel`) with zero requirement details, applicant PII, or management actions. All mutations and detail endpoints return `403 DISCOVERY_MANAGED_BY_FAMILY`.

## 5. Contact-Sharing Consent Gate & Zero Record Access From Recruitment
- **Decision**: Phone numbers are disclosed only after mutual interest AND explicit contact-sharing consent. Recruitment confirmation never grants patient care record access (`care_circle_members`, `caregiver_relationships`, and per-patient `patient_assignments` remain the exclusive access gate).

## 6. Explicit Publishing Consent, Draft Backfill & Non-Fabrication (Implemented in CG-01)
- **Decision**:
  - `caregiver_profiles.directory_visible_consent` defaults to `FALSE`; legacy `is_discoverable = TRUE` is never treated as publishing consent.
  - `care_requirements.public_visibility_consent` defaults to `FALSE`; draft requirements start as `status = 'DRAFT'` without mandatory publishing fields.
  - Migration `032` backfills existing caregiver information into private draft `caregiver_services` (`is_published = FALSE`) **without** fabricating missing titles, prices, summaries, or availability slots.
  - `caregiver_profiles.transportation_mode` remains optional (`NULL` = unspecified, distinct from `'NONE'`).
  - `caregiver_profiles.availability_status` defaults to `NULL` and caregivers are never automatically marked available or preselected for availability slots.

## 7. Rate-Unit Integrity & Availability Non-Booking Semantics (Implemented in CG-01)
- **Decision**:
  - `HOURLY` and `DAILY` rates are strictly separated in search filters and sorting (never compared as equivalent numeric quantities).
  - Weekly availability slots declare `scheduleTimezone` (default `'Asia/Kolkata'`) and overnight midnight-wrap behavior (`spansMidnight`), reject invalid date/time ranges and overlapping intervals, and explicitly carry `isBookingSchedule: false`.

## 8. Historical Clinical & Payment Data Preservation
- **Decision**: Historical `care_assessments`, `care_plans`, `cognitive_assessments`, `subscriptions`, and `caregiver_payments` rows remain intact in PostgreSQL while obsolete clinical (`410`) and payment (`503`) endpoints remain disabled.
