# SureStep CG-01 — Marketplace Requirements & Current-State Audit

**Branch Scope**: `new-feature` (`SureStep` & `surestep-backend`; `main` untouched)  
**Document Status**: Architecture & Audit Deliverable (No code or DB mutations applied)  
**Scope**: Two-sided caregiver marketplace expansion (**Earn, Work, and Grow** model) — explicitly **excluding** payments, subscriptions, instant bookings, and agency accounts.

---

## 1. Executive Summary & Audit Findings

SureStep already possesses a strong permission-scoped **Care Circle** authority core (PostgreSQL migrations `018`–`031`), a canonical **Care Request** flow (`015`), single-record **Caregiver Profiles** (`001`, `014`), and a **Discovery** API (`/api/v1/care/discovery`). However, current code falls short of the two-sided **Earn, Work, and Grow** marketplace on four structural fronts:

1. **Profile vs. Service Coupling**: `caregiver_profiles` (`db/schema/index.ts:91-117`) conflates practitioner identity (experience, bio, self-reported qualifications, city) with a single pricing/availability pair (`hourly_rate`, `daily_rate`, `availability_types`), preventing a caregiver from offering distinct services (e.g., *Overnight Wandering Support*, *Daytime Companionship*).
2. **Missing Demand Side ("Care Opportunities")**: `05-CAREGIVER-DISCOVERY.md` §17 and `SureStep/docs/wireframes/06_POST_WHAT_YOU_NEED.jpg` / `07_CARE_NEED_RESPONSES.jpg` specify care-requirement postings, opportunity browsing, and caregiver applications, but **zero** tables, endpoints, or live UI exist for them.
3. **Broken Bridge Between Acceptance & Care Delivery**: `POST /api/v1/care-requests/:id/accept` sets `status = 'ACCEPTED'` and returns `relationship: null`, while `POST /api/v1/care-circles/:circleId/caregivers` requires the caregiver to already exist in `care_circle_members`, and `invitations.service.ts:234-251` blocks any caregiver already in 1 active circle with `409 ALREADY_IN_ACTIVE_CIRCLE`. Additionally, `GET /api/v1/relationships/my-patients` (`relationships.service.ts:22`) crashes with PostgreSQL `42703` (`cr.start_date` does not exist).
4. **Legacy Clinical Surface & Unpersisted Fields**: `server.ts` still mounts `/api/v1/assessments`, `/api/v1/care-plans`, `/api/v1/reports/family-digest/patient/:patientId` (reading `cognitive_assessments`), and `/api/v1/payments`, while `CaregiverNavigator` still registers `CaregiverAssessmentScreen` & `CaregiverAssessmentViewScreen`, and `CaregiverProfileEditScreen` edits 4 fields (`patientsHandled`, `transportationMode`, `emergencyResponse`, `canAssistNearby`) that are absent from `caregiver_profiles`.

---

## 2. Reusable Assets vs. Limitations & Conflicts

### 2.1 Reusable Foundation

| Layer | Existing Asset | Reuse Role in CG-01 |
|---|---|---|
| Schema & Auth Guards | `care_circles`, `care_circle_members`, `circle_permissions`, `patient_circle_associations`, `caregiver_relationships`, `patient_assignments` (`018`, `026`) | Core client-onboarding, per-patient assignment, 7-day departure `NOTICE_PERIOD`, and strict family isolation |
| Patient Independence | `patient_profiles.can_find_caregivers`, `can_manage_own_routines`, `care_mode`, `patient_capability_audit_logs` (`031`), `usePatientCareMode.ts` | Gates whether Patient searches/posts requirements directly (`SELF` / delegated `ASSISTED`) or via Family |
| Canonical Vocabularies | `CANONICAL_SHIFTS` (`9` IDs), `CANONICAL_CAPABILITIES` (`10` IDs) in `SureStep/src/types/care.types.ts` | Single canonical taxonomy shared across services, requirements, filters, and direct requests |
| City Normalization | `surestep-backend/modules/discovery/cityNormalizer.ts` | Alias-aware city/region matching for service search and opportunity filtering |
| Privacy Triage Helpers | Staged requester disclosure in `care-requests.service.ts:70-115` | Pattern for withholding patient full name/phone/address until explicit family confirmation |
| Notifications & Activity | `notification_logs`, `notification_settings`, `fcm.service.ts`, `socketRooms.ts`, `NotificationContext.tsx`, `CareActivityScreen.tsx` | Account-scoped delivery, content redaction (`content_access_allowed`), and Socket.IO room invalidation |
| UI Kits | `RoleUI.tsx`, `useRolePalette.ts`, `FamilyUI.tsx`, `UpdatesUI.tsx`, `AccountControls.tsx` | Role-themed light/dark UI components aligned with Part 1 & Part 2 UI Refresh |

