# SureStep CG-01 — Marketplace API Contracts (Authoritative Backend Specification)

**Branch Scope**: `new-feature` (`surestep-backend`)  
**API Base**: `/api/v1` (all routes require `authenticate` Bearer Firebase ID token)  
**Standard Envelope**:
- **Success**: `{ "success": true, "data": { ... } }`
- **Error**: `{ "success": false, "data": null, "error": { "code": "ERROR_CODE", "message": "..." } }`  
  *(Matches `shared/utils/response.ts` and `CareRequestScreen` / `careRequestService.parseCareRequestError`.)*

**CG-01 vs CG-02 Scope Note**:
- **Implemented in CG-01**: Profile readiness & explicit visibility consent (`GET /profiles/caregiver/me`, `PUT /profiles/caregiver`, `PATCH /profiles/caregiver/visibility`, `GET /profiles/caregiver/:id`), Multi-service listings (`/caregiver/services/*`), Structured weekly availability (`/caregiver/availability/me`), Care requirements (`/marketplace/requirements/*`), Opportunities & bookmarks (`/marketplace/opportunities/*`), Abuse reporting (`/marketplace/reports`), and Service-aware discovery (`/care/discovery/services`, `/care/discovery/caregivers`, `/care/discovery/caregivers/:id`, `/relationships/caregivers/search`).
- **Deferred to CG-02/CG-03**: Care applications (`/marketplace/opportunities/:id/applications`, `/applications/*`), Hiring confirmation (`onboard-from-match`), Care Circle multi-circle relaxation for `CAREGIVER`, Care Circle ownership transfer, and Existing-Client onboarding workflows.

---

## 1. Caregiver Profile Visibility & Readiness

### `GET /api/v1/profiles/caregiver/me` *(CG-01 Implemented)*
- **Roles**: `CAREGIVER`
- **Response (`200`)**:
  ```json
  {
    "success": true,
    "data": {
      "profile": {
        "userId": "uuid",
        "name": "Nurse Kavya",
        "photoUrl": null,
        "city": "Bengaluru",
        "preferredLanguage": "en",
        "headline": "Calm Alzheimer and morning routine nurse",
        "professionalRole": "NURSE_CLINICAL",
        "yearsOfExperience": 8,
        "dementiaExperienceYears": 5,
        "hasDementiaTraining": true,
        "careCapabilities": ["medication_prompts", "mobility_transfers"],
        "specializations": ["alzheimers"],
        "qualifications": [{ "title": "Geriatric Care Certificate", "credentialSource": "SELF_REPORTED", "verified": false }],
        "languagesSpoken": ["en", "kn"],
        "availabilityTypes": ["DAY_SHIFT", "OVERNIGHT"],
        "transportationMode": null,
        "availabilityStatus": null,
        "scheduleTimezone": "Asia/Kolkata",
        "serviceCity": "Bengaluru",
        "serviceRadiusKm": 15,
        "maxPatients": 3,
        "bio": "8 years supporting elders living with dementia in Bengaluru.",
        "directoryVisibleConsent": false,
        "directoryConsentAt": null,
        "publicationReviewStatus": "ACTIVE",
        "qualification_source": "SELF_REPORTED",
        "updated_at": "2026-12-03T08:00:00.000Z"
      },
      "services": [],
      "availability": {
        "availabilityStatus": null,
        "scheduleTimezone": "Asia/Kolkata",
        "isBookingSchedule": false,
        "slots": []
      },
      "availabilitySlots": [],
      "readiness": {
        "isEligibleForDirectory": false,
        "profileComplete": true,
        "hasPublishedService": false,
        "publishedServicesCount": 0,
        "missingRequirements": ["DIRECTORY_CONSENT", "PUBLISHED_SERVICE"]
      }
    }
  }
  ```
  *Notice*: `transportationMode` defaults to `null` (unspecified, distinct from `'NONE'`), `availabilityStatus` defaults to `null` (never auto-marked `'AVAILABLE'`), and `directoryVisibleConsent` defaults to `false`.

