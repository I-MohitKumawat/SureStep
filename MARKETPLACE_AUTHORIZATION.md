# SureStep CG-01 — Marketplace Privacy & Authorization Architecture

**Branch Scope**: `new-feature` (`SureStep` & `surestep-backend`)  
**Principle**: **Discovery $\neq$ Recruitment $\neq$ Circle Membership $\neq$ Caregiver Relationship $\neq$ Patient Assignment $\neq$ Care Access**

---

## 1. Non-Negotiable Privacy & Security Invariants

1. **Public Visibility Requires Explicit Consent**:
   - **Caregiver Directory (`caregiver_profiles` + `caregiver_services`)**: A caregiver is invisible to public search (`GET /api/v1/care/discovery/*`) unless **all** of the following hold:
     - `users.role = 'CAREGIVER'`, `users.is_active = TRUE`, `users.deleted_at IS NULL`
     - `caregiver_profiles.directory_visible_consent = TRUE`
     - `caregiver_profiles.availability_status <> 'PAUSED'`
     - At least 1 row in `caregiver_services` has `is_published = TRUE AND archived_at IS NULL`.
   - **Care Opportunities (`care_requirements`)**: Published requirements require `public_visibility_consent = TRUE` and must pass a server-side contact/PII check (`422 REQUIREMENT_CONTAINS_CONTACT_INFO` on embedded phone numbers, emails, or street/pin patterns).

2. **Zero Patient PHI/PII Exposure in Public Marketplace Entities**:
   - Public `care_requirements` (`GET /api/v1/marketplace/opportunities*`) **never** return or store `patient_name`, `date_of_birth`, `gender`, exact `address`, GPS `latitude`/`longitude`, `diagnosis`, `severity_level`, `medications`, `safety_concerns`, `routine_definitions`, `emergency_contact_*`, `phone`, `email`, or `care_circle_members` lists.
   - Public opportunity cards expose ONLY: `requirementId`, `title`, `careSummary`, `city`, `generalArea`, `scheduleType`, `requestedShifts`, `daysOfWeek`, `startDate`, `endDate`, `requiredCapabilities`, `preferredLanguages`, `budgetType`, `budgetMinInr`, `budgetMaxInr`, `status`, `createdAt`, `applicantCount`, and anonymized requester label (`requesterDisplayRole`: `'Family Coordinator'` or `'Care Seeker'`, no legal name).

3. **Zero Caregiver Contact Leakage Pre-Confirmation**:
   - `GET /api/v1/care/discovery/*` and `GET /api/v1/users/caregiver/:id` omit `phone`, `email`, `firebase_uid`, `verification_notes`, `verification_method`, `verification_date`, and internal `max_patients` (hardened in CG-00 baseline).
   - Phone disclosure (`care_requests` & `care_applications`) occurs **only** after explicit mutual interest (`CAREGIVER_INTERESTED` / `ACCEPTED` / `LINKED`) **and explicit contact-sharing consent** (`caregiver_contact_consent` / `requester_contact_consent` = `TRUE`), and **only** to the authenticated requester / authorized patient / accepted caregiver.
   - Legacy `caregiver_profiles.is_discoverable = TRUE` defaults are **never** interpreted as public publishing consent; backfill creates **private draft services** (`is_published = FALSE`, `directory_visible_consent = FALSE`) requiring explicit opt-in consent.

4. **Hiring & Record-Access Isolation Gate**:
   - Submitting or accepting a `care_request` or `care_application` **NEVER**:
     - creates a `care_circle_members` row
     - establishes a `caregiver_relationships` row
     - creates a `patient_assignments` row
     - grants read/write access to `GET /profiles/patient/:id`, routines, memories, Safe Zones, GPS location, safety alerts, or `GET /activity`.
   - Access to Patient data begins **only** after:
     1. Caregiver joins the target `care_circles` (`role_in_circle = 'CAREGIVER'`) via approved join request or owner/authorized confirmation.
     2. Holder of `'Manage Caregiver Relationships'` establishes an active `caregiver_relationships` row (`status IN ('ACTIVE','NOTICE_PERIOD')`).
     3. Holder of `'Manage Caregiver Relationships'` creates a per-patient `patient_assignments` row (`is_active = TRUE`) for that specific `patient_id`.

5. **Self-Reported Qualifications vs. Verified Credentials**:
   - Every qualification stored in `caregiver_profiles.qualifications` MUST be tagged `credential_source: 'SELF_REPORTED'` and `verified: false` in V1.
   - `discovery.service.ts` and all frontend cards (`CaregiverCard`, `CaregiverDetailView`, applicant cards) **must suppress** legacy `is_verified`, `verification_status`, `rating`, and `rating_count` fields until an audited credential-verification pipeline is explicitly commissioned in a future release.

---

## 2. Endpoint & Action Authorization Matrix

