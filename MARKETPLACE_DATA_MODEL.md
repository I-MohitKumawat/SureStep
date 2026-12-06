# SureStep CG-01 — Marketplace Data Model (PostgreSQL)

**Branch Scope**: `new-feature` (`surestep-backend/db/`)  
**Target Current Migration**: `032_marketplace_foundation.sql` (Implemented in CG-01; defers `care_applications` & Care Circle linkage columns to CG-02/CG-03)  
**Policy Constraints**: Preserve existing `users`, `caregiver_profiles`, `care_circles`, `caregiver_relationships`, `patient_assignments`, `circle_permissions`, and historical `care_requests` data; no `payments` / `subscriptions` / `instant booking` / `agency` schemas.

---

## 1. Design Principles & Reuse Evaluation

1. **Reuse Existing Care Delivery & Circle Core**:
   - Keep `care_circles`, `care_circle_members`, `circle_permissions`, `patient_circle_associations`, `circle_invitations`, `circle_join_requests`, `caregiver_relationships`, and `patient_assignments` (`018`, `026`, `031`) as the **exclusive** runtime authority for client onboarding and patient care access.
   - Keep `notification_logs` (`008`, `022`) and `notification_settings` (`009`) for marketplace alerts (with `alert_id` nullable for non-safety notifications).
2. **Separate Practitioner Identity from Commercial/Service Offerings**:
   - `caregiver_profiles` remains the **1:1 professional identity** record (`user_id` PK) tied to an individual `CAREGIVER` account.
   - **`caregiver_services`** (`1:N`) represents distinct service listings a caregiver chooses to publish, priced and scoped independently.
3. **Introduce Explicit Demand & Recruitment Entities**:
   - **`care_requirements`** (`1:N` per `(patient_id, circle_id)`): Non-identifying care opportunities posted by eligible patients or authorized family members.
   - **`care_applications`** (`1:N` per requirement): Caregiver applications targeting `care_requirements` with optional reference to one of their `caregiver_services`.
   - **`saved_opportunities`** (`N:M` caregiver ↔ requirement): Bookmarked opportunities.
   - **`caregiver_availability_slots`** (`1:N` per caregiver): Structured weekly/recurring shift windows & capacity posture (no instant calendar locking/booking).
4. **Separate Recruitment Selection from Care Circle Onboarding**:
   - Both `care_requests` (inbound) and `care_applications` (outbound) conclude recruitment with an explicit mutual-confirmation state (`CONFIRMED_FOR_ONBOARDING`) that holds a **`circle_invitation_id`** / **`circle_id`** reference — never mutating `caregiver_relationships` directly without Circle join approval or explicit owner confirmation.

---

## 2. Modifications to Existing PostgreSQL Tables

### 2.1 `caregiver_profiles` (`db/migrations/001`, `014`)
Current columns include `rating`, `rating_count`, `is_verified`, `verification_method`, `verification_date`, `verification_status`, `verification_notes`, alongside `hourly_rate`, `daily_rate`, `availability_types`.

**CG-01 Implemented Schema**:
- **ADD** `transportation_mode VARCHAR(30) NULL` with `CHECK (transportation_mode IS NULL OR transportation_mode IN ('OWN_VEHICLE','PUBLIC_TRANSPORT','NONE'))` (remains optional; `NULL` = unspecified, distinct from `'NONE'`).
- **ADD** `directory_visible_consent BOOLEAN NOT NULL DEFAULT FALSE`, `directory_consent_at TIMESTAMPTZ NULL`, `headline VARCHAR(140) NULL`, `availability_status VARCHAR(20) NULL` (`CHECK (availability_status IS NULL OR availability_status IN ('AVAILABLE','LIMITED','PAUSED'))` — defaults to `NULL`, never auto-marked `'AVAILABLE'`), `schedule_timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata'`, and `publication_review_status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE'`.
- **DEPRECATE / RETENTION PLAN** *(non-destructive in CG-01)*:
  - Retain `hourly_rate`, `daily_rate`, `availability_types` temporarily on `caregiver_profiles` during backfill into `caregiver_services` so zero existing client/mobile reads fail during phased rollout.
  - Retain `rating`, `rating_count`, `is_verified`, `verification_status`, `verification_notes` in schema only (`NOT` returned in public discovery queries). Add `qualification_verification_mode` note at API level: V1 `qualifications` JSONB stays strictly `SELF_REPORTED`.
  - Do **NOT** add columns for `patients_handled`, `emergency_response`, or `can_assist_nearby` (recommended removed per `MARKETPLACE_REQUIREMENTS.md` §4).

