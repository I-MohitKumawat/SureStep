# SureStep CG-01 — Marketplace Migration & Rollout Plan

**Branch Scope**: `new-feature` (`SureStep` & `surestep-backend`)  
**Guardrails**: Zero destructive drops of historical data; preserve existing auth, Care Circle permissions, safety/geofencing, notifications, and routines; no payments/subscriptions/instant booking/agency accounts; **audit deliverable only — no code or DB changes executed yet**.

---

## 1. Exact Existing Database Tables & Files Requiring Modification

### 1.1 PostgreSQL Schema & Migrations (`surestep-backend/db/`)
Current migration head: `031_patient_capabilities_and_sharing_consent.sql`.

| Target Table / Artifact | Action | Exact Changes |
|---|---|---|
| `caregiver_profiles` | **ALTER** | Add `transportation_mode VARCHAR(30) DEFAULT 'NONE'`, `directory_visible_consent BOOLEAN DEFAULT FALSE`, `directory_consent_at TIMESTAMPTZ`, `headline VARCHAR(140)`, `availability_status VARCHAR(20) DEFAULT 'AVAILABLE'`. **Do NOT map legacy `is_discoverable = TRUE` to consent** — default `directory_visible_consent = FALSE` until explicit caregiver opt-in. |
| `caregiver_services` *(New)* | **CREATE** | Public service listings separated `1:N` from `caregiver_profiles`, plus GIN/search indexes (`capabilities`, `supported_shifts`, `service_city`, `rate_type`, `rate_amount_inr`). Backfill `1` **private draft** listing (`is_published = FALSE`) for existing caregivers who already have rates set. |
| `caregiver_availability_slots` *(New)* | **CREATE** | Weekly recurring availability slots `(caregiver_id, day_of_week, shift_code)` with `uq_cg_avail_day_shift`. Backfill from `caregiver_profiles.availability_types`. |
| `care_requirements` *(New)* | **CREATE** | Non-identifying demand postings (`patient_id`, `circle_id`, `posted_by`, `title`, `care_summary`, `city`, `general_area`, `schedule_type`, `requested_shifts`, `days_of_week`, `required_capabilities`, `preferred_languages`, `budget_type`, `budget_min_inr`, `budget_max_inr`, `status`, `public_visibility_consent`). |
| `care_applications` *(New)* | **CREATE** | Caregiver applications to `care_requirements` (`requirement_id`, `caregiver_id`, `service_id`, `cover_note`, `proposed_rate_*`, `status`, `circle_invitation_id`, `resulting_relationship_id`), unique active index on `(requirement_id, caregiver_id)`. |
| `saved_opportunities` *(New)* | **CREATE** | `(caregiver_id, requirement_id)` bookmark join table. |
| `care_requests` | **ALTER** | Add `circle_id`, `service_id`, `circle_invitation_id`, `resulting_relationship_id`; widen `chk_care_request_status` to allow `CAREGIVER_INTERESTED`, `LINKED`, `CANCELLED`; tighten `days_of_week` (`0..6`); replace `idx_unique_pending_care_request` with `idx_uq_active_care_request`. |
| `care_circles` | **ALTER** | Add `origin_type` (`FAMILY_CIRCLE | PATIENT_CIRCLE | MARKETPLACE | EXISTING_CLIENT`); adjust `idx_uq_active_care_circle_owner` for multi-client `EXISTING_CLIENT` caregiver circles (after product sign-off). |
| `caregiver_relationships` | **ALTER** | Add `source_type` (`DIRECT_REQUEST | OPPORTUNITY_APPLICATION | DIRECT_INVITE | BYO_CLIENT`), `care_request_id`, `care_application_id`, `activated_at`. |
| `db/schema/index.ts` | **UPDATE** | Mirror all altered/new tables & resolve existing FK mismatch notes (`onDelete` alignment between Drizzle `index.ts` and SQL migrations). |

### 1.2 Backend Files Requiring Modification (`surestep-backend/`)