| Action / Resource | `PATIENT` (`SELF` / `can_find_caregivers=T`) | `PATIENT` (`ASSISTED` / `can_find_caregivers=F`) | `FAMILY` (`Owner` or `'Search/Request Caregivers'`) | `FAMILY` (Member without permission) | `CAREGIVER` (Authenticated) |
|---|---|---|---|---|---|
| Manage own `caregiver_profiles`, `caregiver_services`, `caregiver_availability_slots`, visibility | Denied (`403`) | Denied (`403`) | Denied (`403`) | Denied (`403`) | Allowed (`caregiver_id = user.id`) |
| Search public services (`GET /care/discovery/*`) | Allowed (`targetPatientId` omitted or `= user.id`) | Denied (`403 DISCOVERY_MANAGED_BY_FAMILY`) | Allowed (requires valid `targetPatientId` in same Circle) | Denied (`403 PERMISSION_DENIED`) | Denied (`403 ROLE_NOT_PERMITTED`) |
| Publish / edit / close `care_requirements` | Allowed (`patient_id = user.id`, `posted_by = user.id`) | **Simplified read-only status only** (no create/edit/close) | Allowed for associated `patient_id` | Denied (`403 PERMISSION_DENIED`) | Denied (`403 ROLE_NOT_PERMITTED`) |
| Send / withdraw Direct `care_requests` | Allowed (`patient_id = user.id`) | **Simplified read-only status only** (no send/withdraw) | Allowed (`patient_id` associated + permission) | Denied (`403`) | Withdraw Denied; Accept/Decline own requests Allowed |
| Browse & bookmark `care_requirements` (`/marketplace/opportunities`) | Denied (`403`) | Denied (`403`) | Denied (`403`) | Denied (`403`) | Allowed (`OPEN` requirements; zero PII) |
| Submit / withdraw `care_applications` | Denied (`403`) | Denied (`403`) | Denied (`403`) | Denied (`403`) | Allowed (`onboarding_complete = TRUE`, capacity `< max_patients`) |
| View / shortlist / accept / reject `care_applications` | Allowed for own `patient_id` | **Simplified count/status summary only** (no applicant details/decisions) | Allowed (`Search/Request Caregivers` + circle link) | Denied (`403`) | Allowed to read **own** application only |
| Bridge accepted match into Circle + `patient_assignments` (`onboard-from-match`) | Allowed for own Circle (once Patient owns/approves) | Denied (`403`) | Allowed **only** with `'Manage Caregiver Relationships'` (or Owner) | Denied (`403`) | Must join via invitation / confirm membership; cannot self-assign |
| Create Existing-Client Care Circle (`origin_type='EXISTING_CLIENT'`) | Allowed (`PATIENT_CIRCLE`, max 1 Circle) | Denied (`403`) | Allowed (`FAMILY_CIRCLE`) | Allowed (`FAMILY_CIRCLE` if no Circle) | Allowed (`EXISTING_CLIENT`; invite Patient/Family required before patient access) |
| Read Patient Care Profile, Routines, Location, Alerts | Own data only | Own data only | Active Circle Owner / Member (Location & Alerts respect SafeZone/location consent) | Active Circle Member (`Manage Routines` not needed to view; owner rules for Safe Zones) | **Requires** `caregiver_relationships` (`ACTIVE`/`NOTICE_PERIOD`) + `patient_assignments.is_active = TRUE` for target `patient_id` |

---

## 3. Evaluating Multi-Circle Caregiver Membership & Cross-Family Isolation

### 3.1 Why Current Single-Circle Restrictions Fail CG-01
In current `surestep-backend`, the SQL schema for `caregiver_relationships` (`018:188-190`) and `care_circle_members` (`018:50`) ALREADY models N:M Circle participation (`UNIQUE (circle_id, user_id)` and `UNIQUE (circle_id, caregiver_id) WHERE status != 'TERMINATED'`), **but application code artificially blocks multi-circle caregivers**:
- `invitations.service.ts:234-251` rejects `POST /care-circles/invitations/:code/join` with `409 ALREADY_IN_ACTIVE_CIRCLE` regardless of `role`.
- `care-circles.service.ts:43-73` blocks `createCareCircle` if user has any active `care_circle_members` row.

In the two-sided **Work & Grow** marketplace, a single caregiver legitimately cares for Client A (Family A's Circle) and Client B (Family B's Circle) concurrently. Blocking multiple Circle memberships forces caregivers to abandon existing families when accepting a second client or onboarding an existing client.

### 3.2 Mandatory Isolation Verification Across Every Layer
Relaxing single-circle limits for `role === 'CAREGIVER'` requires closing **every** cross-family leak path identified in this audit:

