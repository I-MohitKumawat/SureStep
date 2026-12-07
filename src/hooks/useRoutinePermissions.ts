/**
 * SureStep — src/hooks/useRoutinePermissions.ts
 *
 * Authoritative presentation-layer routine capability hook across Patient,
 * Family, and Caregiver roles.
 *
 * Backend guards remain the sole authoritative enforcement boundary; this hook
 * defaults Caregiver mutation flags to `false` while loading, unavailable, or
 * denied and refreshes on focus / permission / membership socket events.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import {
  listCircleCaregivers,
  listCircleMembers,
  listCirclePatients,
  MANAGE_ROUTINES_PERMISSION,
  resolveCircleIdForPatient,
} from '../services/careCircleService';
import { getPatientProfile } from '../services/userService';
import { getSocket } from '../services/socketClient';
import apiClient from '../services/apiClient';
import type { RoutinePermissions } from '../types/routineForm.types';

const DENIED_PERMISSIONS: Omit<RoutinePermissions, 'permissionsLoading'> = {
  canViewRoutines: false,
  canCreateRoutine: false,
  canEditRoutine: false,
  canDeleteRoutine: false,
  canToggleRoutineActive: false,
  canSignOffOccurrence: false,
};

export function useRoutinePermissions(patientId: string): RoutinePermissions {
  const { status, user, careContext } = useAuth();
  const [permissions, setPermissions] = useState<RoutinePermissions>({
    ...DENIED_PERMISSIONS,
    permissionsLoading: Boolean(user?.id && patientId),
  });
  const resolveSeqRef = useRef(0);

  const evaluatePermissions = useCallback(async () => {
    const seq = ++resolveSeqRef.current;

    if (status !== 'authenticated' || !user?.id || !patientId) {
      setPermissions({ ...DENIED_PERMISSIONS, permissionsLoading: false });
      return;
    }

    setPermissions((prev) => ({
      ...prev,
      // Fail-closed for caregiver CRUD during resolution
      ...(user.role === 'CAREGIVER'
        ? {
            canCreateRoutine: false,
            canEditRoutine: false,
            canDeleteRoutine: false,
            canToggleRoutineActive: false,
          }
        : {}),
      permissionsLoading: true,
    }));

    try {
      // 1. Patient branch: self-access only; assisted (FAMILY-onboarded) patients cannot mutate definitions.
      // Consult authoritative profile endpoint, falling back only to already-authenticated /users/me careContext
      // if the profile request transiently fails (e.g. cold-start 502) while keeping unknown/assisted states fail-closed.
      if (user.role === 'PATIENT') {
        if (user.id !== patientId) {
          if (seq === resolveSeqRef.current) {
            setPermissions({ ...DENIED_PERMISSIONS, permissionsLoading: false });
          }
          return;
        }
        const profiles = careContext?.profiles;
        const contextCapability =
          typeof profiles?.canManageOwnRoutines === 'boolean'
            ? profiles.canManageOwnRoutines
            : profiles?.patientOnboardingSource === 'SELF'
              ? true
              : profiles?.patientOnboardingSource === 'FAMILY'
                ? false
                : null;
        let canMutate: boolean = Boolean(contextCapability);
        try {
          const profileRes = await getPatientProfile(patientId);
          const pData = profileRes?.data?.data?.profile ?? profileRes?.data?.data ?? profileRes?.data;
          if (typeof pData?.can_manage_own_routines === 'boolean') {
            canMutate = pData.can_manage_own_routines;
          } else if (pData?.onboarding_source === 'SELF' || pData?.onboarding_source === 'FAMILY') {
            canMutate = pData.onboarding_source === 'SELF';
          }
        } catch {
          // Fall back to authenticated context capability if transient fetch fails
          canMutate = Boolean(contextCapability);
        }
        if (seq !== resolveSeqRef.current) return;
        setPermissions({
          canViewRoutines: true,
          canCreateRoutine: canMutate,
          canEditRoutine: canMutate,
          canDeleteRoutine: canMutate,
          canToggleRoutineActive: canMutate,
          canSignOffOccurrence: true,
          permissionsLoading: false,
        });
        return;
      }

      // 2. Family branch: active membership or ownership in the Circle coordinating patientId.
      //    Circle Owner has intrinsic routine CRUD; non-owner Family members require
      //    Circle-scoped `Manage Routines` for routine CRUD while retaining view & sign-off.
      if (user.role === 'FAMILY') {
        const circleId = await resolveCircleIdForPatient(patientId);
        if (seq !== resolveSeqRef.current) return;
        if (!circleId) {
          setPermissions({ ...DENIED_PERMISSIONS, permissionsLoading: false });
          return;
        }

        const [circlePatients, members] = await Promise.all([
          listCirclePatients(circleId),
          listCircleMembers(circleId),
        ]);
        if (seq !== resolveSeqRef.current) return;

        const hasPatient = circlePatients.some((p) => p.id === patientId);
        const member = members.find((m) => m.user_id === user.id);
        const isAuthorizedFamily = Boolean(
          hasPatient && member && member.role_in_circle !== 'CAREGIVER',
        );
        const isCircleOwner = Boolean(
          member && (member.is_owner || member.role_in_circle === 'OWNER'),
        );
        const hasManageRoutines = Boolean(
          isCircleOwner ||
            member?.permission_records?.some(
              (r) => r.permission_name === MANAGE_ROUTINES_PERMISSION && !r.patient_id,
            ) ||
            (!member?.permission_records &&
              member?.permissions?.includes(MANAGE_ROUTINES_PERMISSION)),
        );
        const canMutateRoutines = isAuthorizedFamily && hasManageRoutines;

        setPermissions({
          canViewRoutines: isAuthorizedFamily,
          canCreateRoutine: canMutateRoutines,
          canEditRoutine: canMutateRoutines,
          canDeleteRoutine: canMutateRoutines,
          canToggleRoutineActive: canMutateRoutines,
          canSignOffOccurrence: isAuthorizedFamily,
          permissionsLoading: false,
        });
        return;
      }

      // 3. Caregiver branch:
      //    Read + sign-off requires active relationship/notice period + active assignment.
      //    Definition CRUD additionally requires active Circle membership + explicit
      //    non-revoked 'Manage Routines' permission scoped to patientId (never implicit).
      if (user.role === 'CAREGIVER') {
        const [myPatientsRes, circleId] = await Promise.all([
          apiClient.get('/relationships/my-patients').catch(() => null),
          resolveCircleIdForPatient(patientId).catch(() => null),
        ]);
        if (seq !== resolveSeqRef.current) return;

        const assignedPatients: any[] = myPatientsRes?.data?.data?.patients ?? [];
        const hasAssignedPatient = assignedPatients.some((p) => p.id === patientId);

        let hasActiveRelationshipForPatient = hasAssignedPatient;
        if (!hasActiveRelationshipForPatient && circleId) {
          const caregivers = await listCircleCaregivers(circleId).catch(() => []);
          if (seq !== resolveSeqRef.current) return;
          hasActiveRelationshipForPatient = caregivers.some(
            (rel) =>
              rel.caregiver_id === user.id &&
              (rel.status === 'ACTIVE' || rel.status === 'NOTICE_PERIOD') &&
              (rel.assignments || []).some((a) => a.patient_id === patientId && a.is_active),
          );
        }

        let canManageRoutines = false;
        if (hasActiveRelationshipForPatient && circleId) {
          const members = await listCircleMembers(circleId).catch(() => []);
          if (seq !== resolveSeqRef.current) return;
          const myMember = members.find((m) => m.user_id === user.id);
          if (myMember) {
            const records = myMember.permission_records ?? [];
            // Caregiver routine management requires an explicit non-self-granted, non-revoked
            // patient-scoped `Manage Routines` record matching `patientId`.
            canManageRoutines = records.some(
              (r) =>
                r.permission_name === MANAGE_ROUTINES_PERMISSION &&
                r.patient_id === patientId &&
                (!r.granted_by || r.granted_by !== user.id),
            );
          }
        }

        setPermissions({
          canViewRoutines: hasActiveRelationshipForPatient,
          canSignOffOccurrence: hasActiveRelationshipForPatient,
          canCreateRoutine: hasActiveRelationshipForPatient && canManageRoutines,
          canEditRoutine: hasActiveRelationshipForPatient && canManageRoutines,
          canDeleteRoutine: hasActiveRelationshipForPatient && canManageRoutines,
          canToggleRoutineActive: hasActiveRelationshipForPatient && canManageRoutines,
          permissionsLoading: false,
        });
        return;
      }

      if (seq === resolveSeqRef.current) {
        setPermissions({ ...DENIED_PERMISSIONS, permissionsLoading: false });
      }
    } catch {
      if (seq === resolveSeqRef.current) {
        setPermissions({ ...DENIED_PERMISSIONS, permissionsLoading: false });
      }
    }
  }, [
    status,
    user?.id,
    user?.role,
    patientId,
    careContext?.profiles?.patientOnboardingSource,
    careContext?.profiles?.canManageOwnRoutines,
  ]);

  useFocusEffect(
    useCallback(() => {
      void evaluatePermissions();
      return () => {
        resolveSeqRef.current++;
      };
    }, [evaluatePermissions]),
  );

  useEffect(() => {
    const socket = getSocket();
    if (!socket || status !== 'authenticated' || !user?.id) return;

    const refresh = () => {
      void evaluatePermissions();
    };

    const events = [
      'patient:capabilities_updated',
      'circle:permissions_changed',
      'relationship:change',
      'circle:member_removed',
      'circle:member_left',
      'circle:membership_changed',
      'circle:ownership_transferred',
      'circle:terminated',
    ];

    events.forEach((ev) => socket.on(ev, refresh));
    return () => {
      events.forEach((ev) => socket.off(ev, refresh));
    };
  }, [status, user?.id, evaluatePermissions]);

  return permissions;
}