### 2.2 `care_requests` (`db/migrations/015`, `021`)
Current schema lacks `circle_id`, `service_id`, `resulting_relationship_id` (dropped in `021`), and restricts `status` to `('PENDING','ACCEPTED','DECLINED','WITHDRAWN','EXPIRED')`. Also `idx_unique_pending_care_request` prevents duplicate `PENDING` requests on `(patient_id, caregiver_id)`.

**Proposed Changes**:
- **ADD** `circle_id UUID NULL REFERENCES care_circles(id) ON DELETE SET NULL` — captures Circle context when requested by an assisted patient's Family Member (NULL for `SELF` independent patients prior to Circle creation).
- **ADD** `service_id UUID NULL REFERENCES caregiver_services(id) ON DELETE SET NULL` — links the direct request to the specific service offering selected on the Caregiver Profile screen.
- **ADD** `requester_contact_consent BOOLEAN NOT NULL DEFAULT FALSE` and `caregiver_contact_consent BOOLEAN NOT NULL DEFAULT FALSE` — explicit opt-in consent required before phone number disclosure post mutual interest (`CAREGIVER_INTERESTED`).
- **ADD** `circle_invitation_id UUID NULL REFERENCES circle_invitations(id) ON DELETE SET NULL` and `resulting_relationship_id UUID NULL REFERENCES caregiver_relationships(id) ON DELETE SET NULL` — bridges post-acceptance confirmation into Care Circle onboarding.
- **ALTER DEFAULT & EXPIRY** `expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '7 days')` on `PENDING` requests (`WHERE status = 'PENDING'` only; never expire `ACCEPTED`, `CAREGIVER_INTERESTED`, or `LINKED`).
- **ALTER CHECK** `chk_care_request_status` to:
  `('PENDING', 'CAREGIVER_INTERESTED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED', 'LINKED', 'CANCELLED')`
  *(Retains `'ACCEPTED'` temporarily for backwards-compatible existing rows/clients; new flow transitions `PENDING -> CAREGIVER_INTERESTED -> LINKED` upon Circle onboarding.)*
- **FIX** `days_of_week` constraint: enforce `days_of_week <@ ARRAY[0,1,2,3,4,5,6]::INT[]` (fixed in CG-00 validation `0..6`; SQL check added in `032`).
- **ADD Partial Unique Index** fixing capacity double-counting & active duplicate guard:
  `idx_uq_active_care_request ON care_requests (patient_id, caregiver_id) WHERE status IN ('PENDING', 'CAREGIVER_INTERESTED', 'ACCEPTED')` (drop old `idx_unique_pending_care_request` so accepted/unlinked requests also block duplicate asks).

### 2.3 `care_circles` & `caregiver_relationships` (`db/migrations/018`)
- **`care_circles` ADD**:
  - `origin_type VARCHAR(30) NOT NULL DEFAULT 'FAMILY_CIRCLE'` with `CHECK (origin_type IN ('FAMILY_CIRCLE','PATIENT_CIRCLE','MARKETPLACE','EXISTING_CLIENT'))`.
  - Allow Caregiver-owned Circles to coexist cleanly for Existing Clients: notice `idx_uq_active_caregiver_circle_rel` in `caregiver_relationships` is already scoped `(circle_id, caregiver_id)`.
  - **CRITICAL Index Review on `care_circles`**: Currently `idx_uq_active_care_circle_owner ON care_circles (owner_id) WHERE terminated_at IS NULL` prevents a Caregiver from owning **two** `EXISTING_CLIENT` Circles simultaneously! For Workflow C (Grow), either:
    - Keep `idx_uq_active_care_circle_owner` scoped for `FAMILY`/`PATIENT` owners (`WHERE terminated_at IS NULL AND origin_type <> 'EXISTING_CLIENT'`) or enforce single-owner per family while permitting a `CAREGIVER` to establish multiple isolated client Circles (tracked in `MARKETPLACE_MIGRATION_PLAN.md`), **OR** require Patient/Family to own each client's Circle after initial invite acceptance.