| Layer / File | Current State | Required Multi-Circle Isolation Hardening |
|---|---|---|
| **`care-circles/invitations.service.ts:234-251`** | Blocks any user in an active Circle (`409 ALREADY_IN_ACTIVE_CIRCLE`). | **Keep 1-Circle cap unchanged for `FAMILY` and `PATIENT` initially**; relax for `CAREGIVER` in CG-01 to block only duplicate join to the **same** `:circleId` (`409 ALREADY_IN_THIS_CIRCLE`) while isolating queries by `(circle_id, patient_id)`. *(Must NOT be relaxed in CG-00.)* |
| **`care-circles/care-circles.service.ts:95-115` (`getMyCircles`)** | Returns single active `circle` (`LIMIT 1`), breaking UI if Caregiver belongs to 2+ Circles. | Add `GET /api/v1/care-circles/my-all` returning **all** active Circles where `CAREGIVER` participates (`role_in_circle`, assigned patients in that circle), while keeping `/my` returning primary or explicit `?circleId`. |
| **`care-circles/care-circles.controller.ts:295-368`** | Relationship & assignment handlers pass `relId` to service **without checking `rel.circle_id === req.params.circleId`**. | Enforce `if (rel.circle_id !== circleId) throw new AppError('NOT_FOUND', ..., 404)` so a Family holding `'Manage Caregiver Relationships'` in Circle A can NEVER inspect, suspend, assign, or terminate Caregiver's relationship in Circle B via ID enumeration. |
| **`shared/middleware/requireRelationship.ts:55-97`** | `CAREGIVER` branch checks `patient_assignments` (`pa.is_active = TRUE` AND `cr.status IN ('ACTIVE','NOTICE_PERIOD')` AND `c.terminated_at IS NULL`); `FAMILY` branch uses `LIMIT 1` without `ORDER BY`. | `CAREGIVER` branch is **already patient-isolated**. Add explicit `ORDER BY` on `FAMILY` branch (`owner` before `member`). |
| **`shared/middleware/careCircleGuards.ts:116-166`** | `requireCirclePermission` filters `m.circle_id = $1 AND p.permission_name = $2`, **not** `p.patient_id`. | Safe for Circle-wide permissions; keep `requireRoutineDefinitionCRUDAuthority` (`L259-370`) enforcing `p.patient_id = $targetPatientId AND p.granted_by <> $caregiverId` so `CAREGIVER` in Circle A with routine rights for Patient A cannot touch Patient A2 in the same Circle or Patient B in Circle B. |
| **Caregiver-Owned Client Circles (`EXISTING_CLIENT`)** | `CAREGIVER` creating an `EXISTING_CLIENT` Circle becomes `owner_id`. | Enforce **restricted ownership**: Caregiver Owner still requires active `patient_assignments` + explicit Patient consent (`can_manage_own_routines`, `location_sharing_enabled`), cannot self-delegate routines or Safe Zone controls without Family/Patient confirmation, supports safe `transfer-ownership` to joining Family/Patient, and supports `submitCaregiverNotice` / owner-or-family termination cleanly. |
| **`shared/realtime/socketRooms.ts:18-188`** | Joins `patient:<id>` and `circle:<id>` rooms for ALL authorized assignments and calls `syncUserSocketRooms` on revoke. | Already multi-circle safe! Must ensure `caregiver_assignments` & `care_requests`/`care_applications` socket emissions go strictly to targeted `user:<id>` or `circle:<id>` (never broadcast `marketplace:*` to `patient:` rooms). |
| **`modules/notifications/*` (`notification.service.ts`)** | `resolveNotificationsAccessForCaller` redacts patient/circle payloads dynamically after access loss. | Tag every Caregiver notification with `patient_id` (and `circle_id` in metadata) so leaving Circle A redacts Circle A history while leaving Circle B intact. |
| **`modules/caregiver-relationships` -> `Caregiver` Departure (`notice`)** | `submitNotice` does not emit notification/socket events; `processExpiredNotices` emits only to caregiver socket. | Emit `caregiver_relationship:notice_started` and `CARER_NOTICE_STARTED` notification scoped **only** to `(circle_id, patient_assignments.patient_id)` Circle Owner & `'Manage Caregiver Relationships'` holders — never to Caregiver's other Circles. |

---

## 4. Capability & Existing-Gap Safeguards

1. **Patient Independence vs. Family Control (`031`)**:
   - `PATIENT` with `onboarding_source = 'FAMILY'` and `can_find_caregivers = FALSE` is blocked from discovery/posting/editing/managing actions and hidden from `CareDiscoveryScreen`, `CareRequestScreen`, and `CareRequirementEditorScreen`. Instead, `PatientCareScreen` surfaces a **simplified read-only recruitment status** (e.g., open family care search indicator without applicant PII or management controls).
   - `PATCH /api/v1/users/patient/capabilities` preserves the existing `403 ASSISTED_CAPABILITY_REQUIRES_CARE_CIRCLE_APPROVAL` guard against self-elevation.
2. **Prohibition of Clinical Telemetry & Endpoints**:
   - Marketplace listings, requirements, and applications never query `care_assessments`, `care_plans`, or `cognitive_assessments`.
   - `Caregiver` access to `PatientProfileScreen` (`GET /api/v1/profiles/patient/:id`) stays strictly read-only, assignment-gated, and marked `"Recorded profile information, not a clinical assessment."`
3. **Self-Declared vs. Verified Claims Check**:
   - `PUT /api/v1/profiles/caregiver` rejects any caller payload keys attempting to mutate `is_verified`, `verification_status`, `verification_date`, `rating`, `rating_count`, or retired unpersisted safety flags (`emergency_response`, `can_assist_nearby`, `patients_handled`).
