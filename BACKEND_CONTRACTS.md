# SureStep — Backend Integration Contracts (Frontend -> Backend)

**Base URL:** `EXPO_PUBLIC_API_URL` (default `http://localhost:3000/api/v1` via `src/services/apiClient.ts`)  
**Auth Header:** `Authorization: Bearer <Firebase ID Token>` attached per request by `apiClient` interceptor (force-refreshes token on 401 retry).  
**Socket.IO:** Same origin host (stripping `/api/v1`) via `src/services/socketClient.ts` (`auth: { token }`).

---

## 1. Auth, Users & Profiles

| Endpoint | Frontend Caller(s) | Notes / Authorization |
|---|---|---|
| `POST /auth/provision` | `authService.ts`, `PhoneAuthScreen.tsx`, `PatientOnboardingScreen`, `FamilyOnboardingScreen`, `CaregiverOnboardingScreen` | Creates/loads PostgreSQL user row matched to verified Firebase phone/UID |
| `POST /auth/logout` | `authService.ts`, `AuthContext.tsx` | Server logout cleanup before Firebase `signOut()` |
| `GET /users/me` | `userService.ts`, `AuthContext.tsx` | Returns user, `activeRole`, `careContext` (`careMode`, `capabilities`, `profiles.profileSubmitted`) |
| `PATCH /users/me` | `userService.ts`, `PatientPersonalDetailsScreen`, `FamilySettingsScreen` | Updates own name, city, language, DOB, gender, photo |
| `DELETE /users/me` | `PatientSettingsScreen`, `FamilySettingsScreen` | Tombstone deletion (`400 CANNOT_DELETE_CIRCLE_OWNER` if user owns an active Care Circle) |
| `GET /profiles/patient/:id` | `userService.ts`, `HomeHeader.tsx`, `FamilyPatientProfileScreen`, `PatientProfileScreen`, `CaregiverPatientDetailScreen` | Patient self or authorized Care Circle / assigned Caregiver |
| `PUT /profiles/patient` | `userService.ts`, `PatientOnboardingScreen`, `PatientLanguageScreen`, `PatientPersonalDetailsScreen` | Patient-only profile upsert (`403` for non-patient callers) |
| `PATCH /users/patient/capabilities` | `userService.ts`, `PatientConnectFamilyScreen`, `PatientLocationScreen` | Server-persisted `can_manage_own_routines`, `can_find_caregivers`, `location_sharing_enabled` |
| `GET /profiles/caregiver/:id` | `userService.ts` | Caregiver public/authorized profile |
| `PUT /profiles/caregiver` | `userService.ts`, `CaregiverOnboardingScreen`, `CaregiverProfileEditScreen` | Caregiver self-profile & discoverability upsert |
| `GET /family/profile` | `familyService.ts`, `FamilySettingsScreen` | Authenticated Family profile + alert prefs |
| `PATCH /family/profile` | `familyService.ts`, `FamilyOnboardingScreen`, `FamilySettingsScreen` | Family profile updates; syncs notification settings with `/alerts/settings` |
| `POST /media/upload/photo` | `userService.ts` (`Patient/Family/CaregiverOnboardingScreen`) | Multipart image upload (JPEG/PNG/WebP) returning server-hosted media URL |

---

## 2. Routines (`routineService.ts`)

| Endpoint | Frontend Caller(s) | Notes / Authorization |
|---|---|---|
| `GET /patients/:patientId/routines` | `useRoutineDefinitions`, `PatientRoutinesScreen`, `SharedPatientRoutinesScreen`, `DashboardManageTab` | Canonical `routine_definitions` list |
| `GET /patients/:patientId/routines/:routineId` | `routineService.ts` | Single definition detail |
| `POST /patients/:patientId/routines` | `routineService.ts`, `useRoutineEditor` | Self-managed patient (`canManageOwnRoutines`) OR Circle Owner / `Manage Routines` |
| `PATCH /patients/:patientId/routines/:routineId` | `routineService.ts`, `useRoutineEditor` | Same authority as create |
| `DELETE /patients/:patientId/routines/:routineId` | `routineService.ts`, `useRoutineDefinitions` | Soft/archival definition removal |
| `POST /patients/:patientId/routines/media` | `routineService.ts`, `RoutineInstructionsField` | Private step-photo upload (validated via `routineMediaUri.ts`) |
| `GET /patients/:patientId/routines/occurrences` | `TaskContext.tsx`, `FamilyHomeScreen`, `PatientOverviewScreen` | Local-date (`YYYY-MM-DD`) daily schedule |
| `POST /routines/occurrences/:occurrenceId/sign-off` | `TaskContext.tsx`, `PatientHomeScreen`, `CaregiverPatientDetailScreen` | Atomic completion (`400 ALREADY_COMPLETED` prevents duplicate completions) |

