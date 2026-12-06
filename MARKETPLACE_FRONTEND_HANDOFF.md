# SureStep CG-01 — Marketplace Frontend Handoff Guide

**Branch Scope**: `new-feature` (`surestep-backend` -> `SureStep`)  
**Migration Head**: `032_marketplace_foundation.sql` (exported in handoff bundle)  
**Taxonomy Sources**:
- Backend: `surestep-backend/shared/constants/careTaxonomy.ts`, `surestep-backend/shared/constants/care.constants.ts`
- Frontend: `SureStep/src/constants/careTaxonomy.ts`, `SureStep/src/types/care.types.ts`

This document accompanies `MARKETPLACE_API_CONTRACTS.md` with **exact TypeScript DTOs**, **sample success & error responses**, and the **screen-to-endpoint mapping** for Phase 2 UI implementation. No frontend screens were redesigned during CG-01.

---

## 1. Exact Request & Response DTOs

```ts
// ─── Standard Response Envelope ───────────────────────────────────────────────

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

export interface ApiErrorEnvelope {
  success: false;
  data: null;
  error: {
    code: string;
    message: string;
  };
}

// ─── Canonical Enums & Taxonomy IDs ───────────────────────────────────────────

export type CanonicalProfessionalRole =
  | 'DEMENTIA_SPECIALIST'
  | 'GERIATRIC_CAREGIVER'
  | 'NURSE_CLINICAL'
  | 'GENERAL_CAREGIVER'
  | 'PALLIATIVE_CARE'
  | 'COMPANION'
  | 'OTHER';

export type CanonicalShift =
  | 'DAY_SHIFT'
  | 'EVENING_SHIFT'
  | 'OVERNIGHT'
  | 'LIVE_IN'
  | 'WEEKEND'
  | 'FULL_TIME'
  | 'PART_TIME'
  | 'RESPITE'
  | 'ON_CALL';

export type CanonicalCapability =
  | 'hygiene_bathing'
  | 'mobility_transfers'
  | 'medication_prompts'
  | 'meal_prep_feeding'
  | 'wandering_prevention'
  | 'behavioral_reassurance'
  | 'cognitive_stimulation'
  | 'bedridden_care'
  | 'incontinence_care'
  | 'vitals_monitoring';

export type SupportNeed =
  | 'memory_prompts'
  | 'mobility_aid'
  | 'sundowning_support'
  | 'wandering_risk'
  | 'daily_routines'
  | 'companionship'
  | 'meal_assistance'
  | 'overnight_monitoring'
  | 'post_hospital_recovery';

export type TransportationMode = 'OWN_VEHICLE' | 'PUBLIC_TRANSPORT' | 'NONE';
export type AvailabilityStatus = 'AVAILABLE' | 'LIMITED' | 'PAUSED';
export type CareRateType = 'HOURLY' | 'DAILY';
export type CareScheduleType = 'RECURRING' | 'DATE_RANGE' | 'FLEXIBLE' | 'ONE_TIME';
export type RequirementStatus = 'DRAFT' | 'OPEN' | 'PAUSED' | 'FILLED' | 'CLOSED';
export type ReportTargetType = 'CAREGIVER_PROFILE' | 'CAREGIVER_SERVICE' | 'CARE_REQUIREMENT';
export type ReportReasonCode =
  | 'CONTAINS_CONTACT_INFO'
  | 'CONTAINS_PII_PHI'
  | 'SPAM_SCAM'
  | 'INAPPROPRIATE_CONTENT'
  | 'MISLEADING_CLAIMS'
  | 'OTHER';

// ─── Caregiver Self Profile & Readiness ───────────────────────────────────────

export interface CaregiverReadinessDTO {
  isEligibleForDirectory: boolean;
  profileComplete: boolean;
  hasPublishedService: boolean;
  publishedServicesCount: number;
  missingRequirements: string[];
}

export interface CaregiverSelfProfileDTO {
  userId: string;
  name: string;
  photoUrl: string | null;
  city: string | null;
  preferredLanguage: string;
  headline: string | null;
  professionalRole: CanonicalProfessionalRole | string | null;
  yearsOfExperience: number;
  dementiaExperienceYears: number;
  hasDementiaTraining: boolean;
  careCapabilities: string[];
  specializations: string[];
  qualifications: Array<{
    title: string;
    issuer?: string;
    year?: number;
    credentialSource: 'SELF_REPORTED';
    verified: false;
  }>;
  languagesSpoken: string[];
  availabilityTypes: string[];
  transportationMode: TransportationMode | null; // null = unspecified, distinct from 'NONE'
  availabilityStatus: AvailabilityStatus | null; // null = not yet specified
  scheduleTimezone: string;
  serviceCity: string | null;
  serviceRadiusKm: number;
  maxPatients: number;
  bio: string | null;
  directoryVisibleConsent: boolean;
  directoryConsentAt: string | null;
  publicationReviewStatus: 'ACTIVE' | 'FLAGGED' | 'UNDER_REVIEW' | 'SUSPENDED';
  qualification_source: 'SELF_REPORTED';
  updated_at: string;
}

export interface CaregiverVisibilityPatchRequest {
  directoryVisibleConsent?: boolean;
  availabilityStatus?: AvailabilityStatus | null;
}

// ─── Caregiver Services ───────────────────────────────────────────────────────

export interface CaregiverServiceUpsertRequest {
  title?: string | null;
  serviceRole?: CanonicalProfessionalRole | null;
  summary?: string | null;
  capabilities?: CanonicalCapability[];
  specializations?: string[];
  scheduleTypes?: CareScheduleType[];
  supportedShifts?: CanonicalShift[];
  rateType?: CareRateType | null;
  rateAmountInr?: number | null;
  secondaryRateType?: CareRateType | null;
  secondaryRateAmountInr?: number | null;
  serviceCity?: string | null;
  serviceRadiusKm?: number | null;
  isPublished?: boolean;
}

export interface CaregiverServiceDTO {
  id: string;
  caregiverId: string;
  title: string | null;
  serviceRole: CanonicalProfessionalRole | string | null;
  summary: string | null;
  capabilities: CanonicalCapability[];
  specializations: string[];
  scheduleTypes: CareScheduleType[];
  supportedShifts: CanonicalShift[];
  rateType: CareRateType | null;
  rateAmountInr: number | null;
  secondaryRateType: CareRateType | null;
  secondaryRateAmountInr: number | null;
  hourlyRateInr: number | null;
  dailyRateInr: number | null;
  serviceCity: string | null;
  serviceRadiusKm: number | null;
  isPublished: boolean;
  publishedAt: string | null;
  publicationReviewStatus: string;
  archivedAt: string | null;
  isReadyToPublish: boolean;
  missingPublishFields: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CaregiverServicePublicDTO {
  serviceId: string;
  caregiverId: string;
  title: string;
  serviceRole: string;
  summary: string;
  capabilities: CanonicalCapability[];
  specializations: string[];
  scheduleTypes: CareScheduleType[];
  supportedShifts: CanonicalShift[];
  rateType: CareRateType;
  rateAmountInr: number;
  secondaryRateType: CareRateType | null;
  secondaryRateAmountInr: number | null;
  hourlyRateInr: number | null;
  dailyRateInr: number | null;
  serviceCity: string;
  serviceRadiusKm: number;
  publishedAt: string | null;
}

// ─── Structured Weekly Availability ───────────────────────────────────────────

export interface AvailabilitySlotInput {
  dayOfWeek: number; // 0 (Sun) .. 6 (Sat)
  shiftCode: CanonicalShift;
  startTimeLocal?: string | null; // HH:MM or HH:MM:SS
  endTimeLocal?: string | null;
  spansMidnight?: boolean;
  isActive?: boolean;
}

export interface PutAvailabilityRequest {
  availabilityStatus?: AvailabilityStatus | null;
  scheduleTimezone?: string;
  slots: AvailabilitySlotInput[];
}

export interface AvailabilitySlotDTO {
  id: string;
  dayOfWeek: number;
  shiftCode: CanonicalShift;
  startTimeLocal: string | null;
  endTimeLocal: string | null;
  spansMidnight: boolean;
  timezone: string;
  isActive: boolean;
}

export interface CaregiverAvailabilityDTO {
  availabilityStatus: AvailabilityStatus | null;
  scheduleTimezone: string;
  isBookingSchedule: false;
  slots: AvailabilitySlotDTO[];
}

// ─── Care Requirements & Opportunities ────────────────────────────────────────

export interface CareRequirementUpsertRequest {
  patientId?: string;
  title?: string | null;
  careSummary?: string | null;
  city?: string | null;
  generalArea?: string | null;
  preferredRole?: CanonicalProfessionalRole | null;
  dementiaExperienceRequired?: boolean;
  supportNeeds?: SupportNeed[];
  scheduleType?: CareScheduleType | null;
  requestedShifts?: CanonicalShift[] | null;
  daysOfWeek?: number[] | null;
  startDate?: string | null; // YYYY-MM-DD
  endDate?: string | null;   // YYYY-MM-DD
  scheduleTimezone?: string;
  requiredCapabilities?: CanonicalCapability[];
  preferredLanguages?: string[];
  budgetType?: CareRateType | null;
  budgetMinInr?: number | null;
  budgetMaxInr?: number | null;
  status?: 'DRAFT' | 'OPEN' | 'PAUSED';
  publicVisibilityConsent?: boolean;
}

export interface CareRequirementOwnerDTO {
  id: string;
  patientId: string;
  circleId: string | null;
  postedBy: string;
  title: string | null;
  careSummary: string | null;
  city: string | null;
  generalArea: string | null;
  preferredRole: string | null;
  dementiaExperienceRequired: boolean;
  supportNeeds: SupportNeed[];
  scheduleType: CareScheduleType | null;
  requestedShifts: CanonicalShift[] | null;
  daysOfWeek: number[] | null;
  startDate: string | null;
  endDate: string | null;
  scheduleTimezone: string;
  requiredCapabilities: CanonicalCapability[];
  preferredLanguages: string[];
  budgetType: CareRateType | null;
  budgetMinInr: number | null;
  budgetMaxInr: number | null;
  status: RequirementStatus;
  publicVisibilityConsent: boolean;
  consentGrantedAt: string | null;
  publicationReviewStatus: string;
  closedReason: string | null;
  closedAt: string | null;
  isReadyToPublish: boolean;
  missingPublishFields: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AssistedRecruitmentStatusDTO {
  mode: 'ASSISTED_READ_ONLY';
  recruitmentStatus: {
    hasActiveSearch: boolean;
    openRequirementsCount: number;
    pausedRequirementsCount: number;
    statusLabel: string;
  };
  requirements: [];
}

export interface OpportunityPublicDTO {
  requirementId: string;
  title: string;
  careSummary: string;
  city: string;
  generalArea: string | null;
  preferredRole: string | null;
  dementiaExperienceRequired: boolean;
  supportNeeds: SupportNeed[];
  scheduleType: CareScheduleType;
  requestedShifts: CanonicalShift[] | null;
  daysOfWeek: number[] | null;
  startDate: string | null;
  endDate: string | null;
  scheduleTimezone: string;
  requiredCapabilities: CanonicalCapability[];
  preferredLanguages: string[];
  budgetType: CareRateType;
  budgetMinInr: number | null;
  budgetMaxInr: number;
  status: 'OPEN';
  requesterDisplayLabel: 'Family Care Circle' | 'Care Seeker';
  isSaved: boolean;
  createdAt: string;
  updatedAt: string;
}
```