| File Path | Action | Scope of Change |
|---|---|---|
| `shared/middleware/authenticate.ts` | **FIX** | Fix `L103` dev bypass `INSERT INTO caregiver_profiles` nonexistent column `hourly_rate_inr` -> `hourly_rate`. |
| `shared/middleware/requireRelationship.ts` | **HARDEN** | Add deterministic `ORDER BY` on `FAMILY` branch (`L78-97`) to eliminate `LIMIT 1` ambiguity. |
| `shared/middleware/careCircleGuards.ts` | **AUDIT / HARDEN** | Verify `CAREGIVER` Owner of `EXISTING_CLIENT` Circle cannot self-bypass per-patient `Manage Routines` or enable patient location/safe-zone access without assignment + Patient consent. |
| `modules/users/users.router.ts`, `users.controller.ts`, `users.service.ts` | **UPDATE / HARDEN** | Add Zod schemas for `PUT /profiles/caregiver` & `PUT /profiles/family`; fix silent error swallowing in `upsertFamilyProfile` (`L856-859`); add `/profiles/caregiver/me` & `PATCH /profiles/caregiver/visibility`; restrict & sanitize `GET /profiles/caregiver/:id` (`L763-800` leak); strip unsupported legacy fields (`emergency_response`, `can_assist_nearby`, `patients_handled`). |
| `modules/discovery/discovery.router.ts`, `discovery.types.ts`, `discovery.service.ts` | **UPDATE** | Query `caregiver_services` joined with consented `caregiver_profiles` & `caregiver_availability_slots`; add `GET /care/discovery/services`; fix `sortOrder` (`L317-340` ignored) and pagination `total` (`L384` returning `0` past last page); normalize role/capability/shift filters; omit `rating`, `ratingCount`, `isVerified`, `verificationStatus`; flag qualifications `SELF_REPORTED`. |
| `modules/care-requests/care-requests.types.ts`, `care-requests.service.ts`, `care-requests.controller.ts` | **UPDATE / FIX** | Support `serviceId`, `circleId`, `CAREGIVER_INTERESTED` / `LINKED` states; fix `daysOfWeek` (`0..6`); fix capacity double-counting (`L623-630`); require `targetPatientId` on multi-patient `getOutgoingCareRequests`; add `c.terminated_at IS NULL` join guard (`L377, L521`); reconcile 72h expiry policy. |
| `modules/marketplace/*` *(New module)* | **ADD** | `marketplace.router.ts`, `marketplace.controller.ts`, `marketplace.service.ts`, `marketplace.types.ts` — Caregiver services CRUD, structured availability, care requirements CRUD + PII validator, opportunity search & bookmarks, care applications + recruitment workflow. Mount at `/api/v1/caregiver` (services/availability) and `/api/v1/marketplace` in `server.ts`. |
| `modules/care-circles/invitations.service.ts`, `care-circles.service.ts`, `care-circles.controller.ts`, `caregiver-relationships.service.ts`, `permissions.service.ts` | **UPDATE** | Allow `CAREGIVER` membership in multiple active Care Circles (`invitations.service.ts:234-251`); add `GET /care-circles/my-all` & `POST /care-circles/:circleId/caregivers/onboard-from-match`; verify `rel.circle_id === req.params.circleId` in controller (`L295-368`); emit notification & socket event on `submitNotice` & `processExpiredNotices`. |
| `modules/relationships/relationships.service.ts`, `relationships.router.ts` | **FIX / HARDEN** | Fix crash in `getMyPatients` (`L22`: replace nonexistent `cr.start_date` with `cr.activated_at`); enforce `requireRoles('PATIENT', 'FAMILY')` on `/caregivers/search`. |
| `modules/activity/activity.service.ts` | **FIX** | Replace separate `LIMIT limit * 2` UNION queries (`L150-330`) with unified SQL `UNION ALL` keyset cursor pagination. |
| `modules/assessment/*`, `modules/careplan/*`, `modules/reports/reports.router.ts` | **DEPRECATE** | Return `410 ENDPOINT_DEPRECATED` on `/api/v1/assessments/*` and `/api/v1/care-plans/*` (matching `/cognition/*`); remove `cognitive_assessments` query from `reports.router.ts:35-38`. |
| `jobs/queues.ts` | **UPDATE** | Reconcile `careRequestExpiryQueue` comment (`48h` vs `72h`) / schedule based on final expiry decision; add optional stale opportunity hygiene sweep if required. |
| `server.ts` | **UPDATE** | Mount new marketplace/caregiver-service routers; update `assessments` & `care-plans` deprecation status; review/keep `payments` disabled. |

### 1.3 Frontend Files Requiring Modification (`SureStep/src/`)