---

## 3. Non-Clinical Voluntary Activities (`activityService.ts`)

| Endpoint | Frontend Caller(s) | Notes / Authorization |
|---|---|---|
| `POST /patients/:patientId/activities` | `ActivityPlayScreen.tsx`, `MemoryMatchGame.tsx` | Persistent recording of `COMPLETED` or `EXITED_EARLY` attempts; never generates clinical scores or safety incidents |
| `GET /patients/:patientId/activities` | `ActivityReportsScreen.tsx` | Cursor-paginated activity history (`{ limit, cursor }`) |

---

## 4. Memories & Private Media (`memoryService.ts`)

| Endpoint | Frontend Caller(s) | Notes / Authorization |
|---|---|---|
| `GET /patients/:patientId/memories` | `PatientMemoriesScreen`, `family/PatientMemoriesScreen`, `MemoryMatchGame` (`activityService`) | Authorized patient/family photo & memory list |
| `GET /patients/:patientId/memories/:memoryId` | `PatientMemoryViewerScreen` | Memory detail |
| `POST /patients/:patientId/memories/media` | `memoryService.ts` | Multipart binary upload stored in DB BYTEA |
| `DELETE /patients/:patientId/memories/media/:mediaId` | `memoryService.ts` | Cleans up unattached uploaded media |
| `GET /patients/:patientId/memories/media/:mediaId` | `AuthorizedMemoryMedia.tsx` | Authenticated binary stream fetched with Bearer header (`resolveMemoryMediaUri`) |
| `POST /patients/:patientId/memories` | `memoryService.ts` (`Patient/Family` `PatientMemoriesScreen`) | Create memory (`Manage Patient Memories` or owner or patient self) |
| `PATCH /patients/:patientId/memories/:memoryId` | `memoryService.ts` | Update memory |
| `DELETE /patients/:patientId/memories/:memoryId` | `memoryService.ts` | Delete memory |
| `GET /patients/:patientId/memories/unread-status` | `PatientHomeScreen` | Non-intrusive unread memory flag |
| `POST /patients/:patientId/memories/viewed` | `PatientMemoriesScreen` | Marks memories viewed |

---

## 5. Care Circles, Invitations, Members & Relationships (`careCircleService.ts`, `relationshipService.ts`)