---

## 2. Sample Success & Error Responses per Endpoint

### `GET /api/v1/profiles/caregiver/me`
- **200 OK**: `{ "success": true, "data": { "profile": { ... }, "services": [...], "availability": { ... }, "availabilitySlots": [...], "readiness": { "isEligibleForDirectory": false, "profileComplete": true, "hasPublishedService": false, "publishedServicesCount": 0, "missingRequirements": ["DIRECTORY_CONSENT", "PUBLISHED_SERVICE"] } } }`
- **403 Forbidden**: `{ "success": false, "data": null, "error": { "code": "ROLE_NOT_PERMITTED", "message": "Only caregivers can access self caregiver profile" } }`

### `PUT /api/v1/profiles/caregiver`
- **200 OK**: `{ "success": true, "data": { "profile": { "userId": "...", "directoryVisibleConsent": true, "transportationMode": "NONE", "availabilityStatus": "AVAILABLE", "readiness": { ... } } } }`
- **422 Incomplete Profile Consent**: `{ "success": false, "data": null, "error": { "code": "INCOMPLETE_DISCOVERY_PROFILE", "message": "Cannot enable directory visibility consent until mandatory profile fields are completed: BIO_MIN_20_CHARS, LANGUAGES_SPOKEN" } }`
- **422 Tampered/Retired Field**: `{ "success": false, "data": null, "error": { "code": "INVALID_PROFILE_FIELDS", "message": "Protected or retired fields cannot be set by caregiver clients: is_verified, patients_handled" } }`