### `PUT /api/v1/profiles/caregiver` *(CG-01 Updated)*
- **Roles**: `CAREGIVER`
- **Request Body**:
  ```json
  {
    "professional_role": "NURSE_CLINICAL",
    "headline": "Calm Alzheimer and morning routine nurse",
    "bio": "8 years supporting elders living with dementia in Bengaluru.",
    "years_of_experience": 8,
    "dementia_experience_years": 5,
    "has_dementia_training": true,
    "specializations": ["alzheimers"],
    "languages_spoken": ["en", "kn"],
    "service_city": "Bengaluru",
    "service_radius_km": 15,
    "max_patients": 3,
    "transportation_mode": "OWN_VEHICLE",
    "availability_status": "AVAILABLE",
    "schedule_timezone": "Asia/Kolkata",
    "care_capabilities": ["medication_prompts", "mobility_transfers"],
    "qualifications": [{ "title": "B.Sc. Nursing", "issuer": "RGUHS", "year": 2018 }],
    "directory_visible_consent": true
  }
  ```
- **Invariants & Errors**:
  - Rejects legacy `is_discoverable` as proof of consent (`directory_visible_consent` must be explicitly sent).
  - Rejects client writes to `is_verified`, `verification_status`, `verification_notes`, `rating`, `rating_count`, `patients_handled`, `emergency_response`, `can_assist_nearby` -> `422 INVALID_PROFILE_FIELDS`.
  - Rejects rates `<= 0` or `> 100000`, invalid timezone, or `dementia_experience_years > years_of_experience` -> `422 VALIDATION_ERROR`.
  - Setting `directory_visible_consent = true` before completing `(name, professional_role, bio >= 20 chars, service_city, languages_spoken >= 1)` -> `422 INCOMPLETE_DISCOVERY_PROFILE`.
  - Scans `headline` and `bio` against phone numbers, emails, URLs, and street addresses -> `422 LISTING_CONTAINS_PROHIBITED_CONTENT`.

### `PATCH /api/v1/profiles/caregiver/visibility` *(CG-01 Implemented)*
- **Roles**: `CAREGIVER`
- **Request**: `{ "directoryVisibleConsent": true, "availabilityStatus": "AVAILABLE" }` *(snake_case also accepted)*
- **Response (`200`)**:
  ```json
  {
    "success": true,
    "data": {
      "directoryVisibleConsent": true,
      "directoryConsentAt": "2026-12-03T08:15:00.000Z",
      "availabilityStatus": "AVAILABLE",
      "publishedServicesCount": 1,
      "readiness": {
        "isEligibleForDirectory": true,
        "profileComplete": true,
        "hasPublishedService": true,
        "publishedServicesCount": 1,
        "missingRequirements": []
      }
    }
  }
  ```
- **Errors**: `422 INCOMPLETE_DISCOVERY_PROFILE`, `403 PROFILE_UNDER_REVIEW`. Setting `directoryVisibleConsent: false` immediately removes the caregiver and all services from public discovery while leaving active Care Circles untouched.

### `GET /api/v1/profiles/caregiver/:id` & `/api/v1/users/caregiver/:id` *(Hardened)*
- Enforces caller auth (self `'CAREGIVER'`, active shared Care Circle member/patient, OR `validateDiscoveryAccess`).
- For non-self, non-Circle callers: requires `directory_visible_consent = TRUE`, `availability_status IS DISTINCT FROM 'PAUSED'`, `publication_review_status = 'ACTIVE'`, and `>= 1` published non-archived service (`404 NOT_FOUND` otherwise).
- Peer `CAREGIVER` callers receive `403 ROLE_NOT_PERMITTED`.

---

## 2. Caregiver Service Listings (`/api/v1/caregiver/services`)

All routes require `CAREGIVER` role and enforce `caregiver_id = req.user.id`. Maximum **10** active non-archived services per caregiver (enforced transactionally under concurrency).

| Method & Path | Purpose | Notes |
|---|---|---|
| `GET /api/v1/caregiver/services/me` | List own services (`?includeArchived=false`) | Returns drafts, published, & optionally archived |
| `POST /api/v1/caregiver/services` | Create private draft (`isPublished: false`) or published listing | Incomplete drafts allowed before publication |
| `GET /api/v1/caregiver/services/:serviceId` | Get own service detail | `403 FORBIDDEN` if not owner |
| `PATCH /api/v1/caregiver/services/:serviceId` | Update own service | Scans text & enforces publish rules if `isPublished=true` |
| `POST /api/v1/caregiver/services/:serviceId/publish` | Toggle `{ "isPublished": boolean }` | Checks `409 CONSENT_REQUIRED`, `422 INCOMPLETE_SERVICE_LISTING` |
| `DELETE /api/v1/caregiver/services/:serviceId` | Soft-archive (`archived_at = NOW()`, `is_published = FALSE`) | Frees 1 active service slot cleanly |