- **`caregiver_relationships` ADD**:
  - `source_type VARCHAR(30) NOT NULL DEFAULT 'DIRECT_INVITE'` with `CHECK (source_type IN ('DIRECT_REQUEST','OPPORTUNITY_APPLICATION','DIRECT_INVITE','BYO_CLIENT'))`.
  - `care_request_id UUID NULL REFERENCES care_requests(id) ON DELETE SET NULL`.
  - `care_application_id UUID NULL REFERENCES care_applications(id) ON DELETE SET NULL`.
  - `activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` (and fix `relationships.service.ts:22` currently crashing on missing `start_date`).

---

## 3. Proposed New Tables & Columns

### 3.1 `caregiver_services` (Public Service Listings)
Decouples services from `caregiver_profiles`.

| Column | Type | Null / Default | Constraint / Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Primary Key |
| `caregiver_id` | `UUID` | `NOT NULL` | `FK -> users(id) ON DELETE CASCADE` (app enforces `role='CAREGIVER'`) |
| `title` | `VARCHAR(120)` | `NOT NULL` | `CHECK (char_length(trim(title)) BETWEEN 4 AND 120)` |
| `service_role` | `VARCHAR(50)` | `NOT NULL` | e.g., `DEMENTIA_SPECIALIST`, `GERIATRIC_CAREGIVER`, `NURSE_CLINICAL`, `COMPANION`, etc. |
| `summary` | `VARCHAR(600)` | `NOT NULL` | Scoped description of what this service covers (no phone/email/off-platform links) |
| `capabilities` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Validated subset of `CANONICAL_CAPABILITIES` (`0`..`10`) |
| `specializations` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Dementia/condition support tags (`alzheimers`, `mci`, etc.) |
| `schedule_types` | `TEXT[]` | `NOT NULL DEFAULT '{RECURRING}'` | Validated subset of `RECURRING | DATE_RANGE | ONE_TIME | FLEXIBLE` |
| `supported_shifts` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Validated subset of `CANONICAL_SHIFTS` |
| `rate_type` | `VARCHAR(10)` | `NOT NULL` | `CHECK (rate_type IN ('HOURLY','DAILY'))` |
| `rate_amount_inr` | `NUMERIC(10,2)` | `NOT NULL` | `CHECK (rate_amount_inr > 0 AND rate_amount_inr <= 100000)` |
| `secondary_rate_type` | `VARCHAR(10)` | `NULL` | `CHECK (secondary_rate_type IS NULL OR (secondary_rate_type IN ('HOURLY','DAILY') AND secondary_rate_type <> rate_type))` |
| `secondary_rate_amount_inr` | `NUMERIC(10,2)` | `NULL` | `CHECK (secondary_rate_amount_inr IS NULL OR (secondary_rate_amount_inr > 0 AND secondary_rate_amount_inr <= 100000))` |
| `service_city` | `VARCHAR(100)` | `NOT NULL` | Normalized searchable city (defaults from `caregiver_profiles.service_city`) |
| `service_radius_km` | `INTEGER` | `NOT NULL DEFAULT 10` | `CHECK (service_radius_km BETWEEN 1 AND 200)` |
| `is_published` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Requires `caregiver_profiles.directory_visible_consent = TRUE` to surface |
| `archived_at` | `TIMESTAMPTZ` | `NULL` | Soft-archive preserving FK integrity with historical `care_requests` & `care_applications` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes**:
- `idx_cg_services_caregiver_active` ON `(caregiver_id) WHERE archived_at IS NULL`
- `idx_cg_services_public_search` ON `(service_role, rate_type, rate_amount_inr) WHERE is_published = TRUE AND archived_at IS NULL`
- `idx_cg_services_caps_gin` USING `GIN (capabilities)`
- `idx_cg_services_shifts_gin` USING `GIN (supported_shifts)`
- `idx_cg_services_city_lower` ON `(LOWER(service_city)) WHERE is_published = TRUE AND archived_at IS NULL`

---

### 3.2 `caregiver_availability_slots` (Structured Recurring Availability — Non-Booking)
Replaces coarse string-only availability with structured weekly shift blocks so search filters and profile cards reflect real schedule fit without building an instant-booking calendar.

| Column | Type | Null / Default | Constraint / Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Primary Key |
| `caregiver_id` | `UUID` | `NOT NULL` | `FK -> users(id) ON DELETE CASCADE` |
| `day_of_week` | `SMALLINT` | `NOT NULL` | `CHECK (day_of_week BETWEEN 0 AND 6)` (`0 = Sun .. 6 = Sat`) |
| `shift_code` | `VARCHAR(30)` | `NOT NULL` | Canonical shift ID (`DAY_SHIFT`, `NIGHT_SHIFT`, `MORNING`, etc.) |
| `start_time_local` | `TIME` | `NULL` | Optional display window |
| `end_time_local` | `TIME` | `NULL` | Optional display window |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Constraints & Indexes**:
- `uq_cg_avail_day_shift` `UNIQUE (caregiver_id, day_of_week, shift_code)`
- `idx_cg_avail_lookup` ON `(day_of_week, shift_code, caregiver_id) WHERE is_active = TRUE`