### `PATCH /api/v1/profiles/caregiver/visibility`
- **200 OK**: `{ "success": true, "data": { "directoryVisibleConsent": false, "directoryConsentAt": "2026-12-03T08:15:00.000Z", "availabilityStatus": "AVAILABLE", "publishedServicesCount": 1, "readiness": { "isEligibleForDirectory": false, "missingRequirements": ["DIRECTORY_CONSENT"] } } }`
- **403 Under Review**: `{ "success": false, "data": null, "error": { "code": "PROFILE_UNDER_REVIEW", "message": "Profile is currently under review and cannot be made public" } }`

### `GET /api/v1/caregiver/services/me` / `POST /api/v1/caregiver/services` / `PATCH` / `POST .../publish` / `DELETE`
- **201 Created (Private Draft)**: `{ "success": true, "data": { "service": { "id": "...", "title": "Draft Evening Support", "isPublished": false, "isReadyToPublish": false, "missingPublishFields": ["serviceRole", "summary", "capabilities", "scheduleTypes", "supportedShifts", "rate", "serviceCity", "serviceRadiusKm"] } } }`
- **409 Missing Consent**: `{ "success": false, "data": null, "error": { "code": "CONSENT_REQUIRED", "message": "Enable explicit directory visibility consent before publishing a service listing" } }`
- **422 Over Limit**: `{ "success": false, "data": null, "error": { "code": "MAX_SERVICES_EXCEEDED", "message": "You can have at most 10 active service listings" } }`
- **422 Prohibited Text**: `{ "success": false, "data": null, "error": { "code": "LISTING_CONTAINS_PROHIBITED_CONTENT", "message": "summary must not contain phone numbers or direct contact digits..." } }`
- **200 Soft-Archive**: `{ "success": true, "data": { "archived": true, "serviceId": "..." } }`