| Endpoint | Frontend Caller(s) | Notes / Authorization |
|---|---|---|
| `GET /care-circles/my` (fallback `/care-circles`) | `FamilyContext`, `careCircleService` | Active Care Circle for current user |
| `POST /care-circles` | `CreateCareCircleScreen` | Family/Caregiver only (`PATIENT` receives `403`) |
| `GET /care-circles/:circleId` | `CareCircleManageScreen` | Active member / owner only |
| `POST /care-circles/:circleId/leave` | `PatientConnectFamilyScreen`, `FamilySettingsScreen`, `CaregiverCareCircleScreen` | Non-owners only; patient data preserved |
| `DELETE /care-circles/:circleId` | `CareCircleManageScreen`, `FamilySettingsScreen` | Strictly Owner only; non-destructive termination |
| `POST /care-circles/:circleId/transfer-ownership` | `CareCircleManageScreen` | Accepts `{ newOwnerId }` (Owner only) |
| `GET /care-circles/:circleId/members` | `CareCircleManageScreen`, `FamilyPeopleScreen`, `CaregiverCareCircleScreen` | Circle roster + delegated permissions |
| `DELETE /care-circles/:circleId/members/:memberId` | `CareCircleManageScreen` | Triggers immediate HTTP, media, notification & socket revocation |
| `GET /care-circles/:circleId/caregivers` | `CareCircleManageScreen` | Contractual `caregiver_relationships` |
| `POST /care-circles/:circleId/caregivers/:relationshipId/notice` | `CaregiverPatientDetailScreen` | 7-day notice submission |
| `POST /care-circles/:circleId/caregivers/:relationshipId/assignments` | `CareCircleManageScreen` | Patient-specific caregiver assignment |
| `DELETE /care-circles/:circleId/caregivers/:relationshipId/assignments/:patientId` | `CareCircleManageScreen` | Revoke patient-specific assignment |
| `POST /care-circles/:circleId/members/:memberId/permissions` / `PUT` / `PATCH` / `DELETE` | `CareCirclePermissionsScreen` | Uses `PUT` with `PATCH` fallback; enforces owner/delegator authority; rejects self/patient grants |
| `POST /care-circles/:circleId/invitations` / `GET` / `POST .../revoke` | `CareCircleInviteScreen`, `CareCircleManageScreen` | Single-use 6-digit invite lookup, generation & revocation |
| `GET /care-circles/invitations/:code` | `PatientConnectFamilyScreen`, `JoinCareCircleScreen`, `familyService` | Invitation preview |
| `POST /care-circles/invitations/:code/join` | `PatientConnectFamilyScreen`, `JoinCareCircleScreen`, `familyService` | Accepts `{ retainedCapabilities: { manageOwnRoutines, findCaregivers } }` for Patients |
| `GET /care-circles/join-requests/my-pending` | `PatientConnectFamilyScreen`, `JoinCareCircleScreen` | Caller's pending requests |
| `GET /care-circles/:circleId/join-requests` & `POST .../review` | `CareCircleManageScreen` | Owner/delegator `ACCEPTED` / `REJECTED` atomic join approval |
| `GET /care-circles/:circleId/patients` & `POST .../patients` | `careCircleService` | Patients associated with Circle |
| `GET /relationships/my-family` | `PatientFamilyScreen`, `PatientConnectFamilyScreen` | Patient's connected family (`My People`) |
| `GET /relationships/my-caregivers` | `CaregiverContext`, `FamilyCareScreen`, `relationshipService` | Active/past caregiver relationships |
| `GET /relationships/my-patients` | `useCaregiverDashboard`, `useRoutinePermissions` | Assigned patients only (`patient_assignments`) |

---

## 6. Deferred Caregiver Marketplace & Requests (`relationshipService.ts`, `careRequestService.ts`)

| Endpoint | Frontend Caller(s) | Notes |
|---|---|---|
| `GET /care/discovery/caregivers` & `/:caregiverId` | `CareDiscoveryScreen`, `CaregiverProfileScreen` | Authorized on behalf of patient or `canFindCaregivers` |
| `POST /care-requests` | `CareRequestScreen` | Requires `Search/Request Caregivers` or independent patient capability |
| `GET /care-requests/incoming` / `/outgoing` / `/:requestId` | `CareRequestsListScreen`, `CareRequestDetailScreen` | Care request inbox/outbox |
| `POST /care-requests/:id/accept` / `/decline` / `/withdraw` | `CareRequestDetailScreen` | Contractual care request state transitions |

---

## 7. Location, Awareness, Safe Zones & Safety (`safetyService.ts`, `geofenceService.ts`, `locationService.ts`)

| Endpoint | Frontend Caller(s) | Notes / Security |
|---|---|---|
| `POST /location/ping` & `POST /location/pings/sync` | `locationService`, `geofenceUtils`, `backgroundLocationService`, `locationTask` | Patient requires `location_sharing_enabled`; Family/Caregiver requires explicit `consent_granted: true` |
| `GET /location/patient/:patientId/current` & `/trail` | `locationService`, `safetyService`, `PatientOverviewScreen`, `PatientSafetyScreen` | Strips coords & zone when sharing off; returns derived freshness & verification |
| `GET /location/patient/:patientId/care-circle-map` | `CaregiverPatientMapScreen` | Fails closed with `location_access_allowed` & `location_sharing_enabled` |
| `POST /location/patient/:patientId/refresh-request` | `geofenceService`, `DashboardHomeTab` | Skips silently when sharing disabled |
| `GET /awareness/patient/:patientId/state` | `geofenceService`, `CaregiverPatientDetailScreen` | Returns derived safety state (`UNVERIFIED` when stale/inaccurate/disabled) |
| `GET /awareness/my-patients` | `PatientStateContext` | Assigned caregiver/family patient overview states |
| `GET/POST/PATCH/DELETE /care-circles/:circleId/safe-zones` & `/:zoneId/patients/:patientId` | `SafetyUI`, `careCircleService`, `PatientSafeZonesScreen`, `PatientSafeZoneEditorScreen` | Create/Edit/Delete/Assign strictly Circle Owner only |
| `POST /alerts/sos/patient/:patientId` | `geofenceService` (`HomeHeader`) | Returns `{ alert, delivery: { emergency_notified, ... } }`; `400 NO_ACTIVE_CIRCLE` if no Circle |
| `GET /care-circles/:circleId/alerts` & `GET /alerts/patient/:patientId` | `safetyService`, `AlertContext`, `FamilyHomeScreen`, `FamilyAlertsScreen`, `AlertDetailScreen` | Sanitizes coordinates per recipient via `location_access_allowed` |
| `GET /alerts/my` | `safetyService`, `useCaregiverDashboard`, `CaregiverAlertFeedScreen` | Caregiver-assigned patient alerts |
| `POST /alerts/:alertId/respond` | `safetyService`, `AlertDetailScreen`, `CaregiverAlertFeedScreen`, `DashboardAlertsTab` | Multi-responder acknowledgement (`IM_RESPONDING`); never resolves alert |
| `POST /alerts/:alertId/resolve` | `safetyService`, `AlertDetailScreen` | Strictly Circle Owner only; recomputes live telemetry (never blindly sets `SAFE`) |

