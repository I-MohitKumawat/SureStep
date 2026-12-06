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
export type CanonicalProfessionalRole = 'DEMENTIA_SPECIALIST' | 'GERIATRIC_CAREGIVER' | 'NURSE_CLINICAL' | 'GENERAL_CAREGIVER' | 'PALLIATIVE_CARE' | 'COMPANION' | 'OTHER';
export type CanonicalShift = 'DAY_SHIFT' | 'EVENING_SHIFT' | 'OVERNIGHT' | 'LIVE_IN' | 'WEEKEND' | 'FULL_TIME' | 'PART_TIME' | 'RESPITE' | 'ON_CALL';
export type CanonicalCapability = 'hygiene_bathing' | 'mobility_transfers' | 'medication_prompts' | 'meal_prep_feeding' | 'wandering_prevention' | 'behavioral_reassurance' | 'cognitive_stimulation' | 'bedridden_care' | 'incontinence_care' | 'vitals_monitoring';
export type SupportNeed = 'memory_prompts' | 'mobility_aid' | 'sundowning_support' | 'wandering_risk' | 'daily_routines' | 'companionship' | 'meal_assistance' | 'overnight_monitoring' | 'post_hospital_recovery';
export type TransportationMode = 'OWN_VEHICLE' | 'PUBLIC_TRANSPORT' | 'NONE';
export type AvailabilityStatus = 'AVAILABLE' | 'LIMITED' | 'PAUSED';
export type CareRateType = 'HOURLY' | 'DAILY';
export type CareScheduleType = 'RECURRING' | 'DATE_RANGE' | 'FLEXIBLE' | 'ONE_TIME';
export type RequirementStatus = 'DRAFT' | 'OPEN' | 'PAUSED' | 'FILLED' | 'CLOSED';
export type ReportTargetType = 'CAREGIVER_PROFILE' | 'CAREGIVER_SERVICE' | 'CARE_REQUIREMENT';
export type ReportReasonCode = 'CONTAINS_CONTACT_INFO' | 'CONTAINS_PII_PHI' | 'SPAM_SCAM' | 'INAPPROPRIATE_CONTENT' | 'MISLEADING_CLAIMS' | 'OTHER';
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
    endDate?: string | null; // YYYY-MM-DD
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
    requirements: [
    ];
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
export interface Pagination {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasMore: boolean;
}
export interface MarketplaceProfileData {
    profile: CaregiverSelfProfileDTO;
    services: CaregiverServiceDTO[];
    availability: CaregiverAvailabilityDTO;
    readiness: CaregiverReadinessDTO;
}
export type RequirementsResult = AssistedRecruitmentStatusDTO | {
    mode?: string;
    requirements: CareRequirementOwnerDTO[];
};
export interface ServiceDiscoveryCaregiverDTO {
    caregiverId: string;
    name: string;
    photoUrl: string | null;
    headline: string | null;
    yearsOfExperience: number;
    dementiaExperienceYears: number;
    hasDementiaTraining: boolean;
    languagesSpoken: string[];
    transportationMode: TransportationMode | null;
    availabilityStatus: AvailabilityStatus | null;
    scheduleTimezone: string;
    isBookingSchedule: false;
    qualificationSource: 'SELF_REPORTED';
}
export interface ServiceDiscoveryResult {
    service: CaregiverServicePublicDTO;
    caregiver: ServiceDiscoveryCaregiverDTO;
    availabilitySlots: AvailabilitySlotDTO[];
}