### `GET /api/v1/caregiver/availability/me` & `PUT /api/v1/caregiver/availability/me`
- **200 OK**: `{ "success": true, "data": { "availability": { "availabilityStatus": "AVAILABLE", "scheduleTimezone": "Asia/Kolkata", "isBookingSchedule": false, "slots": [{ "id": "...", "dayOfWeek": 1, "shiftCode": "OVERNIGHT", "startTimeLocal": "22:00:00", "endTimeLocal": "06:00:00", "spansMidnight": true, "timezone": "Asia/Kolkata", "isActive": true }] } } }`
- **422 Overlap**: `{ "success": false, "data": null, "error": { "code": "AVAILABILITY_OVERLAP", "message": "Overlapping timed availability windows detected between 6/OVERNIGHT and 0/DAY_SHIFT" } }`
- **422 Bad Time Range**: `{ "success": false, "data": null, "error": { "code": "INVALID_TIME_RANGE", "message": "endTimeLocal (09:00:00) cannot be earlier than startTimeLocal (17:00:00) for DAY_SHIFT" } }`

### `GET /api/v1/care/discovery/services` & `/care/discovery/caregivers` & `/care/discovery/caregivers/:id`
- **200 OK (`/services`, including page > totalPages)**:
  ```json
  {
    "success": true,
    "data": {
      "services": [],
      "pagination": { "total": 12, "page": 5, "limit": 5, "totalPages": 3, "hasMore": false }
    }
  }
  ```
- **403 Assisted Patient**: `{ "success": false, "data": null, "error": { "code": "DISCOVERY_MANAGED_BY_FAMILY", "message": "Caregiver discovery for this patient is currently managed by their care circle." } }`
- **404 Unconsented / No Published Service**: `{ "success": false, "data": null, "error": { "code": "NOT_FOUND", "message": "Caregiver profile not found or not discoverable" } }`

### `POST /api/v1/marketplace/requirements` / `GET .../my` / `PATCH` / `POST .../publish|pause|close`
- **201 Draft**: `{ "success": true, "data": { "requirement": { "id": "...", "status": "DRAFT", "publicVisibilityConsent": false, "isReadyToPublish": false, "missingPublishFields": [...] } } }`
- **200 Assisted `/my`**: `{ "success": true, "data": { "mode": "ASSISTED_READ_ONLY", "recruitmentStatus": { "hasActiveSearch": true, "openRequirementsCount": 1, "pausedRequirementsCount": 0, "statusLabel": "Your family care circle is currently looking for a caregiver." }, "requirements": [] } }`
- **403 Permission Missing**: `{ "success": false, "data": null, "error": { "code": "SEARCH_REQUEST_CAREGIVERS_PERMISSION_REQUIRED", "message": "You require the \"Search/Request Caregivers\" permission in the patient's Care Circle to manage care requirements" } }`
- **422 PII Blocked**: `{ "success": false, "data": null, "error": { "code": "REQUIREMENT_CONTAINS_CONTACT_INFO", "message": "title must not contain phone numbers or direct contact digits..." } }`

