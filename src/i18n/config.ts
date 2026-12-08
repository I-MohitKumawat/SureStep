import * as Localization from 'expo-localization';
import { normalizeLanguageCode, SUPPORTED_LANGUAGES, type SupportedLanguageCode } from '../constants/languages';

export const PHASE_1_APP_LOCALES = ['en', 'kn', 'hi'] as const;
export type ReleasedAppLocale = (typeof PHASE_1_APP_LOCALES)[number];

export const PLANNED_APP_LOCALES = ['te', 'ta', 'ml', 'mr', 'bn'] as const;
export type PlannedAppLocale = (typeof PLANNED_APP_LOCALES)[number];

export const APP_NAMESPACES = [
  'common',
  'auth',
  'onboarding',
  'patient',
  'family',
  'caregiver',
  'routines',
  'careCircle',
  'marketplace',
  'safety',
  'notifications',
  'errors',
] as const;
export type AppNamespace = (typeof APP_NAMESPACES)[number];

export interface AppLocaleOption {
  code: SupportedLanguageCode;
  nativeLabel: string;
  englishLabel: string;
  released: boolean;
  reviewStatus: 'VERIFIED' | 'NEEDS_NATIVE_REVIEW';
}

const RELEASED_SET = new Set<string>(PHASE_1_APP_LOCALES);

const QA_ALLOW_UNFINISHED = process.env.EXPO_PUBLIC_ALLOW_UNFINISHED_LOCALES === 'true';

export const APP_LOCALE_REGISTRY: readonly AppLocaleOption[] = [
  { code: 'en', nativeLabel: 'English', englishLabel: 'English', released: true, reviewStatus: 'VERIFIED' },
  { code: 'kn', nativeLabel: 'ಕನ್ನಡ', englishLabel: 'Kannada', released: true, reviewStatus: 'NEEDS_NATIVE_REVIEW' },
  { code: 'hi', nativeLabel: 'हिन्दी', englishLabel: 'Hindi', released: true, reviewStatus: 'NEEDS_NATIVE_REVIEW' },
  { code: 'te', nativeLabel: 'తెలుగు', englishLabel: 'Telugu', released: false, reviewStatus: 'NEEDS_NATIVE_REVIEW' },
  { code: 'ta', nativeLabel: 'தமிழ்', englishLabel: 'Tamil', released: false, reviewStatus: 'NEEDS_NATIVE_REVIEW' },
  { code: 'ml', nativeLabel: 'മലയാളം', englishLabel: 'Malayalam', released: false, reviewStatus: 'NEEDS_NATIVE_REVIEW' },
  { code: 'mr', nativeLabel: 'मराठी', englishLabel: 'Marathi', released: false, reviewStatus: 'NEEDS_NATIVE_REVIEW' },
  { code: 'bn', nativeLabel: 'বাংলা', englishLabel: 'Bengali', released: false, reviewStatus: 'NEEDS_NATIVE_REVIEW' },
] as const;

export function getAvailableAppLocales(): readonly AppLocaleOption[] {
  return APP_LOCALE_REGISTRY.filter((l) => l.released);
}

export function getAppLocaleOption(code?: string | null): AppLocaleOption {
  const resolved = resolveAppLocale(code);
  return APP_LOCALE_REGISTRY.find((l) => l.code === resolved) ?? APP_LOCALE_REGISTRY[0];
}

export function normalizeAppLocaleTag(raw?: string | null): SupportedLanguageCode | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed === 'हिन्दी' || trimmed === 'हिंदी') return 'hi';
  const baseTag = trimmed.split(/[-_]/)[0];
  return normalizeLanguageCode(baseTag) ?? normalizeLanguageCode(trimmed);
}

export function isReleasedAppLocale(code?: string | null): code is ReleasedAppLocale {
  const norm = normalizeAppLocaleTag(code);
  return Boolean(norm && RELEASED_SET.has(norm));
}

export function resolveAppLocale(raw?: string | null): ReleasedAppLocale {
  const norm = normalizeAppLocaleTag(raw);
  if (norm && RELEASED_SET.has(norm)) {
    return norm as ReleasedAppLocale;
  }
  if (QA_ALLOW_UNFINISHED && norm && SUPPORTED_LANGUAGES.some((l) => l.code === norm)) {
    return norm as ReleasedAppLocale;
  }
  return 'en';
}

export function detectDeviceAppLocale(): ReleasedAppLocale {
  try {
    const locales = Localization.getLocales();
    for (const loc of locales) {
      const code = normalizeAppLocaleTag(loc?.languageCode || loc?.languageTag);
      if (code && RELEASED_SET.has(code)) {
        return code as ReleasedAppLocale;
      }
    }
  } catch {
    // Web or unsupported test runtime fallback
  }
  return 'en';
}

export function isIndicLocale(locale?: string | null): boolean {
  const resolved = resolveAppLocale(locale);
  return resolved !== 'en';
}