| File Path | Action | Scope of Change |
|---|---|---|
| **Types & Constants** | | |
| `src/types/care.types.ts`, `caregiverListing.types.ts`, `api.types.ts`, `navigation.types.ts` | **UPDATE** | Add Service, AvailabilitySlot, Requirement, Application, SavedOpportunity types; remove `patients_handled`, `emergency_response`, `can_assist_nearby`, `rating`, `is_verified`, clinical MMSE/baseline fields; add new routes; remove `CaregiverAssessment*`; fix `CareRequestsListScreen` params (`'PENDING' \| 'ALL'`). |
| `src/constants/caregiverDashboard.ts` (or new `src/constants/careTaxonomy.ts`) | **EXTRACT / EXPAND** | Single source of truth for Role, Capability, Specialization, Shift, and Transportation Mode ID<->Label maps across onboarding, filters, service editor, cards, and profile views. |
| **Services & Contexts** | | |
| `src/services/marketplaceService.ts` *(New)* | **ADD** | API client functions for caregiver services, availability, care requirements, opportunities, saved opportunities, applications, and `onboardFromMatch`. |
| `src/services/userService.ts`, `relationshipService.ts`, `careRequestService.ts`, `careCircleService.ts` | **UPDATE** | Remove `relationshipService.ts:28` fake `ratingCount` & `L51` fake `patientsHandled`; fix `careRequestService.ts:31-42` `parseCareRequestError`; add `getMyCaregiverProfile` & visibility toggle. |
| `src/services/assessmentService.ts`, `carePlanService.ts` | **DELETE** | Remove deprecated clinical API clients. |
| `src/context/CaregiverContext.tsx`, `NotificationContext.tsx`, `useCaregiverDashboard.ts` | **UPDATE** | Fix `NotificationContext.navigateSafely` deep-linking for care request & application notifications; add `care_request:*` & `marketplace:*` socket subscriptions in `useCaregiverDashboard`; support patient-scoped / multi-circle caregiver rosters. |
| **Screens & Components** | | |
| `src/screens/caregiver/CaregiverProfileEditScreen.tsx` | **UPDATE** | Migrate to `RoleUI`, support all `caregiver_profiles` fields + `transportation_mode` + `directory_visible_consent`, remove `patientsHandled`/`emergencyResponse`/`canAssistNearby`, fix numeric rate UX. |
| `src/screens/caregiver/CaregiverServicesScreen.tsx`, `CaregiverServiceEditorScreen.tsx`, `CaregiverAvailabilityScreen.tsx` | **ADD** | Caregiver **Earn** service listing management & weekly shift availability. |
| `src/screens/caregiver/CareOpportunitiesScreen.tsx`, `CareOpportunityDetailScreen.tsx`, `CaregiverApplicationsScreen.tsx` | **ADD** | Caregiver **Work** opportunity search, saved opportunities, applications & withdrawal. |
| `src/screens/caregiver/AddExistingClientScreen.tsx`, `CaregiverDashboardScreen.tsx`, `DashboardBottomBar.tsx`, `CaregiverPatientDetailScreen.tsx`, `DashboardHomeTab.tsx` | **UPDATE / ADD** | Caregiver **Grow** client onboarding + Work Hub reorganization; render notification badge on `DashboardBottomBar`; detach Care Plan & Assessment UI and hardcoded `'Dorothy Hargrove'` age (`L341-344`). |
| `src/screens/caregiver/CaregiverAssessmentScreen.tsx`, `CaregiverAssessmentViewScreen.tsx` | **DELETE** | Remove obsolete clinical screens and unregister from `CaregiverNavigator.tsx`. |
| `src/screens/patient/CareDiscoveryScreen.tsx`, `CaregiverProfileScreen.tsx`, `CaregiverDetailView.tsx`, `DiscoveryFilterModal.tsx`, `CaregiverCard.tsx`, `CareRequestScreen.tsx`, `PatientCareScreen.tsx` | **UPDATE** | Service-aware discovery, canonical ID filters, remove fake ratings/verified/SOS badge, guard `CaregiverProfileScreen` & `FamilyContext` usage, fix `CareRequestScreen` post-submit `'PENDING'` tab & local date picker. |
| `src/screens/family/FamilyCareScreen.tsx`, `CareRequestsListScreen.tsx`, `CareRequestDetailScreen.tsx`, `NotificationHistoryScreen.tsx`, `JoinCareCircleScreen.tsx` | **UPDATE** | Interactive care-team actions, Care Requirement entry points, `'CAREGIVER_INTERESTED'` / Circle onboarding CTA, multi-circle Caregiver join support, deep-linking. |
| `src/screens/shared/CareRequirementEditorScreen.tsx`, `CareRequirementsListScreen.tsx`, `CareRequirementDetailScreen.tsx` | **ADD** | Patient & Family **Post What You Need** + Applicant Recruitment Tracker (`SHORTLISTED`, `ACCEPTED` -> Circle onboarding). |