- **Incomplete Draft Example (`201`)**: `{ "title": "Draft Evening Care", "isPublished": false }` succeeds without rates/summary/city and returns `isReadyToPublish: false`, `missingPublishFields: ["serviceRole", "summary", "capabilities", "scheduleTypes", "supportedShifts", "rate", "serviceCity", "serviceRadiusKm"]`.
- **Full Publish Error Cases**:
  - `409 CONSENT_REQUIRED` if `directory_visible_consent = false`
  - `422 INCOMPLETE_SERVICE_LISTING` if mandatory publish fields are incomplete
  - `422 LISTING_CONTAINS_PROHIBITED_CONTENT` if phone/email/URL/address detected
  - `422 MAX_SERVICES_EXCEEDED` on `> 10` concurrent active services
  - `403 LISTING_UNDER_REVIEW` if flagged/suspended

---

## 3. Caregiver Structured Weekly Availability (`/api/v1/caregiver/availability`)

| Method & Path | Roles | Purpose |
|---|---|---|
| `GET /api/v1/caregiver/availability/me` | `CAREGIVER` | Returns `{ availability: { availabilityStatus, scheduleTimezone, isBookingSchedule: false, slots } }` |
| `PUT /api/v1/caregiver/availability/me` | `CAREGIVER` | Atomic replace `{ scheduleTimezone?, availabilityStatus?, slots: [...] }` |

- **Timezone & Overnight Shift Rules**:
  - `scheduleTimezone`: valid IANA timezone (default `'Asia/Kolkata'`).
  - `dayOfWeek`: `0` (Sun) .. `6` (Sat).
  - Overnight wraparound (`endTimeLocal < startTimeLocal`) is permitted ONLY for overnight-capable shifts (`OVERNIGHT`, `EVENING_SHIFT`, `LIVE_IN`, `ON_CALL`, `RESPITE`), automatically marks `spansMidnight = true`, and wraps spillover `[00:00, endTimeLocal)` into `(dayOfWeek + 1) % 7` when detecting weekly overlaps.
  - Rejects `422 INVALID_TIME_RANGE` (missing pair, equal times, invalid daytime reversal) and `422 AVAILABILITY_OVERLAP` (same `(dayOfWeek, shiftCode)` or overlapping 7-day time intervals).
  - Never auto-marks `availabilityStatus` as `'AVAILABLE'` and never preselects slots. Always flags `isBookingSchedule: false` (non-booking preference).

---

## 4. Service-Aware Caregiver Discovery (`/api/v1/care/discovery/*` & Legacy Alias)

Roles: `PATIENT` (`can_find_caregivers = TRUE`) or `FAMILY` (`targetPatientId` required + Circle Owner or `'Search/Request Caregivers'`).

- **`GET /api/v1/care/discovery/services`** -> `{ services: ServiceDiscoveryResult[], pagination }`
- **`GET /api/v1/care/discovery/caregivers`** -> `{ caregivers: CaregiverSearchResult[], pagination }`
- **`GET /api/v1/care/discovery/caregivers/:caregiverId`** -> `{ caregiver: CaregiverDetailedProfile }`
- **`GET /api/v1/relationships/caregivers/search`** *(Hardened legacy alias; accepts `query` and `targetPatientId`)*

**Privacy & Filtering Invariants**:
1. Requires `u.is_active = TRUE`, `u.deleted_at IS NULL`, `cp.directory_visible_consent = TRUE`, `cp.availability_status IS DISTINCT FROM 'PAUSED'`, `cp.publication_review_status = 'ACTIVE'`, and `>= 1` published, non-archived, review-clean `caregiver_services` row matching ALL active service predicates (`role`, `capabilities`, `specializations`, `availability`, `city`, `maxHourlyRate`, `maxDailyRate`).
2. `maxHourlyRate` checks strictly `HOURLY` rates; `maxDailyRate` checks strictly `DAILY` rates. `HOURLY` and `DAILY` amounts are never compared as equivalent quantities.
3. Dedicated `COUNT(*)` query guarantees accurate `pagination.total`, `totalPages`, and `hasMore` even when `page > totalPages`.
4. Never exposes `phone`, `email`, `firebase_uid`, `rating`, `ratingCount`, `isVerified`, `verificationStatus`, or `verification_notes`. All qualifications are returned with `credentialSource: "SELF_REPORTED"`, `verified: false`.