---

### 3.3 `care_requirements` (Published Care Opportunities — Non-Identifying)
Owned by the Care Circle / Patient demand side; strictly forbids PII/PHI columns.

| Column | Type | Null / Default | Constraint / Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Primary Key |
| `patient_id` | `UUID` | `NOT NULL` | `FK -> users(id) ON DELETE CASCADE` (**NEVER exposed in public reads**) |
| `circle_id` | `UUID` | `NULL` | `FK -> care_circles(id) ON DELETE SET NULL` (NULL if independent `SELF` patient has no Circle yet) |
| `posted_by` | `UUID` | `NOT NULL` | `FK -> users(id) ON DELETE CASCADE` (Self Patient or Family with `Search/Request Caregivers`) |
| `title` | `VARCHAR(140)` | `NOT NULL` | E.g., `"Morning routine & companionship support in Indiranagar"` |
| `care_summary` | `VARCHAR(1000)` | `NOT NULL` | Non-identifying description (API enforces PII/phone/address scrubber warning/block) |
| `city` | `VARCHAR(100)` | `NOT NULL` | City name (normalized) |
| `general_area` | `VARCHAR(100)` | `NULL` | Coarse neighborhood/locality ONLY (no house/street numbers) |
| `schedule_type` | `VARCHAR(20)` | `NOT NULL` | `CHECK (schedule_type IN ('RECURRING','DATE_RANGE','FLEXIBLE','ONE_TIME'))` |
| `requested_shifts` | `TEXT[]` | `NULL` | Subset of `CANONICAL_SHIFTS` |
| `days_of_week` | `INT[]` | `NULL` | Subset of `{0..6}` |
| `start_date` | `DATE` | `NULL` | Desired start date (nullable for `FLEXIBLE`) |
| `end_date` | `DATE` | `NULL` | Optional end date (`end_date >= start_date`) |
| `required_capabilities` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Subset of `CANONICAL_CAPABILITIES` |
| `preferred_languages` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | ISO 639-1 language codes |
| `budget_type` | `VARCHAR(10)` | `NOT NULL` | `CHECK (budget_type IN ('HOURLY','DAILY'))` |
| `budget_min_inr` | `NUMERIC(10,2)` | `NULL` | `CHECK (budget_min_inr IS NULL OR budget_min_inr >= 0)` |
| `budget_max_inr` | `NUMERIC(10,2)` | `NOT NULL` | `CHECK (budget_max_inr > 0 AND (budget_min_inr IS NULL OR budget_max_inr >= budget_min_inr))` |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'DRAFT'` | `CHECK (status IN ('DRAFT','OPEN','PAUSED','FILLED','CLOSED'))` (allows incomplete private drafts before publish) |
| `public_visibility_consent` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Explicit consent required to publish (`chk_care_reqmt_publish_ready` enforces `TRUE` when `status <> 'DRAFT'`) |
| `closed_reason` | `VARCHAR(64)` | `NULL` | `HIRED_MATCH`, `NO_LONGER_NEEDED`, `PATIENT_LEFT_CIRCLE`, `ADMIN_REMOVED`, `EXPIRED` |
| `closed_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes**:
- `idx_care_reqmt_open_search` ON `(schedule_type, budget_type, budget_max_inr, created_at DESC) WHERE status = 'OPEN'`
- `idx_care_reqmt_patient` ON `(patient_id, status)`
- `idx_care_reqmt_circle` ON `(circle_id, status) WHERE circle_id IS NOT NULL`
- `idx_care_reqmt_caps_gin` USING `GIN (required_capabilities)`
- `idx_care_reqmt_shifts_gin` USING `GIN (requested_shifts)`
- `idx_care_reqmt_langs_gin` USING `GIN (preferred_languages)`
- `idx_care_reqmt_city_lower` ON `(LOWER(city)) WHERE status = 'OPEN'`

---

### 3.4 `care_applications` (Caregiver Applications to Care Requirements)

