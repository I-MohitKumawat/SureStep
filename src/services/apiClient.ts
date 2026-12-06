/**
 * SureStep — src/services/apiClient.ts
 * Single Axios instance with Firebase ID token auto-injection.
 * TDD Section 2.4 + Section 8.1.
 * NO screen or component imports axios directly — all calls go through this client.
 */
import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import {
  classifyRoutineImageUri,
  isTrustedApiRequestTarget,
  parseApiBaseUrl,
} from '../utils/routineMediaUri';

// Token resolver — set by AuthContext after Firebase signs in
let _getFirebaseToken: (() => Promise<string | null>) | null = null;

export const setFirebaseTokenResolver = (resolver: () => Promise<string | null>) => {
  _getFirebaseToken = resolver;
};

export const clearFirebaseTokenResolver = () => {
  _getFirebaseToken = null;
};

export const getFirebaseToken = async (): Promise<string | null> => {
  if (!_getFirebaseToken) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      _getFirebaseToken(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 5_000);
      }),
    ]);
  } catch (error) {
    console.error('[apiClient] Error resolving Firebase token:', error);
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

export const API_BASE_URL =
  (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/+$/, '');

export const API_ORIGIN = parseApiBaseUrl(API_BASE_URL).origin;

export function resolveApiResourceUrl(pathOrUrl: string): string {
  const classified = classifyRoutineImageUri(pathOrUrl, API_BASE_URL);
  return classified.resolvedUrl;
}

// ─── Axios instance ────────────────────────────────────────────────────────────
const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15_000,
  headers: { 'Content-Type': 'application/json' },
});

// ─── Request interceptor: attach Firebase ID token ─────────────────────────────
apiClient.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const trustedTarget = isTrustedApiRequestTarget(config.url, config.baseURL, API_BASE_URL);
  if (!trustedTarget) {
    if (config.headers && 'Authorization' in config.headers) {
      delete config.headers.Authorization;
    }
    return config;
  }

  if (_getFirebaseToken && config.headers) {
    const token = await getFirebaseToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export default apiClient;
