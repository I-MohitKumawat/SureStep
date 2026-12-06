/**
 * SureStep — src/services/memoryService.ts
 *
 * Client service for interacting with the backend memories subsystem:
 *   - /patients/:patientId/memories
 *   - /patients/:patientId/memories/media (private persistent photo & short-video storage)
 *   - /patients/:patientId/memories/unread-status & /viewed (per-user view markers)
 */

import { Platform } from 'react-native';
import apiClient from './apiClient';

export const MEMORY_PHOTO_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const MEMORY_VIDEO_MAX_BYTES = 15 * 1024 * 1024; // 15 MB short clip limit

export interface MemoryItem {
  id: string;
  patient_id: string;
  creator_id: string;
  title: string;
  media_type: 'PHOTO' | 'VIDEO' | 'TEXT';
  media_key?: string | null;
  media_asset_id?: string | null;
  caption?: string | null;
  associated_person_id?: string | null;
  created_at: string;
  updated_at?: string;
  creator_name?: string;
  creator_photo_url?: string | null;
  associated_person_name?: string | null;
  associated_person_photo_url?: string | null;
}

export interface UploadedMemoryMedia {
  mediaId: string;
  patientId: string;
  mediaType: 'PHOTO' | 'VIDEO';
  mediaKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageBackend: 'POSTGRES' | 'S3';
}

export interface UnreadMemoriesStatus {
  hasUnread: boolean;
  unreadCount: number;
  latestMemoryAt: string | null;
  lastViewedAt: string | null;
}

export interface FetchMemoriesResponse {
  memories: MemoryItem[];
  has_more: boolean;
  next_cursor: string | null;
}

export interface FetchMemoriesOptions {
  limit?: number;
  cursor?: string;
  personId?: string;
  /** Opt in to error propagation for retryable memory screens. */
  throwOnError?: boolean;
  signal?: AbortSignal;
}

/**
 * Fetch memories for a patient, optionally filtered by person.
 */
export async function fetchPatientMemories(
  patientId: string,
  options?: FetchMemoriesOptions,
): Promise<FetchMemoriesResponse> {
  try {
    const params: Record<string, any> = {};
    if (options?.limit) params.limit = options.limit;
    if (options?.cursor) params.cursor = options.cursor;
    if (options?.personId) params.personId = options.personId;

    const res = await apiClient.get(`/patients/${patientId}/memories`, {
      params,
      timeout: 10_000,
      signal: options?.signal,
    });
    const data = res.data?.data ?? res.data;
    if (!data || !Array.isArray(data.memories)) {
      throw new Error('Malformed memories response');
    }
    return {
      memories: data.memories,
      has_more: Boolean(data.has_more),
      next_cursor: data.next_cursor || null,
    };
  } catch (err) {
    if (options?.throwOnError) throw err;
    console.warn('[memoryService] fetchPatientMemories failed:', err);
    return {
      memories: [],
      has_more: false,
      next_cursor: null,
    };
  }
}

/**
 * Fetch a single memory by ID.
 */
export async function fetchMemoryById(
  patientId: string,
  memoryId: string,
): Promise<MemoryItem | null> {
  try {
    const res = await apiClient.get(`/patients/${patientId}/memories/${memoryId}`, { timeout: 10_000 });
    return res.data?.data?.memory || res.data?.memory || null;
  } catch (err) {
    console.warn('[memoryService] fetchMemoryById failed:', err);
    return null;
  }
}

/**
 * Upload a private photo or short video for a patient's memories.
 */
