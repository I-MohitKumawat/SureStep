/**
 * SureStep — src/services/userService.ts
 * Current user profile read and update. Maps to /users routes.
 */
import apiClient from './apiClient';
import type { UserMeData, PatientOnboardingPayload, CaregiverOnboardingPayload } from '../types/api.types';

export const getMe = () =>
  apiClient.get<{ success: boolean; data: UserMeData }>('/users/me', { timeout: 8_000 });

export const updateMe = (body: unknown) =>
  apiClient.patch('/users/me', body, { timeout: 10_000 });

export const updateMyPreferences = (body: { suppressEarlyRoutineConfirmation: boolean }) =>
  apiClient.patch('/users/me/preferences', body, { timeout: 10_000 });

export const getPatientProfile = (patientId: string) =>
  apiClient.get(`/profiles/patient/${patientId}`, { timeout: 10_000 });

export const updatePatientProfile = (body: PatientOnboardingPayload | unknown) =>
  apiClient.put('/profiles/patient', body, { timeout: 12_000 });

export const updatePatientCapabilities = (body: {
  can_manage_own_routines?: boolean;
  can_find_caregivers?: boolean;
  location_sharing_enabled?: boolean;
}) => apiClient.patch('/users/patient/capabilities', body, { timeout: 10_000 });

export const getCaregiverProfile = (caregiverId: string) =>
  apiClient.get(`/profiles/caregiver/${caregiverId}`, { timeout: 10_000 });

export const updateCaregiverProfile = (body: CaregiverOnboardingPayload | unknown) =>
  apiClient.put('/profiles/caregiver', body, { timeout: 12_000 });


export const uploadPhoto = (formData: FormData) =>
  apiClient.post('/media/upload/photo', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

export const uploadProfilePhoto = async (localUri: string): Promise<string> => {
  if (localUri.startsWith('http://') || localUri.startsWith('https://')) {
    return localUri;
  }
  const filename = localUri.split('/').pop() || 'photo.jpg';
  const match = /\.(\w+)$/.exec(filename);
  const type = match ? `image/${match[1]}` : `image/jpeg`;

  const formData = new FormData();
  formData.append('photo', {
    uri: localUri,
    name: filename,
    type,
  } as any);

  const response = await uploadPhoto(formData);
  const data = response.data?.data || response.data;
  const url = data?.photoUrl || data?.url;
  if (!url) {
    throw new Error('Upload succeeded but returned no image URL');
  }
  return url;
};
