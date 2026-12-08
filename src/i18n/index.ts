import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';

import { APP_NAMESPACES, resolveAppLocale, type AppNamespace, type ReleasedAppLocale } from './config';
import {
  clearPendingLocaleSync,
  nextLocaleSeq,
  readPendingLocaleSync,
  readUserLocale,
  resolveBootstrapLocale,
  savePendingLocaleSync,
  writeGuestLocale,
  writeUserLocale,
} from './languageStorage';

import enCommon from './locales/en/common.json';
import enAuth from './locales/en/auth.json';
import enOnboarding from './locales/en/onboarding.json';
import enPatient from './locales/en/patient.json';
import enFamily from './locales/en/family.json';
import enCaregiver from './locales/en/caregiver.json';
import enRoutines from './locales/en/routines.json';
import enCareCircle from './locales/en/careCircle.json';
import enMarketplace from './locales/en/marketplace.json';
import enSafety from './locales/en/safety.json';
import enNotifications from './locales/en/notifications.json';
import enErrors from './locales/en/errors.json';

import knCommon from './locales/kn/common.json';
import knAuth from './locales/kn/auth.json';
import knOnboarding from './locales/kn/onboarding.json';
import knPatient from './locales/kn/patient.json';
import knFamily from './locales/kn/family.json';
import knCaregiver from './locales/kn/caregiver.json';
import knRoutines from './locales/kn/routines.json';
import knCareCircle from './locales/kn/careCircle.json';
import knMarketplace from './locales/kn/marketplace.json';
import knSafety from './locales/kn/safety.json';
import knNotifications from './locales/kn/notifications.json';
import knErrors from './locales/kn/errors.json';

import hiCommon from './locales/hi/common.json';
import hiAuth from './locales/hi/auth.json';
import hiOnboarding from './locales/hi/onboarding.json';
import hiPatient from './locales/hi/patient.json';
import hiFamily from './locales/hi/family.json';
import hiCaregiver from './locales/hi/caregiver.json';
import hiRoutines from './locales/hi/routines.json';
import hiCareCircle from './locales/hi/careCircle.json';
import hiMarketplace from './locales/hi/marketplace.json';
import hiSafety from './locales/hi/safety.json';
import hiNotifications from './locales/hi/notifications.json';
import hiErrors from './locales/hi/errors.json';

export const BUNDLED_RESOURCES = {
  en: {
    common: enCommon,
    auth: enAuth,
    onboarding: enOnboarding,
    patient: enPatient,
    family: enFamily,
    caregiver: enCaregiver,
    routines: enRoutines,
    careCircle: enCareCircle,
    marketplace: enMarketplace,
    safety: enSafety,
    notifications: enNotifications,
    errors: enErrors,
  },
  kn: {
    common: knCommon,
    auth: knAuth,
    onboarding: knOnboarding,
    patient: knPatient,
    family: knFamily,
    caregiver: knCaregiver,
    routines: knRoutines,
    careCircle: knCareCircle,
    marketplace: knMarketplace,
    safety: knSafety,
    notifications: knNotifications,
    errors: knErrors,
  },
  hi: {
    common: hiCommon,
    auth: hiAuth,
    onboarding: hiOnboarding,
    patient: hiPatient,
    family: hiFamily,
    caregiver: hiCaregiver,
    routines: hiRoutines,
    careCircle: hiCareCircle,
    marketplace: hiMarketplace,
    safety: hiSafety,
    notifications: hiNotifications,
    errors: hiErrors,
  },
} as const;

let initPromise: Promise<ReleasedAppLocale> | null = null;
let initialized = false;

export async function initAppI18n(): Promise<ReleasedAppLocale> {
  if (initialized && i18n.isInitialized) {
    return resolveAppLocale(i18n.language);
  }
  if (!initPromise) {
    initPromise = (async () => {
      const initialLocale = await resolveBootstrapLocale();
      if (!i18n.isInitialized) {
        await i18n.use(initReactI18next).init({
          resources: BUNDLED_RESOURCES as any,
          lng: initialLocale,
          fallbackLng: 'en',
          ns: [...APP_NAMESPACES],
          defaultNS: 'common',
          interpolation: {
            escapeValue: false,
          },
          returnNull: false,
          returnEmptyString: false,
        });
      } else {
        await i18n.changeLanguage(initialLocale);
      }
      initialized = true;
      return resolveAppLocale(i18n.language);
    })();
  }
  return initPromise;
}