### 2.2 Schema, Code & Policy Conflicts Identified

| Area | Current State in Repo | Conflict / Risk | Resolution Required in CG-01 |
|---|---|---|---|
| **Single-Circle Limit for Caregivers** | `invitations.service.ts:234-251` (`409 ALREADY_IN_ACTIVE_CIRCLE`) and `care-circles.service.ts:43-73` block a caregiver from joining >1 circle. | Breaks **Work** & **Grow**: a caregiver cannot serve multiple unrelated families or onboard multiple existing clients. | Allow `CAREGIVER` role membership in multiple independent Care Circles while keeping `PATIENT` restricted to 1 active Circle and isolating every query/socket by `(circle_id, patient_id)`. |
| **Broken `/my-patients` Endpoint** | `relationships.service.ts:22` selects `cr.start_date` on `caregiver_relationships`, which has no `start_date` column (`018:168-201`). | Core caregiver home roster fails with SQL error `42703`. | Fix projection to `cr.created_at` (or introduce an explicit `activated_at` column). |
| **Care Request Expiry Conflict** | `05-CAREGIVER-DISCOVERY.md` §15 specified no expiry; live `015` schema enforced 72h TTL (`EXPIRED`). | Documented policy contradicted live DB & worker job. | **Resolved (Policy #1)**: `PENDING` direct care requests expire after **7 days (168h)**; `ACCEPTED` / `CAREGIVER_INTERESTED` requests never auto-expire. |
| **Capacity Double-Counting** | `acceptCareRequest` (`care-requests.service.ts:623-630`) sums active `caregiver_relationships` + `ACCEPTED` `care_requests` (which never leave `ACCEPTED`). | Exhausts `max_patients` permanently unless requests are transitioned when confirmed/linked. | Add post-acceptance `LINKED` / `CANCELLED` transition (or exclude requests whose `(patient_id, caregiver_id)` already has an active relationship). |
| **Direct Discovery Endpoint Leak** | `GET /api/v1/users/caregiver/:id` (`users.router.ts:25`, `users.service.ts:763-800`) lacks role/discovery authorization and exposes `verification_notes`, `verification_method`, `max_patients`. | Bypasses `evaluationFamilyCareDiscoveryAuth` and leaks internal moderation fields. | Restrict `/profiles/caregiver/:id` to self (with private fields) or explicit discovery rules (public projection only), or deprecate non-self use in favor of `/api/v1/care/discovery/*`. |
| **Rating & Verified Badges** | `caregiver_profiles` stores `rating`, `rating_count`, `is_verified`, `verification_status`; `discovery.service.ts` returns them; `relationshipService.ts:28` fabricates `ratingCount: 1`. | Contradicts `V1_REQUIREMENT.md` §2.7 & §12 (no ratings/reviews; credentials are self-reported only). | Remove rating/verified-badge exposure from discovery responses and UI until an audited verification/review system is approved. |
| **Cross-Surface Vocabulary Drift** | Onboarding writes IDs (`DAY_SHIFT`, `hygiene_bathing`, `DEMENTIA_SPECIALIST`, `alzheimers`); `DiscoveryFilterModal`, `CareDiscoveryScreen`, and `CaregiverProfileEditScreen` send/display mixed labels (`'Day Shifts'`, `'Clinical Nurse'`, `"Alzheimer's Disease"`). | Filters silently miss matching caregivers; UI renders snake_case enum IDs. | Canonicalize storage & query params to exact IDs from `care.types.ts` and render labels via shared lookup maps. |
| **Unvalidated/Broken Profile Writes** | `PUT /profiles/family` swallows SQL errors returning `200 null` (`users.service.ts:856-859`); `authenticate.ts:103` dev bypass writes nonexistent `hourly_rate_inr`. | Silent data loss and dev seed failure. | Add Zod validation on `PUT /profiles/family` & `PUT /profiles/caregiver`; fix `authenticate.ts:103` column name (`hourly_rate`). |
| **`CareRequestScreen` Post-Submit Bug** | `CareRequestScreen.tsx:246` passes `initialTab: 'ACTIVE'`, but `CareRequestsListScreen.tsx:47` only supports `'PENDING' | 'ALL'`. | Sends invalid `?status=ACTIVE` after creating a request. | Standardize route param & screen state on `'PENDING' | 'ALL'`. |
| **`activity.service.ts` Pagination** | Fetches `LIMIT limit * 2` per UNION source before merging and cursor-filtering (`activity.service.ts:150-330`). | Skips older events in high-volume categories. | Move to SQL `UNION ALL` with keyset `(occurred_at, id) < ($cursor)` and `LIMIT $limit + 1`. |

---

## 3. Target Workflows ("Earn, Work, and Grow")

### 3.1 Workflow A — Caregiver Services (**Earn**)
Caregivers showcase their expertise and receive inbound care inquiries without exposing client data.

1. **Professional Profile (`caregiver_profiles`)**: One identity record per `CAREGIVER` user (`bio`, `years_of_experience`, `dementia_experience_years`, `has_dementia_training`, `professional_role`, `languages_spoken`, `service_city`, `service_radius_km`, `transportation_mode`, `qualifications` [explicitly flagged self-reported], `max_patients`, `directory_visible_consent`).
2. **Service Listings (`caregiver_services`)**: Separate entities owned by the caregiver (`1..N` per caregiver). Each listing defines a specific offering: `title`, `service_category`, `description`, `capabilities[]`, `supported_shifts[]`, `schedule_types[]`, `rate_type` (`HOURLY` | `DAILY`), `rate_amount_inr`, optional secondary rate, `service_city`, `service_radius_km`, `availability_status` (`AVAILABLE` | `LIMITED` | `PAUSED`), and `is_published`.
3. **Profile Publication Gate**: A caregiver's public profile & service listings cannot be published unless mandatory readiness criteria (name, city, role, bio, languages, ≥1 service listing + `directory_visible_consent = TRUE`) are satisfied.
4. **Discovery & Direct Request**: Authorized `PATIENT` (`can_find_caregivers = TRUE`) or `FAMILY` (`Search/Request Caregivers`) searches published services (`GET /api/v1/care/discovery/services` + backwards-compatible `/caregivers`), views Caregiver Professional Profile + all published services + coarse weekly availability summary, and sends a **Direct Care Request** referencing an optional `serviceId` (and optionally a proposed shift window).
5. **Mutual Interest, Contact Consent & Circle Onboarding**: Caregiver responds (`CAREGIVER_INTERESTED` / `DECLINED`) or requester withdraws (`WITHDRAWN`). Phone numbers are disclosed **only** after mutual interest **and explicit contact-sharing consent** by each party. Mutual interest triggers an explicit **Family/Patient Confirmation** step generating a targeted Circle invitation (or reusing the existing Circle's invite token) that links `care_requests` -> `care_circle_members` -> `caregiver_relationships` -> `patient_assignments`. **Acceptance or recruitment confirmation alone never grants PHI/patient access.**

### 3.2 Workflow B — Care Opportunities (**Work**)
Patients and authorized Family members broadcast non-identifying care needs; caregivers proactively discover and apply.

1. **Publish Care Requirement (`care_requirements`)**: Authorized requester (Self Patient with `can_find_caregivers = TRUE`, or Family Member holding `Search/Request Caregivers` + Circle association to `patient_id`) creates a Care Requirement scoped to a `patient_id` & `circle_id`:
   - Contains **non-identifying** metadata only: `title`, `care_summary` (strictly validated/warned against PII/PHI/addresses), `general_area` / `city`, `schedule_type`, `shifts[]`, `days_of_week[]`, `preferred_start_date`, `required_capabilities[]`, `preferred_languages[]`, `budget_type`, `budget_min_inr`, `budget_max_inr`.
   - Never contains patient legal name, DOB, exact street address, GPS coordinates, medications, diagnosis notes, phone numbers, or Circle member lists.
2. **Opportunity Discovery & Bookmarks (`saved_opportunities`)**: Active Caregivers (`role = 'CAREGIVER'`) search `OPEN` requirements filtered by city, shifts, capabilities, languages, and rate range (`GET /api/v1/marketplace/opportunities`), and bookmark opportunities (`saved_opportunities`) for later review.
3. **Caregiver Application (`care_applications`)**: Caregiver submits an application to an `OPEN` requirement with an optional `service_id`, `cover_note`, `proposed_rate_type`, `proposed_rate_inr`, and `availability_confirmed`. One active application per `(requirement_id, caregiver_id)`.
4. **Recruitment Tracking & Hiring Boundary**:
   - Requester reviews applicant cards (`caregiver_profiles` public view + linked service + cover note + proposed rate), moves candidates through `SUBMITTED -> SHORTLISTED -> ACCEPTED` or `REJECTED` (`WITHDRAWN` by caregiver; `CLOSED` when requirement closes/fills).
   - Accepting an application reveals contact/scheduling confirmation and triggers **Circle Joining + Relationship Establishment + Patient Assignment**, identical to Workflow A. It **does not** grant Patient record access until explicit assignment occurs.

### 3.3 Workflow C — Existing Clients (**Grow / Bring-Your-Own-Client**)
Caregivers bring existing off-platform dementia/elder-care clients into SureStep without marketplace discovery, fake care requests, or commission/payment flows.

1. **Two Supported Onboarding Paths**:
   - **Caregiver-Led Setup**: Caregiver creates a Care Circle (`care_circles` where `owner_id = caregiver.id`, `origin_type = 'EXISTING_CLIENT'`), optionally pre-registers non-clinical client onboarding handoff, generates a 6-digit `circle_invitations` code, and invites the Patient and/or Family Decision-Maker (`Share via WhatsApp / Code`).
   - **Family/Patient-Led Setup**: Family or Patient creates/has a Care Circle, generates an invitation code, and the Caregiver enters it in `JoinCareCircleScreen`.
2. **Joining & Authority Alignment**:
   - When the Patient joins (`circle_join_requests`), the Patient retains capability decisions (`031`) and explicitly consents to care coordination.
   - Because Caregivers may support multiple existing clients simultaneously, joining/creating an Existing-Client Circle must **coexist** with the caregiver's other assigned Care Circles while preserving **strict data isolation** across families (`FAMILY` and `PATIENT` membership limits remain unchanged initially at 1 active Circle).
   - Caregiver-owned client Circles require **restricted ownership** (blocked from self-delegating `Manage Routines` or enabling location tracking/Safe Zones without Patient/Family approval), **explicit Patient consent**, **safe ownership transfer** (handoff to joining Family coordinator or self-managed Patient), and **relationship termination** controls (`submitCaregiverNotice` / Family termination).
   - Relationship establishment (`caregiver_relationships.source_type = 'BYO_CLIENT'`) creates an active relationship + `patient_assignments` directly once Circle membership is approved, **bypassing** `care_requests` and `care_applications`.

---

## 4. Assessment of the 4 Unpersisted Caregiver Profile Fields

Evaluated against `CaregiverProfileEditScreen.tsx` (`L123-157, L267-302`), `caregiverListing.types.ts`, and `caregiver_profiles` (`001`, `014`):

| Field (Frontend State / DTO) | Current Behavior | Recommendation | Architectural Justification |
|---|---|---|---|
| `patientsHandled` | Self-incremented integer `Stepper` (`L267`); never saved; `relationshipService.ts:51` fabricates it from `current_patient_count \|\| max_patients`. | **REMOVE** editable stepper; optional server-computed read-only metric (`active_client_count` never exposed publicly, or `completed_care_engagements` only post-V1). | Self-reported "patients handled" is unverifiable marketing puffery and conflicts with `max_patients` (capacity). Replacing it cleanly prevents caregiver gaming and removes `relationshipService.ts:51` fabrication. |
| `transportationMode` | Dropdown (`'Own Vehicle'`, `'Public Transport'`, `'None'`) (`L281`); never saved. | **PERSIST** on `caregiver_profiles` as normalized enum (`OWN_VEHICLE \| PUBLIC_TRANSPORT \| NONE`). | High practical value for families coordinating multi-shift home visits or accompanied appointments, zero clinical/safety liability risk, and zero PII leakage. |
| `emergencyResponse` | Boolean toggle (`"Available for patient emergencies"`) (`L301`); never saved. | **REMOVE** public boolean toggle; rely strictly on canonical shift availability (`EMERGENCY_CALLS`) or **in-Circle** availability. | Advertising generic "emergency response" on a public directory creates severe medical/dispatch liability expectations and conflates public discovery with SureStep's private Care Circle SOS escalation (which only notifies *assigned* active circle members/caregivers). |
| `canAssistNearby` | Boolean toggle (`"Help patients near you in emergencies"`) (`L302`); never saved. | **REMOVE** completely. | Implies broadcasting nearby non-assigned emergencies across unrelated families, directly violating cross-family isolation, patient location privacy, and non-dispatch safety boundaries. |

---

## 5. Decommissioning Obsolete Clinical Screens, Services & Backend Routes

Per `V1_REQUIREMENT.md` §2.4, §12 and the CG-01 restriction against deprecated clinical endpoints:

| Component / Endpoint | Location | Current Status | CG-01 Action |
|---|---|---|---|
| Clinical Assessment Wizard & Viewer | `SureStep/src/screens/caregiver/CaregiverAssessmentScreen.tsx`, `CaregiverAssessmentViewScreen.tsx` | Active in `CaregiverNavigator.tsx:42-43` & linked from `CaregiverPatientDetailScreen.tsx:530` / `DashboardHomeTab.tsx:319-362` | **Decommission** screens, remove navigator routes, replace Care Plan card on `DashboardHomeTab` with Caregiver Workspace **Care Summary / Shared Profile + Routine Adherence** summary. |
| Clinical Client Services | `SureStep/src/services/assessmentService.ts`, `carePlanService.ts` | Actively called by `CaregiverPatientDetailScreen` & Assessment screens | **Remove** after detaching callers; block all calls to `/assessments/*` & `/care-plans/*`. |
| Assessment & Care Plan Routers | `surestep-backend/modules/assessment/*`, `modules/careplan/*`, `server.ts:382-383` | Still mounted and writable (`POST /assessments/patient/:patientId`, `GET /care-plans/patient/:patientId`) | Return **`410 ENDPOINT_DEPRECATED`** (matching `cognition.router.ts`) while archiving/preserving `care_assessments` & `care_plans` rows read-only for data safety. |
| Legacy Cognition Family Digest Query | `surestep-backend/modules/reports/reports.router.ts:35-38` | `GET /reports/family-digest/patient/:patientId` still queries `cognitive_assessments` | Strip `cognitive_assessments` query from `family-digest` (keep only `routine_occurrences` + sanitized alerts), leaving `/cognition/*` at `410`. |
| Dormant Payment Routes | `surestep-backend/modules/payments/payments.router.ts` (`server.ts:378`) | Write routes `503`, `GET /subscriptions/my` & `GET /caregiver/my-earnings` still active | Ensure payments stays disabled in CG-01 (no instant booking/subscriptions/payouts); do **not** wire marketplace listings to `caregiver_payments`. |

---

## 6. Approved Marketplace Policy Revisions (Superseding Earlier Open Decisions)

The following policy decisions are **approved** for CG-01 planning (completed bug fixes in CG-00 noted separately):

1. **7-Day Pending Direct Request Expiry**: `PENDING` direct `care_requests` expire after **7 days** (`168 hours`); `ACCEPTED` and `CAREGIVER_INTERESTED` requests never auto-expire (`WHERE status = 'PENDING'`).
2. **Multi-Circle Caregivers (Isolated)**: Caregivers may eventually join **multiple isolated Care Circles**; `FAMILY` and `PATIENT` remain limited to **1 active Care Circle** initially.
3. **Caregiver-Owned Client Circles (`EXISTING_CLIENT`)**: Allowed for Grow onboarding with **restricted ownership** (cannot self-grant routines/location/Safe Zone powers without Patient/Family consent), mandatory **Patient consent**, **safe ownership transfer** to Family/Patient, and clean **relationship termination**.
4. **Assisted Patient Recruitment Visibility**: `ASSISTED` patients (`can_find_caregivers = FALSE`) receive a **simplified read-only recruitment status** (e.g., open search / pending confirmation count without applicant PII) and **zero management actions**.
5. **Contact-Sharing Consent Gate**: Phone numbers are disclosed **only** after mutual interest **and explicit contact-sharing consent** (`requester_contact_consent` / `caregiver_contact_consent`).
6. **Strict Publishing Opt-In on Backfill**: Legacy `caregiver_profiles.is_discoverable = TRUE` must **NOT** be treated as publishing consent; backfill **private draft** `caregiver_services` (`is_published = FALSE`, `directory_visible_consent = FALSE`) until the caregiver explicitly publishes.
7. **Zero Record Access From Recruitment Confirmation**: Confirming a request/application never creates patient access without Care Circle join approval, active `caregiver_relationships`, and per-patient `patient_assignments`.
8. **Preserve Historical Clinical & Payment Data**: Keep `care_assessments`, `care_plans`, `cognitive_assessments`, `subscriptions`, and `caregiver_payments` tables/rows intact and read-only in PostgreSQL; disable clinical/payment endpoints (`410` / `503`).
9. **Pre-Confirmation Intro Communication (Still Unresolved Only If Enhanced Beyond Phone Consent)**: Standard V1 design relies on revealed phone numbers *only after mutual interest + contact-sharing consent* (plus non-PII `care_context_notes` / `cover_note`, with no general chat).
