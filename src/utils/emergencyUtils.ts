/**
 * SureStep — src/utils/emergencyUtils.ts
 *
 * Country-aware native emergency number resolution and phone sanitization
 * so emergency dialing works offline without hardcoding a single region.
 */

import { Linking } from 'react-native';

const COUNTRY_EMERGENCY_NUMBERS: Record<string, string> = {
  IN: '112',
  US: '911',
  CA: '911',
  GB: '999',
  UK: '999',
  AU: '000',
  NZ: '111',
  SG: '995',
  AE: '999',
  JP: '110',
  DE: '112',
  FR: '112',
  ES: '112',
  IT: '112',
  NL: '112',
  SE: '112',
  IE: '112',
};

function resolveCountryFromPhone(phone?: string | null): string | null {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  if (!cleaned.startsWith('+')) return null;
  if (cleaned.startsWith('+91')) return 'IN';
  if (cleaned.startsWith('+44')) return 'GB';
  if (cleaned.startsWith('+61')) return 'AU';
  if (cleaned.startsWith('+64')) return 'NZ';
  if (cleaned.startsWith('+65')) return 'SG';
  if (cleaned.startsWith('+971')) return 'AE';
  if (cleaned.startsWith('+81')) return 'JP';
  if (
    cleaned.startsWith('+49') ||
    cleaned.startsWith('+33') ||
    cleaned.startsWith('+34') ||
    cleaned.startsWith('+39') ||
    cleaned.startsWith('+31') ||
    cleaned.startsWith('+46') ||
    cleaned.startsWith('+353')
  ) {
    return 'DE';
  }
  if (cleaned.startsWith('+1')) return 'US';
  return null;
}

function resolveCountryFromTimeZone(tz?: string | null): string | null {
  const norm = String(tz || '').trim();
  if (!norm) return null;
  if (norm === 'Asia/Kolkata' || norm === 'Asia/Calcutta') return 'IN';
  if (norm === 'Europe/London') return 'GB';
  if (norm.startsWith('Australia/')) return 'AU';
  if (norm === 'Pacific/Auckland') return 'NZ';
  if (norm === 'Asia/Singapore') return 'SG';
  if (norm === 'Asia/Dubai') return 'AE';
  if (norm === 'Asia/Tokyo') return 'JP';
  if (norm.startsWith('Europe/')) return 'DE';
  if (norm.startsWith('America/Toronto') || norm.startsWith('America/Vancouver')) return 'CA';
  if (norm.startsWith('America/')) return 'US';
  return null;
}

function resolveCountryFromLocale(locale?: string | null): string | null {
  const norm = String(locale || '').trim();
  const match = norm.match(/[-_]([A-Za-z]{2})$/);
  if (!match) return null;
  const code = match[1].toUpperCase();
  return COUNTRY_EMERGENCY_NUMBERS[code] ? code : null;
}

export function resolveEmergencyCountryCode(hints?: {
  userPhone?: string | null;
  emergencyPhone?: string | null;
  timeZone?: string | null;
  locale?: string | null;
}): string {
  const fromUserPhone = resolveCountryFromPhone(hints?.userPhone);
  if (fromUserPhone) return fromUserPhone;

  const fromEmergencyPhone = resolveCountryFromPhone(hints?.emergencyPhone);
  if (fromEmergencyPhone) return fromEmergencyPhone;

  let runtimeTz = hints?.timeZone;
  let runtimeLocale = hints?.locale;
  try {
    if (!runtimeTz) {
      runtimeTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
    if (!runtimeLocale) {
      runtimeLocale = Intl.DateTimeFormat().resolvedOptions().locale;
    }
  } catch {
    // Ignore Intl errors in restricted runtimes
  }

  const fromTz = resolveCountryFromTimeZone(runtimeTz);
  if (fromTz) return fromTz;

  const fromLocale = resolveCountryFromLocale(runtimeLocale);
  if (fromLocale) return fromLocale;

  return 'IN';
}

export function resolveCountryEmergencyNumber(hints?: {
  userPhone?: string | null;
  emergencyPhone?: string | null;
  timeZone?: string | null;
  locale?: string | null;
}): { countryCode: string; emergencyNumber: string } {
  const countryCode = resolveEmergencyCountryCode(hints);
  return {
    countryCode,
    emergencyNumber: COUNTRY_EMERGENCY_NUMBERS[countryCode] ?? '112',
  };
}

export function sanitizeDialablePhone(raw?: string | null): string | null {
  const cleaned = String(raw || '').trim().replace(/[^+\d]/g, '');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7) return null;
  return cleaned;
}

/**
 * Opens the device dialer prefilled with the sanitized phone number (`tel:` URI).
 * Does not place a call automatically. Avoids failing solely on strict Android
 * package-visibility `canOpenURL` false negatives by attempting `openURL` directly.
 */
export async function openPhoneDialer(
  rawPhone?: string | null,
): Promise<{ ok: true; phone: string } | { ok: false; reason: 'invalid' | 'unavailable'; phone?: string }> {
  const phone = sanitizeDialablePhone(rawPhone);
  if (!phone) {
    return { ok: false, reason: 'invalid' };
  }
  const url = `tel:${phone}`;
  try {
    await Linking.openURL(url);
    return { ok: true, phone };
  } catch {
    return { ok: false, reason: 'unavailable', phone };
  }
}