### `GET /api/v1/marketplace/opportunities` / `/saved` / `/:id` / `POST|DELETE /:id/save` & `POST /reports`
- **200 Opportunities Search**: `{ "success": true, "data": { "opportunities": [ { "requirementId": "...", "title": "...", "careSummary": "...", "city": "Bengaluru", "generalArea": "Indiranagar", "budgetType": "HOURLY", "budgetMinInr": 350, "budgetMaxInr": 450, "requesterDisplayLabel": "Family Care Circle", "isSaved": true } ], "pagination": { "total": 1, "page": 1, "limit": 20, "totalPages": 1, "hasMore": false } } }`
- **422 Missing budgetType for Rate Filter/Sort**: `{ "success": false, "data": null, "error": { "code": "BUDGET_TYPE_REQUIRED_FOR_RATE_SORT", "message": "budgetType (HOURLY or DAILY) is required when sorting opportunities by rate" } }`
- **404 Hidden/Paused/Revoked Opportunity**: `{ "success": false, "data": null, "error": { "code": "NOT_FOUND", "message": "Care opportunity not found or no longer available" } }`
- **201 Abuse Report**: `{ "success": true, "data": { "report": { "id": "...", "targetType": "CAREGIVER_SERVICE", "targetId": "...", "reasonCode": "MISLEADING_CLAIMS", "status": "OPEN" }, "escalatedToReview": false } }`
- **409 Duplicate Report**: `{ "success": false, "data": null, "error": { "code": "ALREADY_REPORTED", "message": "You have already submitted a report for this listing" } }`

---

## 3. Screen-to-Endpoint Mapping (Frontend Roadmap)

| Role | Screen (Existing or Planned) | Endpoints Consumed |
|---|---|---|
| Caregiver | `CaregiverProfileEditScreen` | `GET /profiles/caregiver/me`, `PUT /profiles/caregiver`, `PATCH /profiles/caregiver/visibility` |
| Caregiver | `CaregiverServicesScreen` *(CG-02 UI)* | `GET /caregiver/services/me`, `POST /caregiver/services/:id/publish`, `DELETE /caregiver/services/:id`, `PATCH /profiles/caregiver/visibility` |
| Caregiver | `CaregiverServiceEditorScreen` *(CG-02 UI)* | `POST /caregiver/services`, `GET /caregiver/services/:id`, `PATCH /caregiver/services/:id` |
| Caregiver | `CaregiverAvailabilityScreen` *(CG-02 UI)* | `GET /caregiver/availability/me`, `PUT /caregiver/availability/me` |
| Caregiver | `CareOpportunitiesScreen` *(CG-02 UI)* | `GET /marketplace/opportunities`, `GET /marketplace/opportunities/saved`, `POST/DELETE /marketplace/opportunities/:id/save` |
| Caregiver | `CareOpportunityDetailScreen` *(CG-02 UI)* | `GET /marketplace/opportunities/:id`, `POST/DELETE /marketplace/opportunities/:id/save`, `POST /marketplace/reports` |
| Patient (`SELF`) / Family (`Search/Request Caregivers`) | `CareDiscoveryScreen` | `GET /care/discovery/services`, `GET /care/discovery/caregivers` |
| Patient (`SELF`) / Family (`Search/Request Caregivers`) | `CaregiverProfileScreen` | `GET /care/discovery/caregivers/:caregiverId`, `POST /marketplace/reports` |
| Patient (`ASSISTED`) | `PatientCareScreen` | `GET /marketplace/requirements/my` (renders `mode: "ASSISTED_READ_ONLY"` simplified status only) |
| Patient (`SELF`) / Family (`Search/Request Caregivers`) | `CareRequirementsListScreen` *(CG-02 UI)* | `GET /marketplace/requirements/my`, `POST /marketplace/requirements/:id/pause`, `POST /marketplace/requirements/:id/close` |
| Patient (`SELF`) / Family (`Search/Request Caregivers`) | `CareRequirementEditorScreen` *(CG-02 UI)* | `POST /marketplace/requirements`, `PATCH /marketplace/requirements/:id`, `POST /marketplace/requirements/:id/publish` |
| Patient (`SELF`) / Family (`Search/Request Caregivers`) | `CareRequestScreen` | `POST /care-requests` (existing direct-care compatibility preserved) |
