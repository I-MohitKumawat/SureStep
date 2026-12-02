/**
 * SureStep — src/hooks/usePatientCareMode.ts
 *
 * Centralized Patient care arrangement and independent capabilities selector.
 * Separates historical `onboardingSource` provenance from ongoing `careMode`
 * (`'SELF' | 'ASSISTED'`) and independent patient capabilities:
 *   - `canManageOwnRoutines`
 *   - `canFindCaregivers`
 *   - `locationSharingEnabled`
 */
import { useAuth } from './useAuth';

export interface PatientCapabilityInput {
  onboardingSource?: string | null;
  careMode?: 'SELF' | 'ASSISTED' | string | null;
  canManageOwnRoutines?: boolean | null;
  canFindCaregivers?: boolean | null;
  locationSharingEnabled?: boolean | null;
  hasActiveCareCircle?: boolean;
}

export interface PatientCareMode {
  isSelfManaged: boolean;
  isAssisted: boolean;
  careMode: 'SELF' | 'ASSISTED' | null;
  canManageOwnRoutines: boolean;
  canFindCaregivers: boolean;
  locationSharingEnabled: boolean | null;
  hasActiveCareCircle: boolean;
  onboardingSource: 'SELF' | 'FAMILY' | string | null;
}

/**
 * Legacy-compatible pure helper preserving { isSelfManaged, isAssisted } shape.
 */
export function getPatientCareMode(onboardingSource?: string | null): {
  isSelfManaged: boolean;
  isAssisted: boolean;
} {
  return {
    isSelfManaged: onboardingSource === 'SELF',
    isAssisted: onboardingSource === 'FAMILY',
  };
}

/**
 * Authoritative capability selector separating provenance, arrangement,
 * routine CRUD permission, caregiver discovery, and location consent.
 */
export function derivePatientCapabilities(input: PatientCapabilityInput): PatientCareMode {
  const onboardingSource = input.onboardingSource ?? null;
  const resolvedCareMode: 'SELF' | 'ASSISTED' | null =
    input.careMode === 'SELF' || input.careMode === 'ASSISTED'
      ? input.careMode
      : onboardingSource === 'SELF'
        ? (input.hasActiveCareCircle ? 'ASSISTED' : 'SELF')
        : onboardingSource === 'FAMILY'
          ? 'ASSISTED'
          : null;

  const canManageOwnRoutines =
    typeof input.canManageOwnRoutines === 'boolean'
      ? input.canManageOwnRoutines
      : onboardingSource === 'SELF';

  const canFindCaregivers =
    typeof input.canFindCaregivers === 'boolean'
      ? input.canFindCaregivers
      : onboardingSource === 'SELF';

  return {
    isSelfManaged: canManageOwnRoutines,
    isAssisted: resolvedCareMode === 'ASSISTED',
    careMode: resolvedCareMode,
    canManageOwnRoutines,
    canFindCaregivers,
    locationSharingEnabled:
      typeof input.locationSharingEnabled === 'boolean' ? input.locationSharingEnabled : null,
    hasActiveCareCircle: Boolean(input.hasActiveCareCircle),
    onboardingSource,
  };
}

/**
 * Centralized hook to consume server-backed Patient capabilities throughout the app.
 */
export function usePatientCareMode(): PatientCareMode {
  const { careContext } = useAuth();
  const profiles = careContext?.profiles;
  const hasCircleFromRels = Boolean(
    careContext?.relationships?.some(
      (r) =>
        ['ACTIVE', 'CONFIRMED'].includes(String(r.status).toUpperCase()) &&
        ['Owner', 'MEMBER', 'FAMILY_CLOSE', 'FAMILY_EXTENDED', 'GUARDIAN'].includes(r.relationship_type),
    ),
  );

  return derivePatientCapabilities({
    onboardingSource: profiles?.patientOnboardingSource ?? null,
    careMode: profiles?.patientCareMode ?? null,
    canManageOwnRoutines: profiles?.canManageOwnRoutines ?? null,
    canFindCaregivers: profiles?.canFindCaregivers ?? null,
    locationSharingEnabled: profiles?.locationSharingEnabled ?? null,
    hasActiveCareCircle: profiles?.hasActiveCareCircle ?? hasCircleFromRels,
  });
}