| Column | Type | Null / Default | Constraint / Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Primary Key |
| `requirement_id` | `UUID` | `NOT NULL` | `FK -> care_requirements(id) ON DELETE CASCADE` |
| `caregiver_id` | `UUID` | `NOT NULL` | `FK -> users(id) ON DELETE CASCADE` |
| `service_id` | `UUID` | `NULL` | `FK -> caregiver_services(id) ON DELETE SET NULL` (optional link to applicant's matching listing) |
| `cover_note` | `VARCHAR(1000)` | `NOT NULL` | Caregiver pitch / relevant dementia experience |
| `proposed_rate_type` | `VARCHAR(10)` | `NOT NULL` | `CHECK (proposed_rate_type IN ('HOURLY','DAILY'))` |
| `proposed_rate_inr` | `NUMERIC(10,2)` | `NOT NULL` | `CHECK (proposed_rate_inr > 0 AND proposed_rate_inr <= 100000)` |
| `availability_confirmed` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Confirms requested shifts compatibility |
| `caregiver_contact_consent` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Explicit caregiver consent to reveal phone if accepted |
| `requester_contact_consent` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Explicit requester consent to reveal phone upon acceptance |
| `status` | `VARCHAR(30)` | `NOT NULL DEFAULT 'SUBMITTED'` | `CHECK (status IN ('SUBMITTED','SHORTLISTED','ACCEPTED','REJECTED','WITHDRAWN','LINKED','REQUIREMENT_CLOSED'))` |
| `decision_notes` | `VARCHAR(500)` | `NULL` | Requester/Caregiver reason or note |
| `withdraw_reason` | `VARCHAR(50)` | `NULL` | |
| `circle_invitation_id` | `UUID` | `NULL` | `FK -> circle_invitations(id) ON DELETE SET NULL` |
| `resulting_relationship_id` | `UUID` | `NULL` | `FK -> caregiver_relationships(id) ON DELETE SET NULL` |
| `reviewed_by` | `UUID` | `NULL` | `FK -> users(id) ON DELETE SET NULL` |
| `reviewed_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Constraints & Indexes**:
- `idx_uq_active_care_app` `UNIQUE (requirement_id, caregiver_id) WHERE status IN ('SUBMITTED','SHORTLISTED','ACCEPTED')` (blocks duplicate active applications while allowing re-apply if previously withdrawn? Wait: keep strict uniqueness `WHERE status NOT IN ('WITHDRAWN','REQUIREMENT_CLOSED')` or `UNIQUE (requirement_id, caregiver_id) WHERE status IN ('SUBMITTED','SHORTLISTED','ACCEPTED')`).
- `idx_care_app_caregiver` ON `(caregiver_id, status, created_at DESC)`
- `idx_care_app_requirement` ON `(requirement_id, status, created_at DESC)`

---

### 3.5 `saved_opportunities` (Caregiver Bookmarks)

| Column | Type | Null / Default | Constraint / Notes |
|---|---|---|---|
| `caregiver_id` | `UUID` | `NOT NULL` | `FK -> users(id) ON DELETE CASCADE` |
| `requirement_id` | `UUID` | `NOT NULL` | `FK -> care_requirements(id) ON DELETE CASCADE` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

- **Primary Key**: `(caregiver_id, requirement_id)`
- **Index**: `idx_saved_opp_caregiver` ON `(caregiver_id, created_at DESC)`

---

## 4. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o| caregiver_profiles : "1:1 caregiver identity"
    users ||--o{ caregiver_services : "1:N offers"
    users ||--o{ caregiver_availability_slots : "weekly shifts"
    users ||--o{ care_requirements : "posted_by / patient_id"
    care_circles ||--o{ care_requirements : "circle scope (nullable)"
    care_requirements ||--o{ care_applications : "1:N receives"
    care_requirements ||--o{ saved_opportunities : "bookmarked by"
    caregiver_services ||--o{ care_applications : "optional pitch"
    caregiver_services ||--o{ care_requests : "optional direct target"
    users ||--o{ care_requests : "patient / requester / caregiver"
    care_circles ||--o{ care_requests : "optional circle context"
    care_requests ||--o| circle_invitations : "hiring bridge"
    care_applications ||--o| circle_invitations : "hiring bridge"
    care_circles ||--o{ care_circle_members : "membership"
    care_circles ||--o{ caregiver_relationships : "active engagement"
    caregiver_relationships ||--o{ patient_assignments : "per-patient isolation"
```