---

## 2. State Transition Summary

### 2.1 Caregiver Profile & Services Visibility
```
Draft Profile (directory_visible_consent = FALSE, 0 published services)
   │ [complete mandatory identity fields + consent + >=1 published service]
   ▼
Discoverable in Marketplace (is_published = TRUE)
   ├── [availability_status = PAUSED OR consent revoked] ──► Hidden from Public Search (active assignments unaffected)
   └── [service deleted/archived] ──────────────────────────► Service archived_at set (historical requests preserved)
```

### 2.2 Direct Care Request (Workflow A — Inbound)
```
PENDING (7-day TTL)
  ├── [Caregiver declines] ──────────────────────► DECLINED (terminal)
  ├── [Requester withdraws] ─────────────────────► WITHDRAWN (terminal)
  ├── [7 days elapsed on PENDING only] ──────────► EXPIRED (terminal)
  └── [Caregiver expresses interest] ────────────► CAREGIVER_INTERESTED (never auto-expires; phone revealed only with mutual consent; no PHI access)
        ├── [Requester withdraws] ───────────────► CANCELLED (terminal)
        └── [Owner / Manager confirms + Caregiver joins Circle & assigns Patient] ──► LINKED (creates ACTIVE caregiver_relationship + patient_assignments)
```

### 2.3 Care Requirement & Application (Workflow B — Outbound)
- **Requirement**: `OPEN` ↔ `PAUSED` → `FILLED` | `CLOSED` (cascades `SUBMITTED`/`SHORTLISTED` apps to `REQUIREMENT_CLOSED`).
- **Application**:
  `SUBMITTED` → `SHORTLISTED` (optional) → `ACCEPTED` (never auto-expires; creates/links `circle_invitation_id`; reveals phone only with explicit party consent; **no PHI access**) → `LINKED` (`onboard-from-match` creates `caregiver_relationships` + `patient_assignments`). Terminal branches: `REJECTED`, `WITHDRAWN`, `REQUIREMENT_CLOSED`.

### 2.4 Existing Client Onboarding (Workflow C — Grow)
```
Invite Generated (BYO_CLIENT Circle or Existing Family Circle)
  └── [Patient consent approved + Caregiver joins isolated Circle (restricted ownership if Caregiver-owned)]
        └──► care_circles + caregiver_relationships (source_type='BYO_CLIENT', status='ACTIVE') + patient_assignments
             └── [Optional safe ownership transfer to Family / self-managed Patient; termination via Notice or Owner]
```

---

## 3. Recommended Execution Sequence (CG-00 Completed Baseline -> CG-01 Phases)

### CG-00 Completed Foundation (Current `new-feature` Baseline)
1. **Fixed live backend bugs & security gaps**: `relationships.service.ts` (`cr.start_date` -> `cr.created_at`), `authenticate.ts` dev bypass (`hourly_rate`), `GET /profiles/caregiver/:id` explicit auth + strict allowlist (stripped `verification_notes` & `verification_status` exposure), `upsertFamilyProfile` error propagation & Zod validation, and `care-requests.service.ts` capacity double-counting + `daysOfWeek` (`0..6`).
2. **Disabled clinical & payment endpoints without deleting historical data**: `/assessments/*` & `/care-plans/*` now return `410 ENDPOINT_DEPRECATED`; `/reports/family-digest` no longer queries `cognitive_assessments`; all `/payments/*` routes stay disabled (`503` / `410`). Historical tables (`care_assessments`, `care_plans`, `cognitive_assessments`, `subscriptions`, `caregiver_payments`) remain intact.
3. **Removed clinical & fabricated frontend UI**: Removed `CaregiverAssessmentScreen`, `CaregiverAssessmentViewScreen`, `assessmentService`, `carePlanService`, Care Plan card on `DashboardHomeTab`, `'Dorothy Hargrove'` hardcoded age fallback, fabricated `patientsHandled` & `ratingCount = 1`, fixed `CareRequestScreen` (`initialTab: 'PENDING'`), `parseCareRequestError`, and unified canonical role/capability/specialization/shift identifiers (`careTaxonomy.ts`).

### Remaining Backend Hardening & Multi-Circle Preparation (Pre-Marketplace Migration)
1. Fix `discovery.service.ts` (`total` pagination past last page), `activity.service.ts` unified SQL keyset pagination, and `requireRelationship.ts` deterministic `ORDER BY`.
2. Add multi-circle caregiver isolation tests (`rel.circle_id === req.params.circleId`, restricted Caregiver-Owner checks, socket room & notification redaction isolation).