---

## 8. Notifications & Activity Feed (`notificationService.ts`)

| Endpoint | Frontend Caller(s) | Notes |
|---|---|---|
| `POST /alerts/devices/register` | `geofenceService`, `fcmTokenService`, `expoPushService` | Push token registration |
| `GET /alerts/history`, `GET /alerts/unread-count`, `GET /alerts/notifications/:id` | `NotificationHistoryScreen`, `NotificationContext` | Per-recipient access validation + historical `content_access_allowed` redaction |
| `POST /alerts/:id/read`, `POST /alerts/read-all` | `NotificationHistoryScreen`, `UpdatesUI` | Server-authoritative read state |
| `GET /activity` | `NotificationHistoryScreen`, `notificationService` | Permission-scoped activity feed with cursor pagination (`NOT` raw audit logs) |
| `GET /alerts/settings`, `PUT /alerts/settings` | `NotificationSettingsScreen`, `CaregiverSettingsScreen` | Canonical preference endpoint (`critical_alert_pref`, `digest_frequency`, `escalation_pref`) |
| `POST /alerts/test/notification` | `NotificationTestScreen` (`__DEV__` only) | Dev push test trigger |

---

## 9. Assessment & Care Plan Routes (Outdated Caregiver Screens Only)

| Endpoint | Frontend Caller(s) |
|---|---|
| `GET/POST /assessments/patient/:patientId`, `/history`, `GET /assessments/:id` | `assessmentService.ts` (`CaregiverAssessmentScreen`, `CaregiverAssessmentViewScreen`, `PatientProfileScreen`) |
| `GET /care-plans/patient/:patientId` | `carePlanService.ts` (`CaregiverAssessmentViewScreen`, `CaregiverPatientDetailScreen`, `PatientProfileScreen`) |

*(Note: Backend `/api/v1/cognition/*`, `/api/v1/reports/caregiver-summary/*`, `/api/v1/reports/clinical-export/*`, `/api/v1/payments/caregivers/discover` return `410 ENDPOINT_DEPRECATED`, and direct payment/subscription mutations return `503 FEATURE_DISABLED` with zero frontend callers.)*

---

## 10. Socket.IO Real-Time Contracts

- **Room Join/Leave**: Client emits `join:patient` / `leave:patient` (`patientId`); server authorizes Circle membership / active `patient_assignments` (`error:unauthorized` if unauthorized).
- **Patient State & Location**: `state:change`, `geofences:change`, `location:request`, `care-circle:location-update`.
- **Routines & Memories**: `routine:occurrence:updated`, `routine:occurrence:created`, `routine:definition:updated`, `routine:update`, `task:update`, `memory:created`, `memory:updated`, `memory:deleted`.
- **Safety & Alerts**: `sos:triggered`, `alert:new`, `alert:updated`, `alert:acknowledged`, `alert:response`, `alert:resolved` (all strip coordinates if `location_access_allowed` is false).
- **Notifications & Revocation**: `notification:new`, `notification:read`, `relationship:change`, `circle:member_removed`, `circle:member_left`, `circle:membership_changed`, `circle:permissions_changed`, `circle:ownership_transferred`, `circle:terminated`, `permission:updated`, `patient:capabilities:updated`, `care_request:*`.