export async function uploadPatientMemoryMedia(
  patientId: string,
  asset: {
    uri: string;
    mediaType: 'PHOTO' | 'VIDEO';
    fileName?: string | null;
    mimeType?: string | null;
    fileSize?: number | null;
  },
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
): Promise<UploadedMemoryMedia> {
  const maxBytes = asset.mediaType === 'VIDEO' ? MEMORY_VIDEO_MAX_BYTES : MEMORY_PHOTO_MAX_BYTES;
  if (typeof asset.fileSize === 'number' && asset.fileSize > maxBytes) {
    throw new Error(
      asset.mediaType === 'VIDEO'
        ? `Please choose a short video under ${Math.round(MEMORY_VIDEO_MAX_BYTES / (1024 * 1024))} MB.`
        : `Please choose a photo under ${Math.round(MEMORY_PHOTO_MAX_BYTES / (1024 * 1024))} MB.`,
    );
  }

  const rawName =
    asset.fileName ||
    asset.uri.split('/').pop()?.split('?')[0] ||
    (asset.mediaType === 'VIDEO' ? `memory_${Date.now()}.mp4` : `memory_${Date.now()}.jpg`);

  const extMatch = /\.(\w+)$/.exec(rawName);
  const ext = extMatch ? extMatch[1].toLowerCase() : asset.mediaType === 'VIDEO' ? 'mp4' : 'jpg';
  const fallbackMime =
    asset.mediaType === 'VIDEO'
      ? ext === 'mov'
        ? 'video/quicktime'
        : ext === 'webm'
          ? 'video/webm'
          : 'video/mp4'
      : ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : 'image/jpeg';

  const mimeType = asset.mimeType?.trim() || fallbackMime;
  const formData = new FormData();
  formData.append('mediaType', asset.mediaType);

  if (Platform.OS === 'web' && (asset.uri.startsWith('blob:') || asset.uri.startsWith('data:'))) {
    const resp = await fetch(asset.uri);
    const blob = await resp.blob();
    formData.append('file', blob, rawName);
  } else {
    formData.append('file', {
      uri: asset.uri,
      name: rawName,
      type: mimeType,
    } as any);
  }

  const res = await apiClient.post(`/patients/${patientId}/memories/media`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120_000,
    signal,
    onUploadProgress: (evt) => {
      if (!onProgress) return;
      if (evt.total && evt.total > 0) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    },
  });

  const payload = res.data?.data ?? res.data;
  if (!payload?.mediaId || !payload?.mediaKey) {
    throw new Error('Media upload succeeded without a valid media reference.');
  }
  onProgress?.(100);
  return payload as UploadedMemoryMedia;
}

/**
 * Clean up an uploaded but abandoned memory media asset (no-op if already referenced).
 */
export async function deleteOrphanedMemoryMedia(
  patientId: string,
  mediaId: string,
): Promise<void> {
  await apiClient.delete(`/patients/${patientId}/memories/media/${mediaId}`);
}

/**
 * Create a new memory for a patient.
 */
export async function createPatientMemory(
  patientId: string,
  dto: {
    title: string;
    media_type: 'PHOTO' | 'VIDEO' | 'TEXT';
    caption?: string;
    media_key?: string;
    media_asset_id?: string;
    associated_person_id?: string | null;
  },
): Promise<MemoryItem> {
  const res = await apiClient.post(`/patients/${patientId}/memories`, dto, { timeout: 12_000 });
  return res.data?.data?.memory || res.data?.memory;
}

/**
 * Update an existing memory for a patient.
 */
export async function updatePatientMemory(
  patientId: string,
  memoryId: string,
  dto: {
    title?: string;
    media_type?: 'PHOTO' | 'VIDEO' | 'TEXT';
    caption?: string | null;
    media_key?: string | null;
    media_asset_id?: string | null;
    associated_person_id?: string | null;
  },
): Promise<MemoryItem> {
  const res = await apiClient.patch(`/patients/${patientId}/memories/${memoryId}`, dto, { timeout: 12_000 });
  return res.data?.data?.memory || res.data?.memory;
}

/**
 * Delete a memory for a patient.
 */
export async function deletePatientMemory(
  patientId: string,
  memoryId: string,
): Promise<void> {
  await apiClient.delete(`/patients/${patientId}/memories/${memoryId}`, { timeout: 10_000 });
}

/**
 * Check per-user unread/fresh memory status for a patient.
 */
export async function fetchUnreadMemoriesStatus(
  patientId: string,
): Promise<UnreadMemoriesStatus> {
  const res = await apiClient.get(`/patients/${patientId}/memories/unread-status`, { timeout: 8_000 });
  const data = res.data?.data ?? res.data;
  return {
    hasUnread: Boolean(data?.hasUnread),
    unreadCount: Number(data?.unreadCount ?? 0),
    latestMemoryAt: data?.latestMemoryAt ?? null,
    lastViewedAt: data?.lastViewedAt ?? null,
  };
}

/**
 * Persist that the current user has viewed this patient's memories.
 */
export async function markMemoriesViewed(patientId: string): Promise<string | null> {
  const res = await apiClient.post(`/patients/${patientId}/memories/viewed`);
  const data = res.data?.data ?? res.data;
  return data?.lastViewedAt ?? null;
}