### Phase 2 — Database Migration `032_marketplace_foundation.sql` & Multi-Circle Caregivers
1. Execute migration `032` (additive changes only: `caregiver_profiles` columns including `directory_visible_consent` default `FALSE`, `caregiver_services`, `caregiver_availability_slots`, `care_requirements`, `care_applications`, `saved_opportunities`, `care_requests` contact-consent + 7-day `PENDING` expiry + linkage columns, `care_circles.origin_type`, `caregiver_relationships` provenance + `activated_at`).
2. Non-destructive SQL backfill: create **private draft** rows (`is_published = FALSE`) in `caregiver_services` and `caregiver_availability_slots` from existing `caregiver_profiles`, keeping `directory_visible_consent = FALSE` (never interpreting legacy `is_discoverable = TRUE` as publishing consent).
3. Lift single-circle limit for `CAREGIVER` role in `invitations.service.ts` & add `GET /care-circles/my-all`, while keeping `FAMILY` and `PATIENT` capped at 1 active Circle initially.

### Phase 3 — Marketplace Backend APIs (`modules/marketplace`, `care-requests`, `discovery`)
1. Implement `modules/marketplace` (Services CRUD, Availability CRUD, Requirements CRUD + PII filter, simplified read-only status for `ASSISTED` patients, Opportunities search/save, Applications & Recruitment workflow with explicit `contact_sharing_consent` gating).
2. Implement `POST /api/v1/care-circles/:circleId/caregivers/onboard-from-match` to connect both `care_requests` (`CAREGIVER_INTERESTED`) and `care_applications` (`ACCEPTED`) into Care Circle membership + `caregiver_relationships` + `patient_assignments` (never granting patient record access prior to linking).
3. Update `discovery.service.ts` to query published `caregiver_services` + consented `caregiver_profiles` + `caregiver_availability_slots` with canonical taxonomy filters; update `careRequestExpiryQueue` to 7-day TTL on `PENDING` only.
4. Add marketplace notifications (`CARE_APPLICATION_*`, `CAREGIVER_NOTICE_STARTED`) and targeted Socket.IO events.

### Phase 4 — Remaining Discovery & Notification UX Cleanup
1. Upgrade `CareDiscoveryScreen`, `DiscoveryFilterModal`, and `CaregiverProfileEditScreen` to RoleUI, fix `'Bengaluru'` empty-city fallback, and implement `NotificationContext` deep-linking for care-request & application notifications.

### Phase 5 — Frontend Marketplace Part 3 (Earn, Work, Grow UI & Verification)
1. Ship Caregiver **Earn** screens (`CaregiverServicesScreen`, `CaregiverServiceEditorScreen`, `CaregiverAvailabilityScreen`), **Work** screens (`CareOpportunitiesScreen`, `CareOpportunityDetailScreen`, `CaregiverApplicationsScreen`), and **Grow** flow (`AddExistingClientScreen` / multi-circle join + safe ownership handoff).
2. Ship Patient & Family **Post What You Need** (`CareRequirementEditorScreen`, `CareRequirementsListScreen`, `CareRequirementDetailScreen`), simplified read-only status banner for `ASSISTED` patients, and service-aware `CaregiverProfileScreen` / `CareDiscoveryScreen`.
3. Add live PostgreSQL + API E2E tests and frontend TypeScript/contract regression tests covering all three workflows and cross-family isolation.

---

## 4. Approved Policy Baseline (Signed-Off Directions)

All 9 policy directions are incorporated cleanly into [MARKETPLACE_REQUIREMENTS.md §6](./MARKETPLACE_REQUIREMENTS.md#6-approved-marketplace-policy-revisions-superseding-earlier-open-decisions):
1. `PENDING` direct requests expire after **7 days**; accepted/interested requests never auto-expire.
2. Caregivers may join **multiple isolated Care Circles** in CG-01 (unchanged in CG-00).
3. Family and patient Circle limits stay at **1 active Circle** initially.
4. Caregiver-owned client Circles enforce restricted ownership, patient consent, safe ownership transfer, and relationship termination.
5. `ASSISTED` patients receive simplified non-actionable recruitment status.
6. Phone numbers require both mutual interest **and explicit contact-sharing consent**.
7. Existing `is_discoverable` defaults backfill **private draft** services (`is_published = FALSE`, `directory_visible_consent = FALSE`).
8. Recruitment confirmation never grants patient record access.
9. Historical clinical and payment records remain preserved in PostgreSQL.