---

## 5. Care Requirements ("Post What You Need") (`/api/v1/marketplace/requirements`)

| Method & Path | Roles & Auth | Purpose |
|---|---|---|
| `POST /api/v1/marketplace/requirements` | Self `PATIENT` (`can_find_caregivers=T`) or authorized `FAMILY` | Create `DRAFT` (default `publicVisibilityConsent: false`) or `OPEN` requirement |
| `GET /api/v1/marketplace/requirements/my` | `PATIENT` or `FAMILY` (`?patientId&status`) | Full requester list, OR **simplified read-only status summary** (`mode: 'ASSISTED_READ_ONLY'`) for `ASSISTED` patients |
| `GET /api/v1/marketplace/requirements/:requirementId` | Authorized requester/family | Owner requirement detail (`403 DISCOVERY_MANAGED_BY_FAMILY` for `ASSISTED` patient) |
| `PATCH /api/v1/marketplace/requirements/:requirementId` | Same authorized requester/family | Edit structured needs / summary or toggle `OPEN`/`PAUSED` (revalidates current authority) |
| `POST /api/v1/marketplace/requirements/:requirementId/publish` | Same | Requires `{ "publicVisibilityConsent": true }`, complete fields, & clean content scan |
| `POST /api/v1/marketplace/requirements/:requirementId/pause` | Same | Transitions `OPEN -> PAUSED` (immediately hides from search, bookmarks, & detail) |
| `POST /api/v1/marketplace/requirements/:requirementId/close` | Same | Transitions to `CLOSED` or `FILLED` with `closedReason` |

- **Assisted Patient Simplified Response (`200` on `GET /requirements/my`)**:
  ```json
  {
    "success": true,
    "data": {
      "mode": "ASSISTED_READ_ONLY",
      "recruitmentStatus": {
        "hasActiveSearch": true,
        "openRequirementsCount": 1,
        "pausedRequirementsCount": 0,
        "statusLabel": "Your family care circle is currently looking for a caregiver."
      },
      "requirements": []
    }
  }
  ```
- **Moderation & Quota**: Max `5` active (`DRAFT|OPEN|PAUSED`) requirements per patient (`422 MAX_ACTIVE_REQUIREMENTS_EXCEEDED`); invalid dates (`2026-02-30` or `endDate < startDate`) -> `422`; embedded phone/email/PIN/street -> `422 REQUIREMENT_CONTAINS_CONTACT_INFO` / `REQUIREMENT_CONTAINS_PII`.

---

## 6. Care Opportunities, Bookmarks & Reporting (`/api/v1/marketplace/*`)

| Method & Path | Roles | Purpose |
|---|---|---|
| `GET /api/v1/marketplace/opportunities` | `CAREGIVER` | Search `OPEN`, consented, review-clean opportunities whose poster still holds live authority |
| `GET /api/v1/marketplace/opportunities/saved` | `CAREGIVER` | List caregiver's saved opportunities (auto-hides withdrawn/paused/closed/unauthorized requirements) |
| `GET /api/v1/marketplace/opportunities/:requirementId` | `CAREGIVER` | Public opportunity detail (`404` if not open/consented/authorized) |
| `POST /api/v1/marketplace/opportunities/:requirementId/save` | `CAREGIVER` | Save open eligible opportunity (`404` if ineligible) |
| `DELETE /api/v1/marketplace/opportunities/:requirementId/save` | `CAREGIVER` | Remove bookmark |
| `POST /api/v1/marketplace/reports` | Any authenticated user | Report `CAREGIVER_PROFILE \| CAREGIVER_SERVICE \| CARE_REQUIREMENT`; `>= 3` distinct `OPEN` reports auto-quarantine (`UNDER_REVIEW`) |

- **Strict Opportunity Privacy Allowlist**: Never exposes `patientId`, `circleId`, `postedBy`, `patientName`, `phone`, `email`, exact address, coordinates, private media, or clinical records (`requesterDisplayLabel` is `'Family Care Circle'` or `'Care Seeker'`).
- **Rate Comparison Safety**: Filtering `?minRateInr`/`?maxRateInr` or sorting `sortBy=rate_desc|rate_asc` without `?budgetType=HOURLY|DAILY` returns `422`.
