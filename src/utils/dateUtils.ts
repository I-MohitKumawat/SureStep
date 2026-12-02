/**
 * SureStep — src/utils/dateUtils.ts
 * Date formatting helpers used across all screens.
 */

/** Format ISO date to 'DD Mon YYYY' — e.g. '22 May 2026' */
export const formatDate = (iso: string): string => {
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

/** Returns relative time in lowercase format, e.g. '5 min ago', '2 hr ago', '1 d ago' */
export const relativeTime = (isoOrMs?: string | number | null): string => {
  if (!isoOrMs) return '—';
  const ms  = typeof isoOrMs === 'string' ? new Date(isoOrMs).getTime() : isoOrMs;
  const diff = Math.round((Date.now() - ms) / 60000);
  if (diff < 1)  return 'Just now';
  if (diff < 60) return `${diff} min ago`;
  const hr = Math.floor(diff / 60);
  if (hr < 24) return `${hr} hr ago`;
  const days = Math.floor(hr / 24);
  return `${days} d ago`;
};

/** Returns HH:MM string from a Date or ISO string */
export const toHHMM = (d: Date | string): string => {
  const date = typeof d === 'string' ? new Date(d) : d;
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
};

/** Returns 'Today', 'Yesterday', or formatted date */
export const friendlyDate = (iso: string): string => {
  const d     = new Date(iso);
  const today = new Date();
  const diff  = Math.floor((today.getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return formatDate(iso);
};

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
