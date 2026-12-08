/**
 * SureStep — src/utils/dateUtils.ts
 * Date formatting helpers used across all screens.
 */
import i18n from '../i18n';
import {
  formatLocalizedDate,
  formatLocalizedFriendlyDate,
  formatLocalizedRelativeTime,
  formatLocalizedTime,
} from '../i18n/formatting';

const tDate = (key: string, opts?: Record<string, any>) => String(i18n.t(key as any, opts as any));

/** Format ISO date using active app locale — e.g. '22 May 2026' */
export const formatDate = (iso: string): string =>
  formatLocalizedDate(iso, i18n.language);

/** Returns locale-aware relative time, e.g. '5 min ago', '2 hr ago', '1 d ago' */
export const relativeTime = (isoOrMs?: string | number | null): string =>
  formatLocalizedRelativeTime(isoOrMs, tDate);

/** Returns localized HH:MM string from a Date or ISO string */
export const toHHMM = (d: Date | string): string =>
  formatLocalizedTime(d, i18n.language, false);

/** Returns localized 'Today', 'Yesterday', or formatted date */
export const friendlyDate = (iso: string): string =>
  formatLocalizedFriendlyDate(iso, i18n.language, tDate);

/**
 * Formats a Date in the device's local timezone as `YYYY-MM-DD`.
 * Avoids `toISOString().split('T')[0]`, which returns the UTC calendar date
 * and rolls over at midnight UTC (05:30 IST) rather than local midnight.
 */
export const formatLocalYYYYMMDD = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/** Returns zero-padded local 24-hour `HH:MM` from a Date. */
export const formatLocalHHMM = (date: Date = new Date()): string => {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};
