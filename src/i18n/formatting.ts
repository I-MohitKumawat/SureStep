import { resolveAppLocale, type ReleasedAppLocale } from './config';

export function getIntlLocale(locale?: string | null): string {
  const resolved = resolveAppLocale(locale);
  switch (resolved) {
    case 'kn':
      return 'kn-IN';
    case 'hi':
      return 'hi-IN';
    case 'en':
    default:
      return 'en-IN';
  }
}

export function formatLocalizedDate(
  isoOrDate: string | Date,
  locale?: string | null,
  options: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' },
): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '—';
  try {
    return d.toLocaleDateString(getIntlLocale(locale), options);
  } catch {
    return d.toLocaleDateString('en-IN', options);
  }
}

export function formatLocalizedWeekdayDate(
  isoOrDate: string | Date,
  locale?: string | null,
): string {
  return formatLocalizedDate(isoOrDate, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function formatLocalizedTime(
  isoOrDateOrHHMM: string | Date,
  locale?: string | null,
  hour12 = false,
): string {
  let d: Date;
  if (isoOrDateOrHHMM instanceof Date) {
    d = isoOrDateOrHHMM;
  } else if (/^\d{1,2}:\d{2}/.test(isoOrDateOrHHMM)) {
    const [hh, mm] = isoOrDateOrHHMM.split(':').map((n) => parseInt(n, 10));
    d = new Date();
    d.setHours(Number.isFinite(hh) ? hh : 0, Number.isFinite(mm) ? mm : 0, 0, 0);
  } else {
    d = new Date(isoOrDateOrHHMM);
  }
  if (Number.isNaN(d.getTime())) return String(isoOrDateOrHHMM || '—');
  try {
    return d.toLocaleTimeString(getIntlLocale(locale), {
      hour: '2-digit',
      minute: '2-digit',
      hour12,
    });
  } catch {
    return d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12,
    });
  }
}

export function formatLocalizedDateTime(
  isoOrDate: string | Date,
  locale?: string | null,
): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '—';
  try {
    return d.toLocaleString(getIntlLocale(locale), {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return d.toLocaleString('en-IN');
  }
}

export function formatLocalizedNumber(
  value: number,
  locale?: string | null,
  options?: Intl.NumberFormatOptions,
): string {
  if (!Number.isFinite(value)) return '0';
  try {
    return new Intl.NumberFormat(getIntlLocale(locale), options).format(value);
  } catch {
    return String(value);
  }
}

export function formatLocalizedCurrencyInr(
  amount: number,
  locale?: string | null,
): string {
  if (!Number.isFinite(amount)) return '₹0';
  try {
    return new Intl.NumberFormat(getIntlLocale(locale), {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `₹${Math.round(amount)}`;
  }
}

export function formatLocalizedDistance(
  meters: number,
  t: (key: string, opts?: Record<string, any>) => string,
  locale?: string | null,
): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 1000) {
    return t('common:units.metersShort', { count: Math.round(meters), value: formatLocalizedNumber(Math.round(meters), locale) });
  }
  const km = Number((meters / 1000).toFixed(1));
  return t('common:units.kilometersShort', { value: formatLocalizedNumber(km, locale, { maximumFractionDigits: 1 }) });
}

export function formatLocalizedRelativeTime(
  isoOrMs: string | number | null | undefined,
  t: (key: string, opts?: Record<string, any>) => string,
): string {
  if (!isoOrMs) return '—';
  const ms = typeof isoOrMs === 'string' ? new Date(isoOrMs).getTime() : isoOrMs;
  if (!Number.isFinite(ms)) return '—';
  const diffMin = Math.round((Date.now() - ms) / 60000);
  if (diffMin < 1) return t('common:time.justNow');
  if (diffMin < 60) return t('common:time.minutesAgo', { count: diffMin });
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t('common:time.hoursAgo', { count: diffHr });
  const diffDays = Math.floor(diffHr / 24);
  return t('common:time.daysAgo', { count: diffDays });
}

export function formatLocalizedFriendlyDate(
  iso: string,
  locale: ReleasedAppLocale | string | undefined,
  t: (key: string, opts?: Record<string, any>) => string,
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86_400_000);
  if (dayDiff === 0) return t('common:time.today');
  if (dayDiff === 1) return t('common:time.yesterday');
  return formatLocalizedDate(d, locale);
}