export function getActiveAppLocale(): ReleasedAppLocale {
  return resolveAppLocale(i18n.language);
}

/**
 * Applies language selection immediately in memory + local storage without resetting
 * navigation or requiring restart. Safe against race conditions when called rapidly.
 */
export async function setGuestAppLocale(nextLocale: string): Promise<ReleasedAppLocale> {
  const resolved = resolveAppLocale(nextLocale);
  nextLocaleSeq();
  await initAppI18n();
  await i18n.changeLanguage(resolved);
  await writeGuestLocale(resolved);
  return resolved;
}

/**
 * Resolves account-specific locale on login without inheriting another account's setting,
 * and flushes any pending offline locale update belonging exclusively to this userId.
 */
export async function syncAccountLocaleOnSession(
  userId: string,
  serverLocale: string | null | undefined,
  syncServerFn: (locale: ReleasedAppLocale) => Promise<void>,
): Promise<ReleasedAppLocale> {
  await initAppI18n();
  const seq = nextLocaleSeq();
  const pending = await readPendingLocaleSync(userId);
  if (pending) {
    await i18n.changeLanguage(pending.locale);
    await writeUserLocale(userId, pending.locale);
    void syncServerFn(pending.locale)
      .then(() => clearPendingLocaleSync(userId, seq))
      .catch(() => {});
    return pending.locale;
  }

  const localUserLocale = await readUserLocale(userId);
  const resolvedServer = resolveAppLocale(serverLocale);
  // Server preference is authoritative across devices unless uninitialized and local user choice exists
  const targetLocale = serverLocale ? resolvedServer : (localUserLocale ?? 'en');
  await i18n.changeLanguage(targetLocale);
  await writeUserLocale(userId, targetLocale);
  return targetLocale;
}

/**
 * Changes authenticated user's app_locale immediately in memory & per-user storage,
 * then syncs to backend (`PATCH /users/me` with `{ app_locale }` only). On offline or
 * network failure, queues pending sync for that exact userId.
 */
export async function changeAuthenticatedAppLocale(
  userId: string,
  nextLocale: string,
  syncServerFn: (locale: ReleasedAppLocale) => Promise<void>,
  isCurrentUserFn: () => boolean,
): Promise<ReleasedAppLocale> {
  const resolved = resolveAppLocale(nextLocale);
  const seq = nextLocaleSeq();
  await initAppI18n();
  await i18n.changeLanguage(resolved);
  await writeUserLocale(userId, resolved);
  await savePendingLocaleSync(userId, resolved, seq);

  try {
    await syncServerFn(resolved);
    if (isCurrentUserFn()) {
      await clearPendingLocaleSync(userId, seq);
    }
  } catch {
    // Pending sync remains queued under userId for automatic retry when online
  }
  return resolved;
}

export async function restoreGuestAppLocale(): Promise<ReleasedAppLocale> {
  nextLocaleSeq();
  const target = await resolveBootstrapLocale();
  await initAppI18n();
  await i18n.changeLanguage(target);
  return target;
}

export async function flushPendingAccountLocaleSync(
  userId: string,
  syncServerFn: (locale: ReleasedAppLocale) => Promise<void>,
  isCurrentUserFn: () => boolean,
): Promise<boolean> {
  const pending = await readPendingLocaleSync(userId);
  if (!pending) return false;
  const seq = nextLocaleSeq();
  try {
    await syncServerFn(pending.locale);
    if (isCurrentUserFn()) {
      await clearPendingLocaleSync(userId, seq);
    }
    return true;
  } catch {
    return false;
  }
}

export function useAppTranslation(ns?: AppNamespace | AppNamespace[]) {
  return useTranslation(ns);
}

export default i18n;
